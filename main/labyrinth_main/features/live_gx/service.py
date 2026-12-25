"""Live GX service: status, guarded launch, terminate and shutdown, used by the HTTP server.

State lives outside the repo in LABYRINTH_STATE_DIR (default ~/.labyrinth):
  ledger.json         {"billedUsd", "pendingUsd", "reconciled"} — written by a human after checking
                      Modal's usage page; each approved reservation is added to pendingUsd and marks it
                      unreconciled again (reconcile before EACH allocation). Read-check-reserve runs
                      under an O_EXCL lock file so two processes cannot both pass the guard.
  qualification.json  written by `rehearse` after a rehearsal verified initialization and checkpoint
                      continuation; valid only if the saved run it names exists and passes checks.
  runs/<id>.json      the saved rehearsal run the fallback plays (served at /api/live/runs/<id>).

Without credentials or the `modal` package the mode is `unavailable` and nothing touches the network.

Operator note — hung spawn RPC: if Modal never answers a `Function.spawn`, the worker may or may not
exist. Labyrinth never reports such a session as terminated: status reads "TERMINATION PENDING" (or
"TERMINATE FAILED"), /api/live/terminate answers 502 and no new launch is accepted. On shutdown (SIGINT,
SIGTERM, SIGHUP; on Windows Ctrl+Break instead of SIGHUP) the server and the `rehearse` CLI let the step in flight finish (every Modal call is
bounded by CALL_TIMEOUT_S), raise the run's kill switch, and then wait up to WORST_CASE_STOP_S + 10 s for
the queued cancel to be confirmed; if it is not, they exit with code 2 printing "NOT confirmed terminated —
check Modal". In that case open the Modal dashboard, stop any running `labyrinth-gx` function calls, and
record what was billed in ledger.json before the next allocation.

What "terminated" means (modal_backend has the table): only a cancel of the spawned call that succeeded.
A spawn that failed client-side leaves nothing to cancel; such a stop reads "kill switch raised, stop not
confirmed" under TERMINATE FAILED and is never `ok: true` — not in /api/live/terminate (502), not in the exit
code (2). The same holds when the put of the kill switch failed; every later terminate retries the put.

One terminate round per stop. A stop request makes the session thread finish its step and run one round
(every worker: kill-switch put + cancel, retried with backoff), which is all WORST_CASE_STOP_S counts.
`terminate()` runs a round itself only when the thread ran none for this stop (it had already ended — the
operator's retry — or its fallback round had begun before the call), and once more for a queued cancel that
settled during the call (as failed: there is a call to cancel now), whenever it settled. It announces an
unconfirmed stop BEFORE it waits, and it waits only while a cancel is queued: a cancel that failed hard is
reported at once, never slept on. So one call is bounded by `terminate_bound_s(join_timeout_s, wait)` =
join_timeout_s + 2 x TERMINATE_ROUND_S + wait: 1319.5 s for POST /api/live/terminate (wait 5 s) and 1814 s for
the shutdown (wait = join_timeout_s), when every Modal call takes its full bound. During the server's shutdown
the HTTP API keeps answering, so /api/live/status goes on reading TERMINATE FAILED / TERMINATION PENDING until
the process exits.

Every state file is read so that a malformed one (truncated, wrong types, nested too deep to parse) can only make
the guard refuse or the gate say "not qualified": it never raises out of status(), launch() or a route.
"""
from __future__ import annotations

import json
import math
import os
import re
import sys
import tempfile
import threading
import time
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from decimal import ROUND_HALF_UP, Decimal
from functools import lru_cache
from pathlib import Path

from ...common.paths import CONTRACTS
from ..budget.pricing import POSTED_USD
from . import budget_guard as guard
from .modal_backend import CALL_TIMEOUT_S, LAUNCH_CALLS, POLL_CALLS, TERMINATE_CALLS, availability
from .orchestrator import NO_REHEARSAL_LABEL, TERMINATE_BACKOFF_S, TUBES, Orchestrator, WorkerBackend, stopped_wording

