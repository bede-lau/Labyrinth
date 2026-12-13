"""Heat model version 14 (D-056, ratings corrected by D-057): W7-X's predicted toroidal-current shift of the strike line
towards the pumping gap, and the DC control coils that move it back (tasks/10-heat-field/MODEL.md, "Version 14").
D-056 predicted an overload of the end tile against a 2 MW/m^2 rating; that rating belongs to the side face of the gap
tile, not to the top surface that takes the strike line, which is rated 5 MW/m^2 (Boscary et al., "Power load limits of
the W7-X target elements", §3; D-057). At W7-X's 7 MW plate load no zone is over its rating: the event is computed and
reported, and the build stops only if it cannot be computed.

A PREDICTED scenario, never measured as an event. The net toroidal (bootstrap) current grows on the L/R time,
I_tor(t) = I_inf (1 - exp(-t/tau)) (Geiger et al., IAEA FEC 2010 THC/P2-02: 43 kA, 40 s at 7 MW), and moves the strike
line along the target element towards the pumping gap while it is below I_inf. In the target coordinate s (m, the
distance from the pumping gap along the element, s >= 0 on the target) the footprint is a Gaussian of integral width
lambda_int (sigma_s = lambda_int / sqrt(2 pi)) centred at

    s_k(t) = s_43 - k_I (I_inf - I_tor(t)) - k_cc I_cc,k(t)

with its peak the version-12 plate load q_plate,k of divertor k (coils off, full correction, the state's f), power
conserved over a toroidal wetted length L_wet,k = A_wet w_k / (b_k lambda_int). Each zone of the element (end tile,
top-end tile, main area) is compared with its rating: pass/fail is heat flux, not temperature. The part of the
footprint at s < 0 enters the pumping gap and is reported as a fraction of the divertor's plate power.

The loop (the reference policy the renderer mirrors, `command`): at every step it forecasts the zone loads along
I_tor(t') for t' in [t, t + H] (window times only), commands, for each divertor, the least negative I_cc in
[-coilCurrentMax, 0] that keeps every zone at or below loopMargin times its rating at every forecast time (if none
does, the least negative one that does so at the earliest forecast time), ramps towards it at coilRampRate, and
releases when the forecast clears. If the coils at the cap cannot hold a zone at the UNSEEDED load (f = fRad), the v12
seeding backup raises the seeding target to fRadMax (the radiated fraction follows it with tauRad) until they could;
in the base case it is not needed.

Everything here is a closed form on a fixed time grid: deterministic, no randomness, no wall clock.
"""
from __future__ import annotations

import math
from collections.abc import Callable, Mapping

import numpy as np

from . import model as hm

N_DIV = hm.N_DIVERTERS
ZONES: tuple[tuple[str, str, str], ...] = (  # id, label, rating parameter (in order from the gap)
    ("edge", "end tile", "ratingEdge"),  # id "edge" kept (contract key); the end top tile, D-057
    ("topEnd", "top-end tile", "ratingTopEnd"),
    ("main", "main area", "ratingMain"),
)
SUMMARY_CURRENTS = (22.0, 27.0, 32.0, 37.0, 42.0)  # kA: the coils-off summary rows (plus the run end and I_inf)
FIXTURE_CURRENTS = tuple(float(i) for i in range(22, 33))  # kA: "overloaded at 22–32 kA" checked at every kA
SERIES_EVERY = 10  # the series written for the renderer's chart: every 10th event step (1 s)
CAP_TOLERANCE = 1e-9  # kA: |I_cc| within this of the cap counts as at the cap
ENTRY_WITHOUT_PRERAMP = "the loop switched on at t_0 with I_cc = 0 (no forecast before the window)"


def corner_bands(p: Mapping[str, float]) -> list[dict]:
    """The sourced band (D-056): s_43 in {3, 7} cm, k_I in {0.14, 0.40} cm/kA, k_cc in {11.7, 17} cm/kA (8 corners)."""
    return [{"s43": s43, "kI": ki, "kcc": kcc}
            for s43 in (p["strikeAt43Low"], p["strikeAt43High"])
            for ki in (p["strikeShiftLow"], p["strikeShiftHigh"])
            for kcc in (p["coilShift"], p["coilShiftHigh"])]


def midpoint_band(p: Mapping[str, float]) -> dict:
    return {"s43": p["strikeAt43"], "kI": p["strikeShift"], "kcc": p["coilShift"]}


# ---- closed forms -----------------------------------------------------------------------------------------------------
def sigma_s(p: Mapping[str, float]) -> float:
    """sigma_s = lambda_int / sqrt(2 pi): a Gaussian of peak q has the integral q lambda_int."""
    return p["footprintWidth"] / math.sqrt(hm.TWO_PI)


def zone_bounds(p: Mapping[str, float]) -> list[tuple[float, float]]:
    """[a, b] of each zone along s (m): the end tile [0, L], the top-end tile [L, 2L], the main area [2L, L_el]."""
    t = p["edgeTileLength"]
    return [(0.0, t), (t, 2 * t), (2 * t, p["elementLength"])]


def ratings(p: Mapping[str, float]) -> list[float]:
    return [p[key] for _, _, key in ZONES]


def current(p: Mapping[str, float], t):
    """I_tor(t) = I_inf (1 - exp(-t/tau)) (kA)."""
    return p["currentInf"] * (1 - np.exp(-np.asarray(t, dtype=float) / p["currentTau"]))


def time_at_current(p: Mapping[str, float], itor: float) -> float:
    """t at which I_tor = itor < I_inf: -tau ln(1 - itor/I_inf) (s)."""
    return -p["currentTau"] * math.log(1 - itor / p["currentInf"])


def window_start(p: Mapping[str, float]) -> float:
    """t_0: the time at which I_tor reaches currentWindowStart (s)."""
    return time_at_current(p, p["currentWindowStart"])


def event_end(p: Mapping[str, float]) -> float:
    return p["eventEndTau"] * p["currentTau"]


def strike_position(p: Mapping[str, float], band: Mapping[str, float], itor, icc=0.0):
    """s_k = s_43 - k_I (I_inf - I_tor) - k_cc I_cc (m): linear in both currents (an estimate)."""
    return band["s43"] - band["kI"] * (p["currentInf"] - np.asarray(itor, dtype=float)) - band["kcc"] * np.asarray(icc, dtype=float)


