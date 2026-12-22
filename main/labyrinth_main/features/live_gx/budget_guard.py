"""Live GX budget guard (pure). Every allocation must pass `evaluate()`.

PRD (Budget and presentation figures): before each allocation, reconcile billed and pending
usage, allow for setup, idle time, storage and egress, and set resource limits and a hard timeout
within the remaining $40. Use replay when the next slot cannot fit.

    slot estimate = rate x (slot + setup + idle margin) + storage/egress allowance
    approve only if the ledger is reconciled and billed + pending + estimate <= ceiling

The rate, ceiling, slot length and rehearsal length come from `features/budget/pricing.py`
(PRD numbers). SETUP_MIN, IDLE_MARGIN_MIN and STORAGE_EGRESS_USD are NOT PRD numbers: they are
Labyrinth's conservative allowances until a measured rehearsal replaces them.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

from ..budget.pricing import CEILING_USD, LIVE_RATE_USD_PER_H, LIVE_SLOT_MIN, REHEARSAL_H

SETUP_MIN = 5.0             # per container launch: image pull + GX start-up (assumption, unmeasured)
IDLE_MARGIN_MIN = 5.0       # polling, retrieval and termination latency (assumption, unmeasured)
STORAGE_EGRESS_USD = 0.10   # checkpoint Volume + flux-sample egress allowance (assumption, unmeasured)
REHEARSAL_SETUPS = 2        # rehearsal = run from initialization + run continued from its checkpoint
PHASE_FRACTION = 0.5        # each rehearsal phase gets half of the rehearsal allocation's hard timeout


@dataclass(frozen=True)
class Ledger:
    """Cumulative Modal usage. `reconciled` is True only after a human has checked billed and
    pending against Modal's usage page; any new reservation makes it stale again."""
    billed: float
    pending: float
    reconciled: bool
    # Where the figures came from, for the refusal wording only (never part of a rule, never compared):
    # SOURCE_PRD_DEFAULT, SOURCE_RESERVED, SOURCE_RECORDED, or "" (unknown: the wording stays neutral).
    source: str = field(default="", compare=False)

    def reserve(self, amount_usd: float) -> Ledger:
        """Add a reservation to pending, rounded UP to the cent (never recorded below what was added)."""
        return replace(self, pending=ceil_cents(self.pending + amount_usd), reconciled=False, source=SOURCE_RESERVED)


SOURCE_PRD_DEFAULT = "prd_default"  # no ledger.json yet: pending is the PRD's provisionally posted figure
SOURCE_RESERVED = "reserved"        # pending includes slot estimates Labyrinth reserved since the last check
SOURCE_RECORDED = "recorded"        # figures a person recorded in ledger.json without marking them reconciled


@dataclass(frozen=True)
class GuardDecision:
    approved: bool
    reason: str
    ceiling_usd: float
    billed_usd: float
    pending_usd: float
    slot_estimate_usd: float
    hard_timeout_s: int
    ledger_usable: bool = True  # False: billed/pending are the conservative stand-ins, not the ledger's (see evaluate)
    summary: str = ""  # the reason's short form for a one-line status (the full reason goes in the budget object)

    @property
    def headline(self) -> str:
        return self.summary or self.reason

    def budget_snapshot(self) -> dict:
        """The `budget` object of contracts/live-status.schema.json."""
        return {
            "ceilingUsd": self.ceiling_usd,
            "billedUsd": self.billed_usd,
            "pendingUsd": self.pending_usd,
            "slotEstimateUsd": self.slot_estimate_usd,
            "slotFits": self.approved,
            "hardTimeoutS": self.hard_timeout_s,
            "reason": self.reason,  # D-063: the guard's own plain-language reason, shown next to the figures
        }


def ceil_cents(x: float) -> float:
    """Round a cost UP to the cent (never under-estimate); tolerant of float noise."""
    return math.ceil(round(x * 100.0, 6)) / 100.0