BackendFactory = Callable[[str, int], WorkerBackend]  # (run_id, hard_timeout_s) -> backend
RUN_ID = re.compile(r"^(rehearsal|live)-[0-9a-f]{12}$")
LOCK_TIMEOUT_S = 5.0
BUSY_RETRY_S = 1.0  # Windows only: see _while_busy
POLL_INTERVAL_S = 2.0
# Upper bound for a session to notice a stop and finish terminating when every Modal call takes its full
# client-side bound: the step in flight when the stop is requested — one launch, or a poll of both workers
# followed by the poll sleep (the orchestrator checks for the stop before the next spawn / poll) — plus ONE
# round of terminate retries for both workers (kill-switch put + cancel per attempt; the workers are retried
# together, so the backoff pauses count once). The orchestrator never runs a second round for the same stop (a
# step that fails runs the round itself and the session's exit does not repeat it), which a test drives on a
# virtual clock. A terminate that still fails after that is reported unconfirmed, never as terminated, however
# long the caller waited.
TERMINATE_ROUND_S = sum(TERMINATE_BACKOFF_S) + len(TUBES) * (1 + len(TERMINATE_BACKOFF_S)) * TERMINATE_CALLS * CALL_TIMEOUT_S
WORST_CASE_STOP_S = max(LAUNCH_CALLS, len(TUBES) * POLL_CALLS) * CALL_TIMEOUT_S + POLL_INTERVAL_S + TERMINATE_ROUND_S
RUN_KEYS = {"savedRunId", "initVerified", "continuationVerified", "checks", "phases"}
CENT = Decimal("0.01")
# What reading a state file can raise: missing / unreadable (OSError), not JSON (ValueError), nested deeper than the
# parser or the schema validator can recurse (RecursionError), wrong shape (KeyError, TypeError).
UNREADABLE = (OSError, ValueError, KeyError, TypeError, RecursionError)


def terminate_bound_s(join_timeout_s: float, wait_s: float) -> float:
    """Upper bound of one `LiveService.terminate()` when every Modal call takes its full bound: the session
    thread's step and round (join_timeout_s), this call's own round (only when the thread ran none for this stop),
    the wait for a queued cancel, and one more round once that cancel settled."""
    return join_timeout_s + 2 * TERMINATE_ROUND_S + wait_s


def default_state_dir() -> Path:
    return Path(os.environ.get("LABYRINTH_STATE_DIR") or Path.home() / ".labyrinth")


def say(line: str, *, to_stderr: bool = False) -> None:
    """Print one line for the operator (flushed) from an entrypoint's exit path, where nothing may raise.

    A dead terminal (hangup) or a closed pipe makes the write fail: the stream's file descriptor is then pointed
    at /dev/null, so neither this call nor the interpreter's own final flush of what is still buffered can raise,
    print a traceback or change the exit status (CPython exits 120 when that final flush fails)."""
    stream = sys.stderr if to_stderr else sys.stdout
    try:
        print(line, file=stream, flush=True)  # stream None (descriptor closed at start-up): print does nothing
    except (OSError, ValueError):
        _silence(stream)


def _silence(stream) -> None:
    try:
        fd = stream.fileno()
    except (AttributeError, OSError, ValueError):  # closed: the final flush skips a closed stream
        return
    try:
        devnull = os.open(os.devnull, os.O_WRONLY)
        try:
            os.dup2(devnull, fd)
        finally:
            os.close(devnull)
    except OSError:
        pass


class LedgerLocked(RuntimeError):
    pass


def _while_busy(op: Callable):
    """op(), retried for up to BUSY_RETRY_S while Windows says the file is in use: there a file cannot be replaced
    while another thread or process has it open, nor opened while it is being replaced or deleted. Any other error,
    and a file that stays busy, raises as before."""
    deadline = time.monotonic() + BUSY_RETRY_S
    while True:
        try:
            return op()
        except PermissionError:
            if os.name != "nt" or time.monotonic() >= deadline:
                raise
            time.sleep(0.005)


def atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        _while_busy(lambda: os.replace(tmp, path))
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


class LedgerStore:
    def __init__(self, path: Path):
        self.path = path
        self.lock_path = path.with_name(path.name + ".lock")

    def load(self) -> guard.Ledger:
        try:
            raw = json.loads(_while_busy(lambda: self.path.read_text(encoding="utf-8")))
            # `pendingSource` (optional, wording only): "reserved" while pending holds Labyrinth's own reservations
            billed, pending, reconciled = raw["billedUsd"], raw["pendingUsd"], raw["reconciled"] is True  # TypeError if not a dict
            source = guard.SOURCE_RESERVED if raw.get("pendingSource") == guard.SOURCE_RESERVED else guard.SOURCE_RECORDED
            return guard.Ledger(billed=billed, pending=pending, reconciled=reconciled, source=source)
        except FileNotFoundError:
            # Nothing recorded: the PRD's provisionally posted $8.10 is pending and unreconciled.
            return guard.Ledger(billed=0.0, pending=POSTED_USD, reconciled=False, source=guard.SOURCE_PRD_DEFAULT)
        except UNREADABLE:  # an unusable ledger: the guard refuses it
            return guard.Ledger(billed=float("nan"), pending=float("nan"), reconciled=False)

    def save(self, ledger: guard.Ledger) -> None:
        record = {"billedUsd": ledger.billed, "pendingUsd": ledger.pending, "reconciled": ledger.reconciled}
        if ledger.source == guard.SOURCE_RESERVED and not ledger.reconciled:
            record["pendingSource"] = guard.SOURCE_RESERVED  # read back for the refusal wording only
        atomic_write(self.path, json.dumps(record, indent=2) + "\n")

    @contextmanager
    def locked(self, timeout_s: float | None = None) -> Iterator[None]:
        """Cross-process exclusive section (O_CREAT|O_EXCL lock file), waiting up to `timeout_s` (default
        LOCK_TIMEOUT_S; on Windows up to BUSY_RETRY_S more) for another holder. A stale lock is never broken automatically: refusing to spend is the
        safe failure."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        deadline = time.monotonic() + (LOCK_TIMEOUT_S if timeout_s is None else timeout_s)
        while True:
            try:
                fd = _while_busy(lambda: os.open(self.lock_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
                break
            except FileExistsError:
                if time.monotonic() >= deadline:
                    raise LedgerLocked(f"ledger is locked by another process ({self.lock_path}); "
                                       "remove the lock file only if no other Labyrinth process is running") from None
                time.sleep(0.05)
        try:
            os.write(fd, f"{os.getpid()}\n".encode())
            os.close(fd)
            yield
        finally:
            _while_busy(lambda: self.lock_path.unlink(missing_ok=True))


@lru_cache(maxsize=1)
def _run_validator():
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource

    resources = []
    for p in CONTRACTS.glob("*.schema.json"):
        schema = json.loads(p.read_text(encoding="utf-8"))
        res = Resource.from_contents(schema)
        resources += [(p.name, res), (schema["$id"], res)]
    schema = json.loads((CONTRACTS / "live-run.schema.json").read_text(encoding="utf-8"))
    return Draft202012Validator(schema, registry=Registry().with_resources(resources))


def _finite_float(text: str) -> float:
    value = float(text)
    if not math.isfinite(value):  # 1e999 parses as inf
        raise ValueError(f"non-finite number {text[:40]}")
    return value


def _no_constant(text: str):
    raise ValueError(f"non-finite number {text}")  # NaN, Infinity, -Infinity


def load_saved_run(state_dir: Path, run_id) -> dict | None:
    """A qualifying saved rehearsal run, or None. Requires: a well-formed id naming an existing file; only
    finite numbers (jsonschema accepts NaN and inf, which the route could not serve as JSON); the
    whole record valid against contracts/live-run.schema.json; exactly the contract's keys (nothing
    extra); every check true; exactly two phases (initialization + continuation)."""
    if not isinstance(run_id, str) or not RUN_ID.match(run_id):
        return None
    try:
        rec = json.loads((state_dir / "runs" / f"{run_id}.json").read_text(encoding="utf-8"),
                         parse_float=_finite_float, parse_constant=_no_constant)
        if next(_run_validator().iter_errors(rec), None) is not None:  # (an error's message repr()s the value)
            return None
    except UNREADABLE:
        return None
    if not (set(rec) == RUN_KEYS and rec["savedRunId"] == run_id and rec["initVerified"] is True
            and rec["continuationVerified"] is True and all(v is True for v in rec["checks"].values())
            and len(rec["phases"]) == 2):
        return None
    return rec


def load_qualification(state_dir: Path) -> dict | None:
    try:
        q = json.loads((state_dir / "qualification.json").read_text(encoding="utf-8"))
    except UNREADABLE:
        return None
    ok = isinstance(q, dict) and q.get("initVerified") is True and q.get("continuationVerified") is True \
        and load_saved_run(state_dir, q.get("savedRunId")) is not None
    return q if ok else None


def cost_matches(confirm, estimate: float) -> bool:
    """Exact-cent confirmation, no tolerance: `confirm` must be an int or a finite float whose decimal form
    (the shortest one that names that float) EQUALS the estimate at two places — 2.65 and 2.650 match $2.65,
    2.6549 and 2.6451 do not. Never raises: anything else (bool, string, list, nan, inf, an integer of any
    size) is simply not a match."""
    if isinstance(confirm, bool) or not isinstance(confirm, (int, float)):
        return False
    if isinstance(confirm, float) and not math.isfinite(confirm):
        return False
    try:
        value = Decimal(confirm) if isinstance(confirm, int) else Decimal(repr(confirm))
        return value == Decimal(repr(float(estimate))).quantize(CENT, rounding=ROUND_HALF_UP)
    except (ArithmeticError, ValueError):
        return False


def describe(value, limit: int = 40) -> str:
    """A short, safe echo of a caller-supplied value for a refusal message (never raises, never long)."""
    try:
        text = repr(value)
    except Exception:  # noqa: BLE001 - e.g. an integer too large to print
        text = f"<{type(value).__name__}>"
    return text if len(text) <= limit else f"{text[:limit]}… ({type(value).__name__}, {len(text)} characters)"


def _default_backend_factory(run_id: str, hard_timeout_s: int) -> WorkerBackend:
    from .modal_backend import ModalBackend

    return ModalBackend(run_id=run_id, hard_timeout_s=hard_timeout_s, kind="live")


class LiveService:
    def __init__(self, *, state_dir: Path | None = None, availability_check: Callable[[], tuple[bool, str]] = availability,
                 backend_factory: BackendFactory = _default_backend_factory, poll_interval_s: float = POLL_INTERVAL_S,
                 join_timeout_s: float = WORST_CASE_STOP_S + 10.0, confirm_wait_s: float = 5.0):
        self.state_dir = state_dir or default_state_dir()
        self.ledger = LedgerStore(self.state_dir / "ledger.json")
        self.availability_check = availability_check
        self.backend_factory = backend_factory
        self.poll_interval_s = poll_interval_s
        self.join_timeout_s = join_timeout_s
        self.confirm_wait_s = confirm_wait_s
        self._closed = False
        self._lock = threading.Lock()
        self._run: Orchestrator | None = None
        self._thread: threading.Thread | None = None
        self._launched_before: frozenset[int] = frozenset()  # GPUs that earlier sessions (no longer `_run`) launched

    def _launched_gpus(self) -> frozenset[int]:
        with self._lock:
            run, before = self._run, self._launched_before
        return before | (run.launched_gpus if run is not None else frozenset())

    @property
    def launched_any(self) -> bool:
        """Whether any session of this service launched a worker (only then can anything be "terminated")."""
        return bool(self._launched_gpus())

    @property
    def stopped(self) -> str:
        """What this service's confirmed terminations stopped, over every session it ran (`stopped_wording` of the
        GPUs any of them launched): the server's exit line. Meaningful once shutdown() returned True."""
        return stopped_wording(self._launched_gpus())

    def decision(self) -> guard.GuardDecision:
        return guard.evaluate(self.ledger.load())

    def saved_run(self, run_id) -> dict | None:
        return load_saved_run(self.state_dir, run_id)

    def _gate(self) -> tuple[str, str, dict | None]:
        """-> (mode, reason, qualification) for when no session is running."""
        ok, why = self.availability_check()
        qual = load_qualification(self.state_dir)
        if not ok:
            return "unavailable", why + " Live GX is UNREHEARSED (D-011).", qual
        if qual is None:
            return "unavailable", ("Not qualified: no recorded GX rehearsal has verified initialization and checkpoint "
                                   "continuation. Run `python -m labyrinth_main.features.live_gx.rehearse`."), None
        return "idle", "Qualified. Launch requires explicit confirmation of the slot cost.", qual

    def _busy(self) -> bool:
        """A session counts as running while its thread lives, its mode is active, or any worker's
        termination is unconfirmed (GPUs may still be billing)."""
        run, thread = self._run, self._thread
        return run is not None and ((thread is not None and thread.is_alive()) or run.mode in ("launching", "live")
                                    or not run.termination_confirmed)

    def status(self) -> dict:
        decision = self.decision()
        qual = load_qualification(self.state_dir)
        with self._lock:
            run, busy = self._run, self._busy()
        if run is not None and (busy or run.mode == "fallback"):
            # the fallback names its saved run only while that run is still served (/api/live/runs/<id>)
            available = run.saved_run_id is not None and (
                (qual is not None and qual.get("savedRunId") == run.saved_run_id)  # already loaded and checked above
                or load_saved_run(self.state_dir, run.saved_run_id) is not None)
            snap = run.snapshot(decision.budget_snapshot(), qualified=qual is not None, saved_run_available=available)
            if not decision.ledger_usable:  # the budget's amounts are stand-ins: say so next to them
                snap["reason"] += " " + decision.headline  # the full reason is in snap["budget"]["reason"]
            return snap
        mode, reason, qual = self._gate()
        if run is not None:  # a finished, cleanly terminated session: back to the gate (idle when allowed)
            reason = f"Last session ended: {run.reason} " + reason
        if not decision.approved and (mode == "idle" or not decision.ledger_usable):
            reason += " " + decision.headline  # the full reason is in budget.reason
        saved = qual["savedRunId"] if qual else None
        if mode == "unavailable":
            label = f"Live GX unavailable — playing saved GX run {saved}" if saved else NO_REHEARSAL_LABEL
            fallback = {"active": True, "label": label, "savedRunId": saved}
        else:
            fallback = {"active": False, "label": "", "savedRunId": saved}
        return {
            "schemaVersion": 1,
            "mode": mode,
            "reason": reason,
            "qualified": qual is not None,
            "budget": decision.budget_snapshot(),
            "workers": [],
            "fallback": fallback,
        }

    def launch(self, confirm_cost_usd) -> tuple[bool, str]:
        """-> (accepted, reason). Never launches unless available, qualified, guard-approved and cost-confirmed."""
        with self._lock:
            if self._closed:
                return False, "The server is shutting down; no new sessions."
            if self._busy():
                return False, "A session is still running (or its termination is unconfirmed)."
            mode, reason, qual = self._gate()
            if mode != "idle":
                return False, reason
            reserved = False
            try:
                with self.ledger.locked():
                    ledger = self.ledger.load()
                    decision = guard.evaluate(ledger)
                    if not decision.approved:
                        return False, decision.reason
                    if not cost_matches(confirm_cost_usd, decision.slot_estimate_usd):
                        return False, (f"confirmCostUsd must equal the current slot estimate ${decision.slot_estimate_usd:.2f} "
                                       f"to the cent (got {describe(confirm_cost_usd)}).")
                    self.ledger.save(ledger.reserve(decision.slot_estimate_usd))
                    reserved = True
            except LedgerLocked as e:
                return False, str(e)
            except OSError as e:  # the reservation could not be recorded (or its lock released): never launch on it
                kept = "the reservation was written and stays pending" if reserved else "nothing reserved"
                return False, f"The ledger could not be updated ({type(e).__name__}: {e}); {kept}, nothing launched."
            run_id = f"live-{uuid.uuid4().hex[:12]}"
            backend = self.backend_factory(run_id, decision.hard_timeout_s)
            self._launched_before |= self._run.launched_gpus if self._run is not None else frozenset()
            self._run = Orchestrator(backend, hard_timeout_s=decision.hard_timeout_s, saved_run_id=qual["savedRunId"])
            self._thread = threading.Thread(target=self._run.run, kwargs={"poll_interval_s": self.poll_interval_s},
                                            name=run_id, daemon=True)
            self._thread.start()
            return True, f"Launched {run_id}; ${decision.slot_estimate_usd:.2f} reserved as pending."

    def terminate(self, *, confirm_wait_s: float | None = None,
                  on_unconfirmed: Callable[[str], None] | None = None) -> tuple[bool, str]:
        """Stop and terminate. -> (confirmed, message); confirmed only as the module docstring defines it.
        Safe to call repeatedly: each call retries what is still unconfirmed.

        The session thread gets up to the worst-case stop time to finish its step and its one terminate round.
        A round is run here only if the thread did not run one for this stop (the session had already ended, or
        its fallback round had begun before this call). If the stop is then unconfirmed, `on_unconfirmed(reason)`
        is called FIRST; after that the call waits only while a cancel is queued (e.g. a late spawn), at most
        `confirm_wait_s`, and gives a queued cancel that settled one more round — also one that settled as failed
        before the wait began. Anything still unsettled is reported unconfirmed. Bound: `terminate_bound_s`.
        A confirmed stop says what it stopped, from the worker records: "Workers terminated.", "Nothing was
        launched." or "GPU 0 (bean) terminated; GPU 1 (triangular) never launched." """
        with self._lock:
            run, thread = self._run, self._thread
        if run is None:
            return True, "Nothing running."
        wait_s = self.confirm_wait_s if confirm_wait_s is None else confirm_wait_s
        rounds = run.terminate_rounds
        run.request_stop()
        if thread is not None:
            thread.join(timeout=self.join_timeout_s)
            if thread.is_alive():
                message = (f"Session thread still running after {self.join_timeout_s:.0f} s; termination unconfirmed. "
                           + run.reason)
                if on_unconfirmed:
                    on_unconfirmed(message)
                return False, message
        confirmed = run.confirm_stop() if run.terminate_rounds != rounds else run.stop_and_terminate()
        if not confirmed:
            if on_unconfirmed:
                on_unconfirmed(run.reason)
            waited = run.termination_pending
            if waited:
                run.wait_terminated(wait_s)
            # settled while waited for (confirmed, or failed with a call that can now be cancelled), or settled as
            # failed already (e.g. while on_unconfirmed was printing): either way one more round
            if run.queued_cancel_failed or (waited and not run.termination_pending):
                confirmed = run.stop_and_terminate()
        if not confirmed:
            return False, run.reason
        stopped = run.stopped
        return True, f"{stopped[0].upper()}{stopped[1:]}."

    def shutdown(self, on_unconfirmed: Callable[[str], None] | None = None) -> bool:
        """Process exit path (SIGINT/SIGTERM/server shutdown): refuse new launches, never leave GPU workers
        running, and wait up to the worst-case stop time — only while a cancel is queued — for it to be
        confirmed. `on_unconfirmed(reason)` is called before that wait. status() keeps answering throughout."""
        with self._lock:
            self._closed = True
        return self.terminate(confirm_wait_s=self.join_timeout_s, on_unconfirmed=on_unconfirmed)[0]