def zone_peaks(p: Mapping[str, float], q_peak: float, s) -> np.ndarray:
    """The largest load of the footprint inside each zone (MW/m^2): q_peak exp(-d^2/(2 sigma_s^2)), d the distance from
    the centre s to the zone's interval (0 inside it). Shape (..., 3) for s of shape (...)."""
    sig = sigma_s(p)
    s = np.asarray(s, dtype=float)
    out = []
    for a, b in zone_bounds(p):
        d = np.where(s < a, a - s, np.where(s > b, s - b, 0.0))
        out.append(q_peak * np.exp(-(d * d) / (2 * sig * sig)))
    return np.stack(out, axis=-1)


def normal_cdf(x):
    """Phi(x) = erfc(-x/sqrt 2)/2."""
    x = np.asarray(x, dtype=float)
    return 0.5 * np.vectorize(math.erfc)(-x / math.sqrt(2))


def fractions(p: Mapping[str, float], s) -> dict:
    """Fractions of the footprint's power (a Gaussian of sigma_s centred at s): in the pumping gap (s' < 0), on the
    element (0 <= s' <= L_el) and beyond its far end (s' > L_el). They sum to 1 exactly (up to rounding)."""
    sig = sigma_s(p)
    s = np.asarray(s, dtype=float)
    gap = normal_cdf(-s / sig)
    beyond = normal_cdf(-(p["elementLength"] - s) / sig)
    return {"gap": gap, "target": 1 - gap - beyond, "beyond": beyond}


def wetted_length(p: Mapping[str, float], b: float, w: float) -> float:
    """L_wet,k = A_wet w_k / (b_k lambda_int) (m): with it the footprint carries the divertor's plate power,
    q_plate,k lambda_int L_wet,k = P_k b_k p_k/(A_wet w_k) lambda_int L_wet,k = P_k p_k."""
    return p["wettedArea"] * w / (b * p["footprintWidth"])


def target_grid(p: Mapping[str, float]) -> np.ndarray:
    """The 1-D display grid: nodes s_i = i L_el / N_s, i = 0..N_s (the zone edges are nodes, 13 cells per tile)."""
    n = int(p["targetCells"])
    return p["elementLength"] * np.arange(n + 1) / n


def footprint(p: Mapping[str, float], q_peak: float, s_centre: float, s=None) -> np.ndarray:
    """q(s) = q_peak exp(-(s - s_k)^2 / (2 sigma_s^2)) on the grid (MW/m^2)."""
    s = target_grid(p) if s is None else np.asarray(s, dtype=float)
    sig = sigma_s(p)
    return q_peak * np.exp(-((s - s_centre) ** 2) / (2 * sig * sig))


def required_current(p: Mapping[str, float], q_peak: float, s0, kcc: float, margin: float | None = None):
    """The least negative I_cc (kA, <= 0) that keeps every zone at or below margin x rating, for a coils-off centre s0
    (array), and whether that is possible at all. Negative I_cc moves the strike line away from the gap (s grows; measured
    on the vertical target, Śleczka 2018, assumed for the horizontal target): each
    zone whose peak exceeds margin x rating forbids the open interval (a - d, b + d), d = sigma_s sqrt(2 ln(q/(m r)));
    s is pushed out of each forbidden interval upwards, in order of their lower ends. Impossible when the main area is
    forbidden (q > m x 10 MW/m^2) and s would have to leave the element. Returns (I_req, feasible) arrays."""
    m = p["loopMargin"] if margin is None else margin
    sig = sigma_s(p)
    s0 = np.asarray(s0, dtype=float)
    s = s0.copy()
    feasible = np.ones_like(s0, dtype=bool)
    forbidden = []
    for (a, b), r in zip(zone_bounds(p), ratings(p), strict=True):
        if q_peak > m * r:
            d = sig * math.sqrt(2 * math.log(q_peak / (m * r)))
            forbidden.append((a - d, b + d, b == p["elementLength"]))
    for lo, hi, last in sorted(forbidden):
        inside = (s > lo) & (s < hi)
        if last:
            feasible = feasible & ~inside
        s = np.where(inside, hi, s)
    return -(s - s0) / kcc, feasible


SAFE_TOLERANCE = 1e-12  # m: a strike line within this of a forbidden interval's end counts as outside it


def forbidden_intervals(p: Mapping[str, float], q_peak: float, margin: float | None = None) -> list[tuple[float, float]]:
    """The open intervals of s in which the footprint (peak q_peak) would put some zone above margin x rating: zone
    [a, b] with q_peak > m r forbids (a - d, b + d), d = sigma_s sqrt(2 ln(q_peak/(m r)))."""
    m = p["loopMargin"] if margin is None else margin
    sig = sigma_s(p)
    out = []
    for (a, b), r in zip(zone_bounds(p), ratings(p), strict=True):
        if q_peak > m * r:
            d = sig * math.sqrt(2 * math.log(q_peak / (m * r)))
            out.append((a - d, b + d))
    return out


def command(p: Mapping[str, float], q_peak: float, s0w: np.ndarray, kcc: float) -> tuple[float, bool]:
    """The loop's command for one divertor at one step (the reference policy). s0w: the coils-off strike line at the
    forecast times (window times in [t, t + H]; s0w[0] is the earliest). Candidates: 0, -cap, and every I_cc that puts
    the strike line exactly at the upper end of a forbidden interval at some forecast time, clipped to [-cap, 0].
    Target: the least negative candidate that keeps every zone within margin x rating at EVERY forecast time; if none
    does, the least negative one that does so at the earliest forecast time (the strike line may have to cross a zone
    later; it is not commanded into one now); if none does even that, -cap and seeding (the coils at the cap cannot
    hold). Returns (target kA, seeding needed)."""
    cap = p["coilCurrentMax"]
    bad = forbidden_intervals(p, q_peak)
    if not bad:
        return 0.0, False
    cands = [np.array([0.0, -cap])] + [-(h - s0w) / kcc for _, h in bad]
    c = np.unique(np.clip(np.concatenate(cands), -cap, 0.0))[::-1]  # least negative first
    s = s0w[None, :] - kcc * c[:, None]
    unsafe = np.zeros(s.shape, dtype=bool)
    for lo, h in bad:
        unsafe |= (s > lo + SAFE_TOLERANCE) & (s < h - SAFE_TOLERANCE)
    all_ok = ~unsafe.any(axis=1)
    if all_ok.any():
        return float(c[np.argmax(all_ok)]), False
    now_ok = ~unsafe[:, 0]
    if now_ok.any():
        return float(c[np.argmax(now_ok)]), False
    return -cap, True