def planned_minutes(slot_min: float, setups: int = 1) -> float:
    return slot_min + setups * SETUP_MIN + IDLE_MARGIN_MIN


def slot_estimate_usd(slot_min: float = LIVE_SLOT_MIN, *, setups: int = 1, rate_usd_per_h: float = LIVE_RATE_USD_PER_H) -> float:
    return ceil_cents(rate_usd_per_h * planned_minutes(slot_min, setups) / 60.0 + STORAGE_EGRESS_USD)


def rehearsal_estimate_usd() -> float:
    return slot_estimate_usd(REHEARSAL_H * 60.0, setups=REHEARSAL_SETUPS)


def hard_timeout_s(remaining_usd: float, slot_min: float = LIVE_SLOT_MIN, *, setups: int = 1,
                   rate_usd_per_h: float = LIVE_RATE_USD_PER_H) -> int:
    """Wall-clock cap for the allocation: the planned duration, cut so that the GPU time it can
    bill (plus the storage allowance) stays within the remaining budget."""
    planned = planned_minutes(slot_min, setups) * 60.0
    affordable = max(0.0, (remaining_usd - STORAGE_EGRESS_USD) / rate_usd_per_h * 3600.0)
    return int(math.floor(min(planned, affordable)))


def planned_call_s(kind: str) -> int:
    """Planned wall-clock seconds for ONE worker call of `kind` (one setup included). This is the hard
    timeout the orchestrator enforces from launch; an approved allocation always gets at least this."""
    if kind == "live":
        return int(planned_minutes(LIVE_SLOT_MIN) * 60)
    if kind == "rehearsal":
        return int(planned_minutes(REHEARSAL_H * 60.0, REHEARSAL_SETUPS) * 60 * PHASE_FRACTION)
    raise ValueError(f"unknown worker kind {kind!r}")


def modal_startup_timeout_s() -> int:
    """Container start-up budget (image pull + cold start): the priced setup allowance."""
    return int(SETUP_MIN * 60)


def modal_timeout_s(kind: str) -> int:
    """Execution timeout Modal enforces on the deployed function of `kind`, counted from container start.

    Priced in stages: startup (<= modal_startup_timeout_s) + execution (this) == planned_call_s(kind), the
    orchestrator's hard timeout counted from just before the FIRST spawn. The worker stops GX
    modal_app.CHECKPOINT_MARGIN_S before this; that margin also covers the later spawn's lag, the worker's loop
    period, GX's stop wait, the checkpoint copy and the orchestrator's polling, so a worker whose cold start used
    the whole startup budget still reports `done` before the orchestrator gives up. GPU queueing before a container
    starts is bounded by nothing here: such a session can still end as a hard-timeout fallback (cancelled)."""
    return planned_call_s(kind) - modal_startup_timeout_s()


