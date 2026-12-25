"""Stop signals for the tests that stop a process, on Windows and elsewhere (decision D-070).

Windows can deliver one stop signal to another process: Ctrl+Break (SIGBREAK). It takes the place of the hangup there
and is sent for real. SIGINT and SIGTERM are raised inside the child instead, by a thread that reads their numbers
from a file (CHILD_SETUP): the same handler runs in the same thread, and a default disposition still ends the
process. That is not proof that a console's Ctrl-C arrives. Elsewhere every signal is sent by the system, as before.
"""
from __future__ import annotations

import atexit
import os
import queue
import signal
import subprocess
import tempfile
import threading

WINDOWS = os.name == "nt"
HANGUP = signal.SIGBREAK if WINDOWS else signal.SIGHUP

# First lines of every child: start like a foreground terminal session, whatever dispositions the test runner
# happened to inherit (R2-5: a runner started as a background job has SIGINT ignored).
CHILD_SETUP = r"""
import os, signal, threading, time
HANGUP = signal.SIGBREAK if os.name == "nt" else signal.SIGHUP
signal.signal(signal.SIGINT, signal.default_int_handler)
signal.signal(signal.SIGTERM, signal.SIG_DFL)
signal.signal(HANGUP, signal.SIG_DFL)
if os.name == "nt":
    def _raise_requested(done=0):
        while True:
            with open(os.environ["TEST_SIGNAL_FILE"], "rb") as f:
                numbers = f.read().split(b"\n")[:-1]
            for number in numbers[done:]:
                done += 1
                signal.raise_signal(int(number))
            time.sleep(0.005)
    threading.Thread(target=_raise_requested, daemon=True).start()
"""


def popen(argv: list[str], **kw) -> subprocess.Popen:
    if WINDOWS:  # its own group, so that Ctrl+Break reaches this child and not the test runner
        fd, path = tempfile.mkstemp(prefix="stop-signals-")
        os.close(fd)
        atexit.register(lambda: os.path.exists(path) and os.unlink(path))
        kw["env"] = {**(kw.get("env") or os.environ), "TEST_SIGNAL_FILE": path}
        proc = subprocess.Popen(argv, text=True, stderr=subprocess.PIPE, creationflags=subprocess.CREATE_NEW_PROCESS_GROUP, **kw)
        proc.signal_file = path
        return proc
    return subprocess.Popen(argv, text=True, stderr=subprocess.PIPE, **kw)


def send(proc: subprocess.Popen, *signals) -> None:
    for sig in signals:
        if not WINDOWS:
            proc.send_signal(sig)
        elif sig == HANGUP:
            proc.send_signal(signal.CTRL_BREAK_EVENT)
        else:
            with open(proc.signal_file, "ab") as f:
                f.write(b"%d\n" % sig)


def read_line(stream, within_s: float) -> str:
    """The stream's next line, or fail: the process must SAY it within `within_s`."""
    lines: queue.Queue = queue.Queue()
    threading.Thread(target=lambda: lines.put(stream.readline()), daemon=True).start()
    try:
        return lines.get(timeout=within_s)
    except queue.Empty:
        raise AssertionError(f"the process printed nothing for {within_s:.0f} s") from None


def is_running(pid: int) -> bool:
    if not WINDOWS:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        return True
    import ctypes  # os.kill(pid, 0) would send Ctrl-C on Windows

    kernel32 = ctypes.WinDLL("kernel32")
    kernel32.OpenProcess.restype = ctypes.c_void_p
    handle = kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
    if not handle:
        return False
    try:
        return kernel32.WaitForSingleObject(ctypes.c_void_p(handle), 0) != 0  # 0: it has ended
    finally:
        kernel32.CloseHandle(ctypes.c_void_p(handle))