# ---- the run ------------------------------------------------------------------------------------------------------------
def time_grid(p: Mapping[str, float], preramp: bool = True) -> tuple[np.ndarray, int]:
    """Event times t_n = t_0 + n dt_ev up to t_end, and (preramp) back to the pulse start (t >= 0) so the loop can act
    on its forecast before the window; returns (times, index of t_0)."""
    t0, dt = window_start(p), p["eventStep"]
    n_end = int(math.floor((event_end(p) - t0) / dt + 1e-9))
    n_pre = int(math.floor(t0 / dt + 1e-9)) if preramp else 0
    n = np.arange(-n_pre, n_end + 1)
    return t0 + n * dt, n_pre


def run_event(p: Mapping[str, float], band: Mapping[str, float], q_of_f: Callable[[float], np.ndarray],
              loop: bool, preramp: bool = True) -> dict:
    """One event run. q_of_f(f) -> the four plate peaks (MW/m^2) at radiated fraction f (coils off, full correction).
    loop False: every I_cc = 0, f = fRad (coils off). loop True: the reference policy (module docstring). Returns the
    window samples (t >= t_0): t, I_tor, per divertor s_k, I_cc,k, the zone loads (..., 3), the gap fraction, f and the
    seeding flag."""
    times, i0 = time_grid(p, preramp and loop)
    dt = p["eventStep"]
    itor = current(p, times)
    s_off = strike_position(p, band, itor)  # coils-off centre at every time (the same for every divertor)
    win = np.arange(len(times)) >= i0
    horizon = int(round(p["loopHorizon"] / dt))
    cap = p["coilCurrentMax"]
    icc = np.zeros(N_DIV)
    f = p["fRad"]
    keep = {"icc": [], "f": [], "seeding": [], "q": []}
    q_unseeded = np.asarray(q_of_f(p["fRad"]), dtype=float)
    for n in range(len(times)):
        q = q_of_f(f)
        seeding = False
        target = np.zeros(N_DIV)
        if loop:
            lo = max(n, i0)
            hi = min(n + horizon, len(times) - 1)
            if lo <= hi:
                for k in range(N_DIV):
                    target[k], _ = command(p, float(q[k]), s_off[lo:hi + 1], band["kcc"])
                    # seeding (the v12 backup) is decided on the UNSEEDED load: it is requested while the coils at the
                    # cap could not hold it, and released once they could (no chatter as f falls back)
                    seeding = seeding or command(p, float(q_unseeded[k]), s_off[lo:hi + 1], band["kcc"])[1]
        if n >= i0:
            keep["icc"].append(icc.copy())
            keep["f"].append(f)
            keep["seeding"].append(seeding)
            keep["q"].append(np.asarray(q, dtype=float).copy())
        if loop:
            step = p["coilRampRate"] * dt
            icc = np.clip(icc + np.clip(target - icc, -step, step), -cap, cap)
            r = p["fRadMax"] if seeding else p["fRad"]
            f = f + (r - f) * (1 - math.exp(-dt / p["tauRad"]))
    t = times[win]
    icc_w = np.array(keep["icc"]).T  # (4, N)
    qs = np.array(keep["q"]).T  # (4, N)
    s = s_off[win][None, :] - band["kcc"] * icc_w
    loads = np.stack([zone_peaks(p, 1.0, s[k]) * qs[k][:, None] for k in range(N_DIV)])  # (4, N, 3)
    return {"t": t, "itor": itor[win], "s": s, "icc": icc_w, "loads": loads, "q": qs,
            "gap": fractions(p, s)["gap"], "f": np.array(keep["f"]), "seeding": np.array(keep["seeding"]),
            "ratings": np.array(ratings(p))}


# ---- reports ------------------------------------------------------------------------------------------------------------
def _ratio(run: dict) -> np.ndarray:
    return run["loads"] / run["ratings"][None, None, :]


def steady(p: Mapping[str, float], band: Mapping[str, float], q: np.ndarray, itor: float, icc=0.0) -> dict:
    """The coils-off (or given I_cc) state at a fixed I_tor: per divertor zone loads, load/rating and gap fraction."""
    s = strike_position(p, band, itor, icc)
    loads = np.stack([zone_peaks(p, float(q[k]), s) for k in range(N_DIV)])  # (4, 3)
    return {"itor": float(itor), "s": float(s), "loads": loads, "ratio": loads / np.array(ratings(p))[None, :],
            "gap": float(fractions(p, s)["gap"])}


def _zone_dict(values) -> dict:
    return {zid: float(v) for (zid, _, _), v in zip(ZONES, values, strict=True)}


def off_report(p: Mapping[str, float], band: Mapping[str, float], run: dict, q: np.ndarray) -> dict:
    """(a) coils off: summary rows, first and last time over rating per divertor and zone, the 43 kA end state, the
    run end, and the gap fraction."""
    ratio = _ratio(run)
    rows = []
    for itor in SUMMARY_CURRENTS:
        st = steady(p, band, q, itor)
        rows.append({"itor": itor, "t": time_at_current(p, itor), "s": st["s"], "gapFraction": st["gap"],
                     "loadRatio": [_zone_dict(st["ratio"][k]) for k in range(N_DIV)],
                     "load": [_zone_dict(st["loads"][k]) for k in range(N_DIV)]})
    over = []
    for k in range(N_DIV):
        zones = {}
        for z, (zid, _, _) in enumerate(ZONES):
            idx = np.nonzero(ratio[k, :, z] > 1)[0]
            zones[zid] = (None if idx.size == 0 else
                          {"firstT": float(run["t"][idx[0]]), "firstItor": float(run["itor"][idx[0]]),
                           "lastT": float(run["t"][idx[-1]]), "lastItor": float(run["itor"][idx[-1]]),
                           "duration": float(idx.size * p["eventStep"])})
        over.append(zones)
    end43 = steady(p, band, q, p["currentInf"])
    last = {"t": float(run["t"][-1]), "itor": float(run["itor"][-1]),
            "loadRatio": [_zone_dict(ratio[k, -1]) for k in range(N_DIV)],
            "gapFraction": float(run["gap"][0, -1])}
    return {
        "summary": rows,
        "maxLoadRatio": [_zone_dict(ratio[k].max(axis=0)) for k in range(N_DIV)],
        "overRating": over,
        "anyOverRating": bool((ratio > 1).any()),
        "end43": {"itor": end43["itor"], "s": end43["s"], "gapFraction": end43["gap"],
                  "loadRatio": [_zone_dict(end43["ratio"][k]) for k in range(N_DIV)],
                  "overRating": bool((end43["ratio"] > 1).any())},
        "runEnd": last,
        "gapFraction": {"atStart": float(run["gap"][0, 0]), "max": float(run["gap"].max()), "atEnd": float(run["gap"][0, -1])},
    }