def _usable_usd(v) -> bool:
    """A ledger amount the guard can reason about: a finite, non-negative int or float that is also finite as a
    float. Never raises: an integer too large for a float (`math.isfinite(10**400)` raises OverflowError) is
    simply not usable, so a hand-edited ledger.json can only ever make the guard refuse."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return False
    try:
        return math.isfinite(v) and v >= 0
    except OverflowError:
        return False


def _unreconciled_why(ledger: Ledger, pending: float) -> str:
    """Where the unreconciled figures came from, in plain words; neutral when the source is unknown."""
    if ledger.source == SOURCE_PRD_DEFAULT:
        return (f"No ledger.json has been recorded yet, so pending (${pending:.2f}) is the PRD's provisionally posted "
                "figure: not a Modal bill and not a Labyrinth estimate.")
    if ledger.source == SOURCE_RESERVED:
        return (f"Pending (${pending:.2f}) includes the cost of allocations Labyrinth reserved since the last check: "
                "estimates rounded up to the cent, not Modal's bill.")
    if ledger.source == SOURCE_RECORDED:
        return "ledger.json holds recorded figures, but they are not marked as checked (reconciled is not true)."
    return "These figures have not been confirmed as checked."


def evaluate(ledger: Ledger, *, slot_min: float = LIVE_SLOT_MIN, setups: int = 1, ceiling_usd: float = CEILING_USD,
             rate_usd_per_h: float = LIVE_RATE_USD_PER_H, label: str = "slot") -> GuardDecision:
    """An unusable ledger (amounts not finite, non-negative numbers; a file that could not be read) is refused and
    reported as the whole budget spent: billed = the ceiling, pending 0, hard timeout 0. Those stand-ins are never
    0 + 0 (which would read as "nothing spent"), and the reason says they are not the ledger's figures.
    `label` names the allocation in the reason only ("slot", "rehearsal allocation"); it changes no rule."""
    estimate = slot_estimate_usd(slot_min, setups=setups, rate_usd_per_h=rate_usd_per_h)
    values_ok = all(_usable_usd(v) for v in (ledger.billed, ledger.pending))
    billed = float(ledger.billed) if values_ok else float(ceiling_usd)
    pending = float(ledger.pending) if values_ok else 0.0
    remaining = ceiling_usd - billed - pending
    timeout = hard_timeout_s(remaining, slot_min, setups=setups, rate_usd_per_h=rate_usd_per_h) if values_ok else 0

    def decide(ok: bool, summary: str, detail: str = "") -> GuardDecision:
        reason = summary + (" " + detail if detail else "")
        return GuardDecision(ok, reason, ceiling_usd, round(billed, 2), round(pending, 2), estimate, timeout, values_ok,
                             summary)

    if not values_ok:
        return decide(False, "Budget guard refused: ledger.json is unusable (billed/pending must be finite, non-negative "
                             "numbers, and the file must be readable); the budget figures shown are stand-ins, not read "
                             "from the ledger.",
                      f"Until it is fixed and reconciled the budget is reported as fully spent (billed = the "
                      f"${ceiling_usd:.2f} ceiling, pending $0.00). No {label} can start until a person fixes or restores "
                      "the file (checked against Modal's usage page).")
    total = billed + pending + estimate
    if not ledger.reconciled:
        fits = total <= ceiling_usd + 1e-9
        return decide(False, f"Budget guard refused: ledger not reconciled (billed ${billed:.2f}, pending ${pending:.2f}).",
                      _unreconciled_why(ledger, pending) + f" No {label} may start, however much budget looks left, until "
                      "a person checks billed and pending against Modal's usage page and records them in ledger.json "
                      f"with reconciled set to true. If the checked figures match these, the next {label} "
                      f"(${estimate:.2f}) would bring the total to ${total:.2f} of the ${ceiling_usd:.2f} ceiling, which "
                      + ("fits." if fits else "would still not fit."))
    if total > ceiling_usd + 1e-9:  # unrounded: $40.004 is over the ceiling (1e-9 absorbs float noise only)
        return decide(False, f"Budget guard refused: billed ${billed:.2f} + pending ${pending:.2f} + {label} "
                             f"${estimate:.2f} = ${total:.2f} exceeds the ${ceiling_usd:.2f} ceiling.",
                      f"Only ${max(0.0, remaining):.2f} is left and the next {label} ({slot_min:g} min) is estimated at "
                      f"${estimate:.2f}. Use replay (the saved run).")
    return decide(True, f"Budget guard approves: billed ${billed:.2f} + pending ${pending:.2f} + {label} ${estimate:.2f} "
                        f"= ${total:.2f} <= ${ceiling_usd:.2f}.",
                  f"That leaves ${ceiling_usd - total:.2f}. The session is stopped after a hard timeout of {timeout} s, "
                  "which caps the GPU time it can bill at the estimate (the setup, idle and storage allowances in that "
                  "estimate are unmeasured assumptions).")