def loop_report(p: Mapping[str, float], run: dict) -> dict:
    """(b) with the loop: max zone load/rating, the I_cc used, time at the cap, seeding, when the coils act and
    release, and the gap fraction."""
    ratio = _ratio(run)
    cap = p["coilCurrentMax"]
    dt = p["eventStep"]
    per = []
    for k in range(N_DIV):
        i = run["icc"][k]
        on = np.nonzero(i < 0)[0]
        released = None
        if on.size and on[-1] + 1 < i.size:
            released = float(run["t"][on[-1] + 1])
        per.append({"maxLoadRatio": _zone_dict(ratio[k].max(axis=0)),
                    "iccMin": float(i.min()), "iccAtStart": float(i[0]), "iccAtEnd": float(i[-1]),
                    "timeAtCap": float((np.abs(i) >= cap - CAP_TOLERANCE).sum() * dt),
                    "releasedAt": released})
    return {
        "perDivertor": per,
        "maxLoadRatio": float(ratio.max()),
        "withinRating": bool((ratio <= 1).all()),
        "timeOverRating": float((ratio > 1).any(axis=(0, 2)).sum() * dt),
        "iccMin": float(run["icc"].min()),
        "timeAtCap": max(d["timeAtCap"] for d in per),
        "seedingUsed": bool(run["seeding"].any()),
        "timeSeeded": float(run["seeding"].sum() * dt),
        "gapFraction": {"atStart": float(run["gap"][:, 0].max()), "max": float(run["gap"].max())},
    }


def case(p: Mapping[str, float], band: Mapping[str, float], q_of_f: Callable[[float], np.ndarray]) -> dict:
    """(a) and (b) for one band point, plus the no-pre-ramp entry (reported). "pass" means COMPUTED (every load
    ratio, current and position finite; D-057): it no longer requires an overload."""
    q0 = q_of_f(p["fRad"])
    off_run = run_event(p, band, q_of_f, loop=False)
    loop_run = run_event(p, band, q_of_f, loop=True)
    entry_run = run_event(p, band, q_of_f, loop=True, preramp=False)
    off = off_report(p, band, off_run, q0)
    lp = loop_report(p, loop_run)
    entry_ratio = _ratio(entry_run)
    entry = {"description": ENTRY_WITHOUT_PRERAMP, "maxLoadRatio": float(entry_ratio.max()),
             "timeOverRating": float((entry_ratio > 1).any(axis=(0, 2)).sum() * p["eventStep"])}
    return {"band": {k: float(v) for k, v in band.items()}, "startS": float(off_run["s"][0, 0]),
            "coilsOff": off, "loop": lp, "entryWithoutPreramp": entry,
            "pass": computed(off_run, loop_run, entry_run), "_runs": (off_run, loop_run)}


def computed(*runs: dict) -> bool:
    """True when every run's time, current, strike line, coil current and zone loads are finite (D-057: the event
    could be computed; whether any zone is over its rating is reported, not required)."""
    keys = ("t", "itor", "s", "icc", "loads", "gap")
    return bool(all(np.isfinite(np.asarray(r[k], dtype=float)).all() for r in runs for k in keys))


def _last_edge_over(off: dict) -> dict | None:
    """The latest end-tile over-rating span among the divertors (coils off), or None."""
    spans = [o["edge"] for o in off["overRating"] if o["edge"]]
    return max(spans, key=lambda s: s["lastT"]) if spans else None


SENSITIVITY_HORIZON = 15.0  # s: reported only, for a failing corner (the parameter stays loopHorizon)
SENSITIVITY_RAMP = 5.0  # kA/s: reported only, for a failing corner (the parameter stays coilRampRate)


def corner_summary(c: dict, p: Mapping[str, float] | None = None,
                   q_of_f: Callable[[float], np.ndarray] | None = None) -> dict:
    off, lp = c["coilsOff"], c["loop"]
    first = [o["edge"]["firstItor"] if o["edge"] else None for o in off["overRating"]]
    hits = [v for v in first if v is not None]
    start = c["startS"]
    reason = None
    if not lp["withinRating"]:
        reason = (f"the coils-off strike line starts in the pumping gap (s = {100 * start:.1f} cm at 22 kA) and later "
                  "crosses the end tile; I_cc <= 0 can only move it away from the gap, so in this run it crosses the "
                  "end tile inside the window, and while it crosses at the ramp rate the footprint's peak sits on the end tile "
                  f"({lp['timeOverRating']:.1f} s over the rating); seeding is not triggered because the cap could hold "
                  "the zone at every instant")
        if p is not None and q_of_f is not None:
            band = c["band"]
            hz = loop_report({**p, "loopHorizon": SENSITIVITY_HORIZON},
                             run_event({**p, "loopHorizon": SENSITIVITY_HORIZON}, band, q_of_f, loop=True))
            rr = loop_report({**p, "coilRampRate": SENSITIVITY_RAMP},
                             run_event({**p, "coilRampRate": SENSITIVITY_RAMP}, band, q_of_f, loop=True))
            reason += (f". It fails because the {p['loopHorizon']:g} s forecast horizon, fixed before the run, does not "
                       "reach the crossing from before t_0: with a "
                       f"{SENSITIVITY_HORIZON:g} s horizon the loop "
                       + ("passes (max load/rating " f"{hz['maxLoadRatio']:.3f}) by pre-crossing in the unmodelled "
                          "limited phase" if hz["withinRating"] else
                          f"still fails ({hz['timeOverRating']:.1f} s over)")
                       + f". The time over also depends on the estimated {p['coilRampRate']:g} kA/s ramp: at "
                       f"{SENSITIVITY_RAMP:g} kA/s it is {rr['timeOverRating']:.1f} s instead of "
                       f"{lp['timeOverRating']:.1f} s. Neither the horizon nor the ramp is changed (reported only)")
    return {"band": c["band"], "startS": start, "coilsOffOverRating": off["anyOverRating"],
            "edgeFirstOverItor": min(hits) if hits else None,
            "end43OverRating": off["end43"]["overRating"],
            "coilsOffMaxLoadRatio": max(max(d.values()) for d in off["maxLoadRatio"]),
            "loopMaxLoadRatio": lp["maxLoadRatio"], "loopWithinRating": lp["withinRating"],
            "loopTimeOverRating": lp["timeOverRating"], "failureReason": reason,
            "iccMin": lp["iccMin"], "timeAtCap": lp["timeAtCap"], "seedingUsed": lp["seedingUsed"],
            "pass": c["pass"]}


def series(c: dict) -> dict:
    """The midpoint run sampled every SERIES_EVERY steps (1 s), for the renderer's comparison chart and as its
    reference: t, I_tor, and per divertor the coils-off and loop end-tile load/rating, I_cc and the strike line."""
    off, lp = c["_runs"]
    sl = slice(0, None, SERIES_EVERY)
    r_off, r_lp = _ratio(off), _ratio(lp)
    return {"t": [float(v) for v in off["t"][sl]], "itor": [float(v) for v in off["itor"][sl]],
            "edgeRatioOff": [[float(v) for v in r_off[k, sl, 0]] for k in range(N_DIV)],
            "edgeRatioLoop": [[float(v) for v in r_lp[k, sl, 0]] for k in range(N_DIV)],
            "maxZoneRatioLoop": [[float(v) for v in r_lp[k, sl].max(axis=1)] for k in range(N_DIV)],
            "icc": [[float(v) for v in lp["icc"][k, sl]] for k in range(N_DIV)],
            "sOff": [float(v) for v in off["s"][0, sl]],
            "sLoop": [[float(v) for v in lp["s"][k, sl]] for k in range(N_DIV)],
            "gapFractionOff": [float(v) for v in off["gap"][0, sl]]}


def plate_peaks(m: hm.Model) -> Callable[[float], np.ndarray]:
    """q_of_f for a model: the version-12 plate loads (coils off, full correction, t = 0) at radiated fraction f."""
    off = (0,) * N_DIV

    def q_of_f(f: float) -> np.ndarray:
        return np.asarray(m.solve(0, off, f)["q_plate"], dtype=float)

    return q_of_f


# ---- fixtures (claimed vs computed; nothing is tuned to them) -------------------------------------------------------------
HOLBE = ("H. Hölbe et al., \"A numerical study how a scraper element affects the plasma operation of W7-X\", "
         "EUROfusion WPS1-PR(16)16074 (preprint): \"the divertor edge is too heavily loaded during the Itor = 22 kA "
         "transitional phase\"; \"when the toroidal currents are fully relaxed ... no SE is needed\"; element ends "
         "qualified for up to 3 MW/m2")
LORE = ("J.D. Lore et al., Nucl. Fusion 59 (2019), doi:10.1088/1741-4326/ab18d1: at ~22-32 kA the target edges are "
        "\"predicted to receive fluxes in excess of the 5 MW/m2 rating\"; 32 and 43 kA: stripe 3-7 cm from the pumping gap; "
        "~5 kA moved the profile 1-2 cm away from the gap; a 2 % transform reduction (~13-14 kA) moves it ~2-3 cm "
        "towards the gap")
SLECZKA = ("M. Śleczka et al., \"Modulation of the strike line position using control coils in Wendelstein 7-X\", EPS 2018 "
           "P2.1020 (full paper): ±600 A at 5 Hz moved the vertical strike line 7 cm towards the gap at +600 A, \"The "
           "maximum amplitude of the movement is 14 cm\"; the horizontal one up to 20 cm; DC up to 2500 A")
EVENT_SOURCES = {"holbe-lore": HOLBE + "; " + LORE, "lore": LORE, "sleczka": SLECZKA}
STATE_CLAIM = "overloaded at 22–32 kA, acceptable at 43 kA"


def overload_state(p: Mapping[str, float], band: Mapping[str, float], q: np.ndarray) -> str:
    """The coils-off state as Hölbe/Lore state it: the end tile (any divertor) over its rating (ratingEdge, 5 MW/m^2
    since D-057) at every kA of 22-32 kA, and every zone of every divertor within its rating at I_inf."""
    over = [bool((steady(p, band, q, i)["ratio"][:, 0] > 1).any()) for i in FIXTURE_CURRENTS]
    first = ("overloaded at 22–32 kA" if all(over) else "not overloaded at 22–32 kA" if not any(over)
             else "partly overloaded at 22–32 kA")
    end = steady(p, band, q, p["currentInf"])
    second = "acceptable at 43 kA" if not (end["ratio"] > 1).any() else "overloaded at 43 kA"
    return f"{first}, {second}"


def event_fixtures(p: Mapping[str, float], q: np.ndarray, last_over: dict | None = None) -> list[dict]:
    band = midpoint_band(p)
    shift = lambda d_ka: 100 * float(strike_position(p, band, p["currentInf"]) - strike_position(p, band, p["currentInf"] - d_ka))  # noqa: E731
    sweep = 100 * float(strike_position(p, band, p["currentInf"], -0.6) - strike_position(p, band, p["currentInf"], 0.6))
    out = []
    state = overload_state(p, band, q)
    edge_max = max(float(steady(p, band, q, i)["ratio"][:, 0].max()) for i in FIXTURE_CURRENTS)
    edge_load = edge_max * p["ratingEdge"]  # MW/m^2: the highest end-tile load in 22-32 kA
    if state == STATE_CLAIM:
        verdict = " The claimed state is reproduced (a match at this rating)."
    else:
        verdict = (" The claimed state is NOT reproduced: a MISMATCH, displayed and not tuned."
                   + (" Lore states the overload against a 5 MW/m² rating, so the sources predict a peak above "
                      "5 MW/m² at the end tile that the model's reduced footprint (one 10 cm Gaussian carrying the "
                      "detached version-12 plate load) does not give." if edge_load <= 5.0 else ""))
    qual = (f" Hölbe's {p['qualificationEdge']:g} MW/m² qualification is "
            + ("exceeded" if edge_load > p["qualificationEdge"] else "not exceeded")
            + f" (highest end-tile load {edge_load:.2f} MW/m²).")
    over_text = ("" if last_over is None else
                 f" With the coils off the end tile is over its rating until {last_over['lastT']:.2f} s (I_tor "
                 f"{last_over['lastItor']:.1f} kA).")
    out.append({"id": "holbe-lore-edge-overload",
                "description": ("Hölbe et al. 2016 / Lore et al. 2019 (EMC3-EIRENE, field-line diffusion): the target "
                                "edge is overloaded in the 22–32 kA transitional phase and acceptable once the current "
                                "has relaxed to 43 kA; Lore: by 32 kA the island chain has its proper position and the "
                                "stripe lies 3–7 cm from the gap. Computed: the model with every coil off at the "
                                f"midpoint band, the end tile of any divertor against its {p['ratingEdge']:g} MW/m² design "
                                "rating (the end of the top part of the element, Boscary et al. §3; D-057) at every kA of "
                                "22–32 kA, and every zone of every divertor at I_tor = I_∞ (steady). The highest end-tile "
                                f"load in 22–32 kA is {edge_max:.3f} of the rating (plate peak ≈ {float(max(q)):.2f} "
                                f"MW/m² at {p['Pheat']:g} MW).{over_text}{verdict}{qual} D-056 matched this fixture only against the "
                                "2 MW/m² of the gap tile's side face, which takes no strike-line load (D-057)"),
                "claimed": STATE_CLAIM, "computed": state, "comparison": "state", "printedDecimals": 0,
                "matches": state == STATE_CLAIM, "status": "computed", "sourceKey": "holbe-lore"})
    s5 = shift(5.0)
    out.append({"id": "lore-shift-5kA",
                "description": ("Lore et al. 2019: ~5 kA of toroidal current moved the heat-flux profile 1–2 cm away "
                                "from the pumping gap (12 s discharge, 43 kA configuration). Computed: the model's "
                                "strike-line shift for I_tor from I_∞ − 5 kA to I_∞, in cm. CONSISTENCY CHECK, not a "
                                "validation: k_I is the midpoint of the band built from this statement and the next"),
                "claimed": 1.0, "claimedMax": 2.0, "computed": s5, "comparison": "range", "printedDecimals": 0,
                "matches": hm.fixture_matches(s5, 1.0, 2.0, "range", 0), "status": "computed", "sourceKey": "lore"})
    s135 = shift(13.5)
    out.append({"id": "lore-shift-transform",
                "description": ("Lore et al. 2019: a 2 % reduction of the transform, equivalent to ~13–14 kA less "
                                "toroidal current, shifts the heat-flux peak ~2–3 cm towards the pumping gap. Computed: "
                                "the model's shift for 13.5 kA (the middle of 13–14), in cm. CONSISTENCY CHECK: k_I is "
                                "the midpoint of 0.14–0.40 cm/kA, above this statement's 0.14–0.23 cm/kA"),
                "claimed": 2.0, "claimedMax": 3.0, "computed": s135, "comparison": "range", "printedDecimals": 0,
                "matches": hm.fixture_matches(s135, 2.0, 3.0, "range", 0), "status": "computed", "sourceKey": "lore"})
    out.append({"id": "sleczka-peak-to-peak",
                "description": ("Śleczka et al. 2018: ±600 A moved the vertical-target strike line 14 cm peak to peak. "
                                "Computed: s(−0.6 kA) − s(+0.6 kA) from k_cc, in cm, compared at the printed 0 "
                                "decimals. CONSISTENCY CHECK, not a validation: k_cc was derived from the same paper's "
                                "7 cm at +600 A"),
                "claimed": 14.0, "computed": sweep, "comparison": "equal", "printedDecimals": 0,
                "matches": hm.fixture_matches(sweep, 14.0, None, "equal", 0), "status": "computed",
                "sourceKey": "sleczka"})
    return out


PRIOR_FIXTURES = (
    ("shareFixtures", "stillValid", "the error-field weights e_k do not depend on P_heat, the toroidal current or the "
     "target coordinate; recomputed at version 14, unchanged"),
    ("detachmentFixtures: rollover-frad, peak-heat-flux-reduction-085, ion-flux-ratio-085, ion-flux-drop-peak-to-09",
     "notApplicable", "still not computable at 7 MW (recomputed): every divertor is detached at the model's f = 0, so "
     "there is no attached reference; they do not bear on the toroidal-current event"),
    ("detachmentFixtures: anchor-attached", "stillValid", "recomputed at the anchor's own P_div = 4.5 MW, independent "
     "of the scenario's P_heat; still a stated mismatch (detached where W7-X was attached)"),
    ("golden checkpoints (coils-off, coils-D1-D3, switch-at-1s, seeding-at-1s, uncorrected-at-1s)", "stillValid",
     "the θ-strip model and its tile conduction are unchanged; regenerated at P_heat 7 MW (every value changes); the "
     "AC sweep in coils-D1-D3 and switch-at-1s is illustrative (sweepAmplitude is not the measurement) and is not the "
     "protection"),
)


def prior_fixtures() -> list[dict]:
    return [{"id": i, "status": s, "reason": r} for i, s, r in PRIOR_FIXTURES]


def limitations(p: Mapping[str, float], mid: dict) -> list[dict]:
    """The view's list (D-056 §"Stated in the view", D-057, plus what the build found)."""
    off = mid["coilsOff"]
    lp = mid["loop"]
    q = mid["platePeaks"]
    off_max = max(max(d.values()) for d in off["maxLoadRatio"])
    energised = [f"D{k + 1}" for k, d in enumerate(lp["perDivertor"]) if d["iccMin"] < 0]
    over_off = off["anyOverRating"]
    edge_peak = max(d["edge"] for d in off["maxLoadRatio"]) * p["ratingEdge"]  # MW/m^2, coils off, any divertor
    qual_over = edge_peak > p["qualificationEdge"]
    return [
        {"id": "predicted", "text": "A predicted W7-X scenario (Geiger et al. 2010: 43 kA on a 40 s L/R time at 7 MW), "
         "never measured as an event. The toroidal current is prescribed, not computed, and does not respond to the "
         "coils or to seeding."},
        {"id": "rating-corrected", "text": "D-056 compared the end tile with 2 MW/m²; that is the rating of the side "
         "(\"gap tile\") facing the pumping gap, which \"will be loaded with mainly radiation and neutral particles "
         "fluxes\" and takes no strike-line load here. The top surface of the end tile, which the strike line reaches, is "
         "\"designed to withstand a heat flux of 5 MW/m²\" (Boscary et al., \"Power load limits of the W7-X target "
         "elements\", §3; D-057). The earlier end-tile warning (1.17–1.19× of 2 MW/m²) was therefore false and is "
         "removed. The same paper measured the side of the end top tile at about 2000 °C for 7.5 MW/m² in GLADIS (inlet "
         "at room temperature), where the interlayer partly melted and ~3 mm de-bonded: a damage point, recorded, not "
         "modelled."},
        {"id": "naujoks-2026", "text": "W7-X's measured OP2 overloads at 4–5 MW (middle divertor, the first finger of "
         "TM7h, baffles) were not fixed by the control coils, the trim coils or ECCD; only heavy impurity seeding "
         "reduced them (Naujoks et al., Contrib. Plasma Phys. 2026, doi:10.1002/ctpp.70122). The coil loop shown here "
         "acts on the predicted toroidal-current shift of the strike line only."},
        {"id": "baffles", "text": "Moving the strike line with negative I_cc raised the simulated baffle load from 0.6 to "
         "1.5 MW/m² for I_cc +1 → −1 kA, both above the 0.5 MW/m² baffle rating (high-mirror configuration; Gao et al., "
         "Nucl. Fusion 63 (2023) 026031, doi:10.1088/1741-4326/acaf0e). The model has no baffles, so it cannot show "
         "this side effect."},
        {"id": "geometry", "text": "The footprint is one Gaussian of integral width 10 cm (σ ≈ 4 cm) against a geometry "
         "of a few cm (a 2.6 cm end tile, itself an estimate from Table 1 of Boscary et al.); the real profile has "
         "structure (islands, leading edges, the x-point region) that this does not resolve. The same width is used "
         "for every divertor and every I_cc (Gao et al. 2023: the integral load stays about the same as the strike "
         "line moves)."},
        {"id": "linear-shift", "text": "The strike-line position is linear in the toroidal current (k_I) and in the "
         "control-coil current (k_cc): an estimate. k_cc was measured at ±600 A with 5 Hz AC on one module and is "
         "extrapolated to DC and to the 2.5 kA cap; the error field made the movement up to two times larger on some "
         "divertors (Śleczka et al. 2018). The ramp rate of the DC coil current is an estimate."},
        {"id": "heat-flux-not-temperature", "text": "Pass/fail is the zone heat flux against its rating "
         f"({p['ratingEdge']:g}, {p['ratingTopEnd']:g} and {p['ratingMain']:g} MW/m², Boscary et al.), not a "
         "temperature: no end-tile temperature limit is published. The "
         f"{p['qualificationEdge']:g} MW/m² qualification of the element ends "
         f"(Hölbe et al.) is shown beside the {p['ratingEdge']:g} MW/m² design value and is "
         + ("BELOW" if p["qualificationEdge"] < p["ratingEdge"] else "not below")
         + " it (stated, not resolved); "
         + (f"coils off the end tile exceeds it (peak {edge_peak:.2f} MW/m²)." if qual_over else
            f"against it, too, the end tile is never over (peak {edge_peak:.2f} MW/m²).")
         + " The tile temperature (θ-strip model) is computed for the main area only."},
        {"id": "plate-load", "text": f"The footprint's peak is the version-12 plate load, {max(q):.2f} MW/m² at the "
         f"hottest divertor (every divertor detached in the reduced closure; D2 and D3 peak at {q[1]:.2f} and "
         f"{q[2]:.2f} MW/m²). Coils off, the highest zone load is {off_max:.3f} of its rating, so "
         + ("some zone is over its rating. " if over_off else f"no zone is over its rating at W7-X's {p['Pheat']:g} "
            "MW: the model shows no overload (D-057). ")
         + "D-056's probe used the conducted 3.5 MW/m² at 7.5 MW, and D-056 itself the 2 MW/m² side-face rating; "
         "neither carries over."},
        {"id": "eccd", "text": "ECCD is not offered: at n_e0 = 1.5·10²⁰ m⁻³ the O2 heating scheme is required and "
         "\"current drive capabilities are insufficient\" (Geiger et al. 2010)."},
        {"id": "scraper", "text": "The scraper element was W7-X's designed answer to the predicted overload (Lore et al. "
         "2019; Hölbe et al. 2016): a passive component that intercepts the flux headed for the target edges. The coil "
         "loop shown here is the model's alternative, not W7-X's chosen protection; "
         + ("at the model's plate load it is not needed (it never energises a coil)." if not energised else
            f"at the model's plate load it energises {', '.join(energised)}.")},
        {"id": "preramp", "text": "The configuration is limited below ~22 kA and is not modelled there. The loop forecasts "
         "the window from the start of the pulse and may set I_cc before t_0; switched on only at t_0 with I_cc = 0, "
         + (f"the end tile is over its rating for {mid['entryWithoutPreramp']['timeOverRating']:.1f} s"
            if mid["entryWithoutPreramp"]["timeOverRating"] > 0 else "no zone is ever over its rating")
         + f" (peak {mid['entryWithoutPreramp']['maxLoadRatio']:.3f} of the rating; reported, not required)."},
        {"id": "gap", "text": "Load at s < 0 enters the pumping gap (stainless-steel gap panels rated 0.2 MW/m² and "
         "200 °C, Puig Sitjes et al., JINST 2019, arXiv:1910.04270; Lore et al. 2019 report melted components in the "
         "gap); it is reported as a fraction of the divertor's power, not modelled as a load, and the loop has no gap "
         f"constraint. At t_0 coils off every divertor sends {off['gapFraction']['atStart']:.2f} of its power into the "
         "gap; with the loop D1…D4 send "
         + ", ".join(f"{v:.2f}" for v in mid["_runs"][1]["gap"][:, 0])
         + (" (the loop never energises a coil, because every zone stays within the margin of its rating)."
            if not energised else f" (energised: {', '.join(energised)}).")},
        {"id": "horizontal-sign", "text": "The sources mix the two targets. The predicted overload, the 3–7 cm stripe "
         "and the shift per kA (Lore et al. 2019) are on the HORIZONTAL target; k_cc and its sign (more current, strike "
         "line towards the gap) are from the VERTICAL target (Śleczka et al. 2018, Gao et al. 2023). Śleczka's measured "
         "±600 A sweep moved the horizontal strike line in the OPPOSITE direction to the vertical one (his ±2000 A "
         "simulation of the symmetric case moves both towards the gap). On the horizontal target, the sources "
         "therefore do not settle whether negative I_cc moves the strike line away from the gap; the model assumes it "
         "does (D-056)."},
        {"id": "sweep", "text": "The AC θ-strip sweep of version 12 is illustrative only: its amplitude (±1.5 cm) is not "
         "the measurement (Śleczka et al. 2018: 14 cm peak to peak on the vertical target, up to 20 cm on the "
         "horizontal) and it is not the protection."},
    ]


def event_report(m: hm.Model) -> dict:
    """The version-14 event report (midpoint band and the 8 corners; computed and reported, D-057: no overload is
    required, the build stops only if the event cannot be computed)."""
    p = m.inp.params
    q_of_f = plate_peaks(m)
    q0 = q_of_f(p["fRad"])
    off = (0,) * N_DIV
    sol = m.solve(0, off, p["fRad"])
    mid = case(p, midpoint_band(p), q_of_f)
    mid["platePeaks"] = [float(v) for v in q0]
    corners = [corner_summary(case(p, b, q_of_f), p, q_of_f) for b in corner_bands(p)]
    rep = {
        "scenario": {"t0": window_start(p), "tEnd": event_end(p), "itorStart": float(current(p, window_start(p))),
                     "itorEnd": float(current(p, event_end(p))), "step": p["eventStep"]},
        "footprint": {"sigma": sigma_s(p), "lambdaInt": p["footprintWidth"],
                      "wettedLengthRef": p["wettedArea"] / p["footprintWidth"],
                      "wettedLength": [wetted_length(p, float(sol["b"][k]), float(sol["w"][k])) for k in range(N_DIV)],
                      "platePeak": mid["platePeaks"],
                      "platePower": [float(v) for v in m.power_shares(off, p["fRad"]) * sol["plateFraction"]]},
        "targetGrid": {"length": p["elementLength"], "nCells": int(p["targetCells"]),
                       "ds": p["elementLength"] / p["targetCells"]},
        "zones": [{"id": zid, "label": label, "from": a, "to": b, "rating": p[key]}
                  for (zid, label, key), (a, b) in zip(ZONES, zone_bounds(p), strict=True)],
        "midpoint": {"band": mid["band"], "coilsOff": mid["coilsOff"], "loop": mid["loop"],
                     "entryWithoutPreramp": mid["entryWithoutPreramp"], "pass": mid["pass"], "startS": mid["startS"],
                     "series": series(mid)},
        "corners": corners,
        "required": {"coilsOffOverRating": mid["coilsOff"]["anyOverRating"],
                     "loopWithinRating": mid["loop"]["withinRating"], "pass": mid["pass"]},
        "fixtures": event_fixtures(p, q0, _last_edge_over(mid["coilsOff"])),
        "priorFixtures": prior_fixtures(),
        "limitations": limitations(p, mid),
    }
    return rep


REQUIRED_KEYS = ("scenario", "footprint", "targetGrid", "zones", "midpoint", "corners", "required", "fixtures",
                 "priorFixtures", "limitations")


def _finite_numbers(x, path: str = "") -> list[str]:
    """Paths of every non-finite number inside x (bools, None and strings are skipped; numpy arrays and scalars are
    converted; any other type raises TypeError, so nothing passes unchecked)."""
    if isinstance(x, np.ndarray):
        x = x.tolist()
    elif isinstance(x, np.bool_):
        return []
    elif isinstance(x, np.generic):
        x = float(x)
    if isinstance(x, bool) or x is None or isinstance(x, str):
        return []
    if isinstance(x, (int, float)):
        return [] if math.isfinite(x) else [path]
    if isinstance(x, dict):
        return [b for k, v in x.items() if not str(k).startswith("_") for b in _finite_numbers(v, f"{path}.{k}")]
    if isinstance(x, (list, tuple)):
        return [b for i, v in enumerate(x) for b in _finite_numbers(v, f"{path}[{i}]")]
    raise TypeError(f"version-14 event: unexpected value of type {type(x).__name__} at {path or '<root>'}")


def check_required(rep: dict) -> None:
    """D-057 (retires D-056's required overload): the build stops only if the event could not be computed, i.e. a
    field is missing or a number is not finite. Whether a zone is over its rating, coils off or with the loop, is
    reported and never required (requiring it would mean choosing the rating to produce it)."""
    missing = [k for k in REQUIRED_KEYS if k not in rep]
    missing += [f"required.{k}" for k in ("coilsOffOverRating", "loopWithinRating", "pass")
                if k not in rep.get("required", {})]
    try:
        bad = [] if missing else _finite_numbers({k: rep[k] for k in ("scenario", "footprint", "targetGrid", "zones",
                                                                      "midpoint", "corners")})
    except TypeError as e:
        raise ValueError(f"version-14 event could not be computed (D-057; the build stops, nothing is tuned): {e}") from e
    if missing or bad or not rep["required"]["pass"]:
        raise ValueError("version-14 event could not be computed (D-057; the build stops, nothing is tuned): "
                         f"missing {missing or 'none'}, non-finite {bad[:5] or 'none'}"
                         f"{'' if missing else ', computed ' + str(rep['required']['pass'])}")
