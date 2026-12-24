"""Task 10 heat & field, backend outcomes H1-H6 (tasks/10-heat-field/TASK.md, MODEL.md, D-027)."""
import copy
import json
import math
import re
from functools import lru_cache

import jsonschema
import netCDF4
import numpy as np
import pytest
from referencing import Registry, Resource

from labyrinth_main import build_artifacts
from labyrinth_main.common import io, paths
from labyrinth_main.features.heatfield import artifact, event, grids, model

N_THETA, N_PHI = 48, 72
TAU = 2 * math.pi


@lru_cache(maxsize=1)
def built() -> dict:
    """The artifact as written to disk (after 7-significant-figure rounding)."""
    return json.loads(io.dumps(artifact.build()))


@lru_cache(maxsize=1)
def written_inputs() -> model.Inputs:
    return model.inputs_from_artifact(built())


def _validator() -> jsonschema.Draft202012Validator:
    resources = []
    for p in paths.CONTRACTS.glob("*.schema.json"):
        schema = json.loads(p.read_text(encoding="utf-8"))
        res = Resource.from_contents(schema)
        resources += [(p.name, res), (schema["$id"], res)]
    schema = json.loads((paths.CONTRACTS / artifact.SCHEMA).read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator.check_schema(schema)
    return jsonschema.Draft202012Validator(schema, registry=Registry().with_resources(resources))


class _Raw:
    """Independent evaluation from the raw wout arrays: linear interpolation in s on the full grid (R, Z) and on the
    half grid (lambda, |B|, iota) with linear extrapolation beyond the first / last half-grid point (stella's choice).
    Shares no code with vmec.radial_weights / Surface / fieldline."""

    def __init__(self):
        with netCDF4.Dataset(paths.WOUT_W7X_KJM) as d:
            self.g = {k: np.array(d.variables[k][...], dtype=float) for k in
                      ("xm", "xn", "xm_nyq", "xn_nyq", "rmnc", "zmns", "lmns", "bmnc", "iotas")}
        ns = self.g["rmnc"].shape[0]
        self.s_full = np.arange(ns) / (ns - 1)
        self.s_half = (np.arange(1, ns) - 0.5) / (ns - 1)  # half-grid points of indices 1..ns-1

    @staticmethod
    def _lin(xs: np.ndarray, ys: np.ndarray, s: float) -> np.ndarray:
        k = int(np.clip(np.searchsorted(xs, s) - 1, 0, len(xs) - 2))
        t = (s - xs[k]) / (xs[k + 1] - xs[k])
        return ys[k] * (1 - t) + ys[k + 1] * t

    def at(self, s: float) -> dict:
        g = self.g
        return {"rmnc": self._lin(self.s_full, g["rmnc"], s), "zmns": self._lin(self.s_full, g["zmns"], s),
                "lmns": self._lin(self.s_half, g["lmns"][1:], s), "bmnc": self._lin(self.s_half, g["bmnc"][1:], s),
                "iota": float(self._lin(self.s_half, g["iotas"][1:], s))}

    def rzb(self, c: dict, theta, phi):
        g = self.g
        a = np.multiply.outer(theta, g["xm"]) - np.multiply.outer(phi, g["xn"])
        an = np.multiply.outer(theta, g["xm_nyq"]) - np.multiply.outer(phi, g["xn_nyq"])
        return np.cos(a) @ c["rmnc"], np.sin(a) @ c["zmns"], np.cos(an) @ c["bmnc"]

    def theta_from_theta_star(self, c: dict, theta_star: np.ndarray, phi: np.ndarray) -> np.ndarray:
        """Plain bisection of theta + lambda(theta, phi) = theta* (vectorised)."""
        g = self.g

        def f(t):
            return t + np.sin(np.multiply.outer(t, g["xm"]) - np.multiply.outer(phi, g["xn"])) @ c["lmns"] - theta_star

        lo, hi = theta_star - 1.0, theta_star + 1.0
        assert np.all(np.sign(f(lo)) != np.sign(f(hi)))
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            left = np.sign(f(mid)) == np.sign(f(lo))
            lo, hi = np.where(left, mid, lo), np.where(left, hi, mid)
        return 0.5 * (lo + hi)


@lru_cache(maxsize=1)
def raw() -> _Raw:
    return _Raw()


def _grid_angles() -> tuple[np.ndarray, np.ndarray]:
    theta = TAU * np.arange(N_THETA) / N_THETA
    phi = TAU * np.arange(N_PHI) / N_PHI
    P, T = np.meshgrid(phi, theta, indexing="ij")
    return T.ravel(), P.ravel()


# ---- H1: surfaces ---------------------------------------------------------------------------------------------------
def test_H1_nine_surfaces_on_the_48_by_72_grid():
    a = built()
    assert a["grid"] == {"nTheta": 48, "nPhi": 72, "layout": "phi-major: c = j*nTheta + i", "angles": grids.ANGLES}
    srf = a["surfaces"]
    assert [s["rho"] for s in srf] == [m / 8 for m in range(9)]
    assert [s["s"] for s in srf] == pytest.approx([(m / 8) ** 2 for m in range(9)], abs=1e-12)
    for s in srf:
        for key in ("R", "Z", "B"):
            assert len(s[key]) == N_THETA * N_PHI, (s["rho"], key)
        assert min(s["B"]) > 0
        assert all(np.isfinite(s[k]).all() for k in ("R", "Z", "B"))
    # nested surfaces: on every plane the outboard-midplane R grows with rho
    r_out = np.array([np.array(s["R"]).reshape(N_PHI, N_THETA)[:, 0] for s in srf])
    assert np.all(np.diff(r_out, axis=0) > 0)
    # no float noise near zero anywhere in the emitted geometry (snapped to 0.0, byte-identical rebuilds)
    flat = np.concatenate([np.ravel(s[k]) for s in srf for k in ("R", "Z", "B")]
                          + [np.ravel(f[k]) for f in a["fieldLines"] for k in ("phi", "x", "y", "z", "B")])
    assert not np.any((flat != 0.0) & (np.abs(flat) < 1e-12))


def test_H1_the_axis_does_not_depend_on_theta():
    axis = built()["surfaces"][0]
    assert axis["rho"] == 0 and axis["s"] == 0
    R = np.array(axis["R"]).reshape(N_PHI, N_THETA)
    Z = np.array(axis["Z"]).reshape(N_PHI, N_THETA)
    assert np.all(R == R[:, :1]) and np.all(Z == Z[:, :1])  # exactly, not approximately
    # ... and it is the VMEC axis: the m = 0 modes of the first full-grid surface
    g = raw().g
    _, phi = _grid_angles()
    m0 = g["xm"] == 0
    R_axis = np.cos(-np.multiply.outer(phi, g["xn"][m0])) @ g["rmnc"][0][m0]
    Z_axis = np.sin(-np.multiply.outer(phi, g["xn"][m0])) @ g["zmns"][0][m0]
    np.testing.assert_allclose(R.ravel(), R_axis, atol=2e-6, rtol=0)
    np.testing.assert_allclose(Z.ravel(), Z_axis, atol=2e-6, rtol=0)
    # the axis goes round the torus: Z changes sign between planes, R spans the bean-to-triangle range
    assert R.min() > 5.0 and R.max() < 6.5 and Z.min() < -0.01 < 0.01 < Z.max()


def test_H1_axis_B_varies_with_theta_by_the_amount_the_provenance_states():
    """MODEL.md keeps stella's half-grid extrapolation at rho 0, so |B| on the axis is not single-valued: the m > 0 bmnc
    modes extrapolated linearly in s do not vanish at s = 0. The artifact must say so and by how much (RV-HF-B2)."""
    a = built()
    B = np.array(a["surfaces"][0]["B"]).reshape(N_PHI, N_THETA)
    spread = float((B.max(axis=1) - B.min(axis=1)).max())
    mean = float(B.mean())
    assert grids.axis_b_theta_spread(a["surfaces"][0]["B"]) == (spread, mean)
    assert 0.01 < spread < 0.05 and 2.6 < mean < 2.8  # measured 0.029 T at a mean of 2.69 T (about 1 %)
    details = a["geometryProvenance"]["verification"]["details"]
    assert f"varies with theta by up to {spread:.3f} T ({100 * spread / mean:.1f} % of its mean {mean:.2f} T)" in details
    assert "On the magnetic axis (rho 0) R and Z do not depend on theta, but |B| does" in details
    # its theta mean on each plane is the m = 0 part of the extrapolated |B| (exact on 48 points: every m_nyq < 48)
    g = raw().g
    assert g["xm_nyq"].max() < N_THETA
    c = raw().at(0.0)
    m0 = g["xm_nyq"] == 0
    phi = TAU * np.arange(N_PHI) / N_PHI
    b_m0 = np.cos(-np.multiply.outer(phi, g["xn_nyq"][m0])) @ c["bmnc"][m0]
    np.testing.assert_allclose(B.mean(axis=1), b_m0, rtol=1e-6, atol=0)
    # ... and every axis value is the full extrapolated |B| of the independent reader (the variation is its m > 0 part)
    theta = TAU * np.arange(N_THETA) / N_THETA
    _, _, B_full = raw().rzb(c, np.tile(theta, N_PHI), np.repeat(phi, N_THETA))
    np.testing.assert_allclose(B.ravel(), B_full, rtol=1e-6, atol=0)


def test_H1_surfaces_agree_with_an_independent_reader():
    a = built()
    theta, phi = _grid_angles()
    rng = np.random.default_rng(10)
    cells = np.unique(np.concatenate([rng.integers(0, N_THETA * N_PHI, 400), [0, 12, 36 * 48 + 12, N_THETA * N_PHI - 1]]))
    for srf in a["surfaces"]:
        c = raw().at(srf["s"])
        assert srf["iota"] == pytest.approx(c["iota"], rel=1e-6), srf["rho"]
        R, Z, B = raw().rzb(c, theta[cells], phi[cells])
        np.testing.assert_allclose(np.array(srf["R"])[cells], R, atol=2e-6, rtol=0, err_msg=f"R rho {srf['rho']}")
        np.testing.assert_allclose(np.array(srf["Z"])[cells], Z, atol=2e-6, rtol=0, err_msg=f"Z rho {srf['rho']}")
        np.testing.assert_allclose(np.array(srf["B"])[cells], B, rtol=1e-6, atol=0, err_msg=f"B rho {srf['rho']}")
    # |B| is absolute tesla (not normalised by B_ref ~2.6 T): W7-X's LCFS spans roughly 2.3-3.5 T
    lcfs_b = np.array(a["surfaces"][-1]["B"])
    assert 2.2 < lcfs_b.min() < 2.5 and 3.3 < lcfs_b.max() < 3.6
    # stella's half-grid extrapolation at both ends: iota(rho 1) is beyond the last half-grid value
    assert a["surfaces"][-1]["iota"] == pytest.approx(1.5 * raw().g["iotas"][-1] - 0.5 * raw().g["iotas"][-2], rel=1e-6)
    assert a["surfaces"][0]["iota"] == pytest.approx(1.5 * raw().g["iotas"][1] - 0.5 * raw().g["iotas"][2], rel=1e-6)


def test_H1_lcfs_agrees_with_geometry_plasma_boundary():
    """geometry.json's plasma boundary (s = 1) at zeta 0 (bean) and 36 deg (triangular), 129 points theta_k = 2 pi k/128.
    Our theta_i = 2 pi i/48 coincides with it at i = 3n, k = 8n. 36 deg is not one of our planes, but phi = 180 deg is,
    and with nfp = 5 (period 72 deg) 180 deg = 36 deg + 2*72 deg is the same cross-section."""
    a = built()
    geo = json.loads((paths.ARTIFACTS / "geometry.json").read_text(encoding="utf-8"))
    assert geo["equilibrium"]["source"]["sha256"] == a["equilibrium"]["source"]["sha256"]
    assert a["equilibrium"]["nfp"] == geo["equilibrium"]["nfp"] == 5
    R = np.array(a["surfaces"][-1]["R"]).reshape(N_PHI, N_THETA)
    Z = np.array(a["surfaces"][-1]["Z"]).reshape(N_PHI, N_THETA)
    n = np.arange(16)
    for tube, j in (("bean", 0), ("triangular", 36)):
        b = geo["surface"]["boundary"][tube]
        bR, bZ = np.array(b["R"])[8 * n], np.array(b["Z"])[8 * n]
        np.testing.assert_allclose(R[j, 3 * n], bR, atol=1.1e-6, rtol=0, err_msg=tube)
        np.testing.assert_allclose(Z[j, 3 * n], bZ, atol=1.1e-6, rtol=0, err_msg=tube)
        assert np.mean(R[j, 3 * n] == bR) > 0.8  # mostly the same 7-significant-figure number
    # the two cross-sections really differ (bean vs triangle), so the comparison is not trivially satisfied
    assert np.abs(R[0] - R[36]).max() > 0.1


# ---- H2: field lines ------------------------------------------------------------------------------------------------
def test_H2_eight_lcfs_field_lines_one_toroidal_turn():
    lines = built()["fieldLines"]
    assert len(lines) == 8
    assert [fl["alpha"] for fl in lines] == pytest.approx([TAU * m / 8 for m in range(8)], abs=1e-6)
    for fl in lines:
        n = len(fl["phi"])
        assert n == grids.FIELD_LINE_SAMPLES == 181
        assert all(len(fl[k]) == n for k in ("x", "y", "z", "B"))
        phi = np.array(fl["phi"])
        assert phi[0] == 0.0 and phi[-1] == pytest.approx(TAU, abs=1e-6) and np.all(np.diff(phi) > 0)
        x, y = np.array(fl["x"]), np.array(fl["y"])
        # x = R cos phi, y = R sin phi
        np.testing.assert_allclose(np.unwrap(np.arctan2(y, x)), phi, atol=2e-6, rtol=0)


def test_H2_every_field_line_point_lies_on_the_lcfs_with_the_readers_B():
    a = built()
    c = raw().at(1.0)
    lines = a["fieldLines"]
    alpha = np.concatenate([np.full(len(fl["phi"]), fl["alpha"]) for fl in lines])
    phi = np.concatenate([fl["phi"] for fl in lines])
    # stella: theta* = alpha + iota*zeta; VMEC theta solved independently by bisection
    theta = raw().theta_from_theta_star(c, alpha + c["iota"] * phi, phi)
    R, Z, B = raw().rzb(c, theta, phi)
    x = np.concatenate([fl["x"] for fl in lines])
    y = np.concatenate([fl["y"] for fl in lines])
    z = np.concatenate([fl["z"] for fl in lines])
    b = np.concatenate([fl["B"] for fl in lines])
    np.testing.assert_allclose(x, R * np.cos(phi), atol=5e-6, rtol=0)
    np.testing.assert_allclose(y, R * np.sin(phi), atol=5e-6, rtol=0)
    np.testing.assert_allclose(z, Z, atol=5e-6, rtol=0)
    np.testing.assert_allclose(b, B, rtol=2e-6, atol=0)
    # on the LCFS: R, Z of every point are those of the s = 1 surface at its (theta, phi), and not of the rho 7/8 one
    c_in = raw().at((7 / 8) ** 2)
    R_in, _, _ = raw().rzb(c_in, theta, phi)
    assert np.abs(np.hypot(x, y) - R_in).max() > 1e-2
    # the lines differ: eight distinct labels give eight distinct curves
    assert len({round(fl["z"][45], 4) for fl in lines}) == 8


# ---- H3: diverters --------------------------------------------------------------------------------------------------
def test_H3_four_schematic_diverters_at_quarter_turns():
    d = built()["diverters"]
    assert [it["id"] for it in d["items"]] == ["D1", "D2", "D3", "D4"]
    assert [it["phi"] for it in d["items"]] == pytest.approx([0, math.pi / 2, math.pi, 3 * math.pi / 2], abs=5e-7)
    assert [it["label"] for it in d["items"]] == ["D1 · 0 rad", "D2 · π/2 rad", "D3 · π rad", "D4 · 3π/2 rad"]
    assert d["thetaCentre"] == pytest.approx(math.pi / 2, abs=5e-7) and d["halfWidthTheta"] == 0.35
    for k, it in enumerate(d["items"]):  # on the grid planes j_k = k*nPhi/4
        assert it["phi"] * N_PHI / TAU == pytest.approx(k * N_PHI / 4, abs=1e-5)
    assert d["note"] == ("Schematic positions as specified by the owner (2026-11-21). W7-X has ten island-divertor units, "
                         "upper and lower in each of its five field periods; these four do not represent them.")


# ---- H4: the reference model ----------------------------------------------------------------------------------------
MODEL_MD_TABLE = {  # tasks/10-heat-field/MODEL.md "Parameters", version 14 (D-056: Pheat 7 MW, re-derived T_λ, Tcore0)
    "Tcore0": (3.44288, "keV"), "majorRadius": (5.5, "m"), "minorRadius": (0.53, "m"), "coreDensity": (6.0e19, "m⁻³"),
    "densityUnit": (1.0e19, "m⁻³"), "iss04C": (0.134, "s"), "iss04A": (2.28, "–"), "iss04R": (0.64, "–"),
    "iss04P": (-0.61, "–"), "iss04N": (0.54, "–"), "iss04B": (0.84, "–"), "iss04Iota": (0.41, "–"), "rhoBlend": (0.7, "–"), "B0": (2.5, "T"),
    "sigmaTheta": (0.12, "rad"), "widthExponent": (-1.25, "–"), "widthRefTu": (0.1347278, "keV"), "sweepAmplitude": (0.02830189, "rad"), "sweepFrequency":
    (5.0, "Hz"), "epsilon": (7.2e-4, "–"),
    "sigmaCoilPhi": (0.20, "rad"), "sigmaCoilTheta": (0.60, "rad"), "shareShift": (0.0, "–"), "Pheat": (7.0, "MW"), "fRad": (0.3, "–"),
    "fRadMax": (0.6, "–"), "tauRad": (0.0909, "s"), "wettedArea": (0.4865108, "m²"), "connectionLength": (200.0, "m"), "kappa0": (6.324555e13, "W m⁻¹ keV⁻⁷ᐟ²"),
    "conductionExponent": (3.5, "–"), "twoPointIterations": (20.0, "–"), "sheathGamma": (7.0, "–"),
    "ionisationCost": (0.03, "keV"), "recombinationEnergy": (0.0136, "keV"),  # version 11 (D-052)
    "nSep": (4.0e19, "m⁻³"), "ionMass": (1.0, "u"), "incidence": (0.03490659, "rad"), "keV": (1.602177e-16, "J"),
    "amu": (1.660539e-27, "kg"), "MW": (1.0e6, "W"), "tileThickness": (0.006, "m"), "tileCells": (6.0, "–"),
    "tileDensity": (1900.0, "kg m⁻³"), "kRef": (300.0, "W m⁻¹ K⁻¹"), "kScale": (700.0, "°C"),
    "cpRef": (710.0, "J kg⁻¹ K⁻¹"), "cpHigh": (2000.0, "J kg⁻¹ K⁻¹"), "cpScale": (670.0, "°C"), "Tref": (20.0, "°C"),
    "sinkResistance": (4.5e-5, "m² K W⁻¹"), "Tcool": (30.0, "°C"), "tileLimit": (1200.0, "°C"), "dt": (0.001, "s"), "spinup": (3.0, "s"),
    # version 10 (D-051): the error field and its correction
    "errorFieldB1": (5e-5, "–"), "errorFieldB2": (5e-5, "–"), "shareKappa1": (0.72, "per 1e-4"),
    "shareKappa2": (0.70, "per 1e-4"), "errorFieldPhase1": (2.042035, "rad"), "errorFieldPhase2": (1.466077, "rad"),
    "unitPhaseOffset": (0.2617994, "rad"), "trimCurrent": (109.0, "A"), "controlCurrent": (480.0, "A"),
    "tTargetMin": (0.008, "keV"),
    # version 14 (D-056): the toroidal-current event on the target coordinate s
    "currentInf": (43.0, "kA"), "currentTau": (40.0, "s"), "currentWindowStart": (22.0, "kA"),
    "strikeAt43": (0.05, "m"), "strikeAt43Low": (0.03, "m"), "strikeAt43High": (0.07, "m"),
    "strikeShift": (0.0027, "m/kA"), "strikeShiftLow": (0.0014, "m/kA"), "strikeShiftHigh": (0.004, "m/kA"),
    "coilShift": (0.117, "m/kA"), "coilShiftHigh": (0.17, "m/kA"), "footprintWidth": (0.1, "m"),
    "elementLength": (0.594, "m"), "edgeTileLength": (0.02582609, "m"), "targetCells": (299.0, "–"),
    "ratingEdge": (5.0, "MW/m²"), "qualificationEdge": (3.0, "MW/m²"), "ratingTopEnd": (5.0, "MW/m²"),
    "ratingMain": (10.0, "MW/m²"), "coilCurrentMax": (2.5, "kA"), "coilRampRate": (1.0, "kA/s"),
    "loopMargin": (0.9, "–"), "loopHorizon": (10.0, "s"), "eventStep": (0.1, "s"), "eventEndTau": (5.0, "–"),
}


def test_H4_parameters_are_the_model_md_table():
    params = built()["model"]["parameters"]
    assert set(params) == set(MODEL_MD_TABLE)
    for name, (value, unit) in MODEL_MD_TABLE.items():
        rec = params[name]
        assert set(rec) == {"value", "unit", "symbol", "description"} and rec["symbol"] and rec["description"], name
        assert rec["unit"] == unit, name
        assert rec["value"] == value, name
    # version 12 (D-053): nothing is tuned; the wetted area is W7-X's measured one (its description carries the source)
    assert not any(hasattr(model, n) for n in ("TUNED", "TUNING_RANGES", "MODEL_MD_START"))
    assert "Jakubowski et al., Nucl. Fusion 61 (2021) 106003" in params["wettedArea"]["description"]
    assert "Hildebrandt et al., EPS 2005" in params["kRef"]["description"]
    assert "Puig Sitjes et al. 2021" in params["tileLimit"]["description"]
    assert "Füllenbach et al., SOFE 2017" in params["epsilon"]["description"]
    # kappa0 is Spitzer's 2000 W m^-1 eV^-7/2 in keV units, nu is 7/2
    assert params["kappa0"]["value"] == pytest.approx(2000 * 1000**3.5, rel=1e-6)
    assert params["conductionExponent"]["value"] == 3.5


def test_H4_the_model_consumes_the_inputs_as_written():
    a = built()
    inp = written_inputs()
    np.testing.assert_array_equal(inp.b_lcfs.ravel(), a["surfaces"][-1]["B"])
    assert inp.theta_d == a["diverters"]["thetaCentre"]
    assert inp.phi_k == tuple(it["phi"] for it in a["diverters"]["items"])
    assert inp.params == {k: v["value"] for k, v in a["model"]["parameters"].items()}
    # the written values are 7-significant-figure numbers, not the raw doubles (e.g. pi/2 is 1.570796)
    assert inp.theta_d == 1.570796 != math.pi / 2


def _literal_step(inp: model.Inputs, slab: np.ndarray, n: int, coils, f_n: float,
                  seeding) -> tuple[np.ndarray, np.ndarray, np.ndarray, float]:
    """MODEL.md steps 1-13, transcribed literally with explicit loops (independent of model.Model): the new tile cells
    and surface temperatures from the loads at t_n with f_n, the radiated fraction f_(n+1), and the LCFS temperature at
    t_(n+1) with f_(n+1)."""
    p = inp.params
    n_t, n_p = inp.n_theta, inp.n_phi
    dth, dph = TAU / n_t, TAU / n_p
    th = [TAU * i / n_t for i in range(n_t)]
    ph = [TAU * j / n_p for j in range(n_p)]

    def wrap(x):
        return x - TAU * math.floor(x / TAU + 0.5)

    def g(x, s):
        return math.exp(-x * x / (2 * s * s))

    sector = [[0.0] * n_p for _ in range(4)]
    for j in range(n_p):
        G = [g(wrap(ph[j] - inp.phi_k[k]), math.pi / 4) for k in range(4)]  # 6
        for k in range(4):
            sector[k][j] = G[k] / sum(G)
    u = [sum(sector[k]) * n_t / (n_t * n_p) for k in range(4)]
    f = [1 - p["shareShift"] * coils[k] for k in range(4)]

    def shares_at(f_rad):  # 6, with the state's radiated fraction
        return [p["Pheat"] * (1 - f_rad) * u[k] * f[k] * sum(u) / sum(u[q] * f[q] for q in range(4)) for k in range(4)]

    def solve(m, f_rad):
        shares = shares_at(f_rad)
        t = m * p["dt"]
        a = [ck * math.cos(TAU * p["sweepFrequency"] * t) for ck in coils]  # 1
        ts = [inp.theta_d + p["sweepAmplitude"] * a[k] for k in range(4)]  # 4
        out = []
        for k in range(4):
            j = round(inp.phi_k[k] / dph) % n_p  # 7

            def B(i, j=j):
                ii = i % n_t
                h = [g(wrap(ph[j] - inp.phi_k[q]), p["sigmaCoilPhi"]) * g(wrap(th[ii] - inp.theta_d), p["sigmaCoilTheta"])
                     for q in range(4)]  # 2
                return inp.b_lcfs[j, ii] * (1 + p["epsilon"] * sum(a[q] * h[q] for q in range(4)))  # 3
            x = ts[k] / dth
            i0 = math.floor(x)
            w = x - i0
            b = ((1 - w) * B(i0) + w * B(i0 + 1)) / p["B0"]
            nu = p["conductionExponent"]

            def width(tu):  # 8b
                return (tu / p["widthRefTu"]) ** p["widthExponent"] if tu > 0 else 1.0

            # 8, 8b, 10 together: one loop of N_2pt passes, each updating T_t, T_u, then w and q_t
            load = shares[k] * b
            wk = 1.0
            q_t = load / p["wettedArea"]  # 8
            X = nu * q_t * p["MW"] / math.sin(p["incidence"]) * p["connectionLength"] / p["kappa0"]
            tu = X ** (1 / nu)
            tt = 0.0
            c0 = math.sqrt(2 * p["keV"] / (p["ionMass"] * p["amu"]))
            gam, e_ion, e_rec = p["sheathGamma"], p["ionisationCost"], p["recombinationEnergy"]
            for _ in range(int(p["twoPointIterations"])):
                q_par = q_t * p["MW"] / math.sin(p["incidence"])  # 10 (version 11: ionisation-cost target closure)
                R = 2 * q_par / (p["nSep"] * p["keV"] * tu * c0)
                D = R * R - 4 * gam * e_ion
                if D >= 0:
                    sq = (R + math.sqrt(D)) / (2 * gam)  # attached: the hot root
                    tt = sq * sq
                else:
                    tt = e_ion / gam  # detached: held at the fold T*
                tu = (tt ** nu + X) ** (1 / nu)
                wk = width(tu)  # 8b
                q_t = load / (p["wettedArea"] * wk)  # 8
                X = nu * q_t * p["MW"] / math.sin(p["incidence"]) * p["connectionLength"] / p["kappa0"]
            plate = (gam * tt + e_rec) / (gam * tt + e_ion) if (load > 0 and tt > 0) else 1.0
            out.append((ts[k], q_t * plate, tu, tt, b, wk))  # the strip and the tiles get the plate load
        return out

    now = solve(n, f_n)
    Q = np.array([[now[k][1] * g(wrap(th[i] - now[k][0]), p["sigmaTheta"] * now[k][5] / now[k][4]) for i in range(n_t)]
                  for k in range(4)])  # 9
    n_z = int(p["tileCells"])
    dz = p["tileThickness"] / n_z

    def k_of(T):
        return p["kRef"] / (1 + (T - p["Tref"]) / p["kScale"])

    def c_of(T):
        return p["cpHigh"] - (p["cpHigh"] - p["cpRef"]) * math.exp(-(T - p["Tref"]) / p["cpScale"])

    slab_new = np.empty_like(slab)
    tiles_new = np.empty((4, n_t))
    for k in range(4):  # 11
        for i in range(n_t):
            S = [float(v) for v in slab[k, i]]
            q = Q[k, i] * p["MW"]
            net = [0.0] * n_z
            net[0] = q
            for z in range(n_z - 1):
                kz, kn = k_of(S[z]), k_of(S[z + 1])
                F = 2 * kz * kn / (dz * (kz + kn)) * (S[z] - S[z + 1])
                net[z] -= F
                net[z + 1] += F
            net[-1] -= (S[-1] - p["Tcool"]) / (dz / (2 * k_of(S[-1])) + p["sinkResistance"])
            new = [S[z] + p["dt"] * net[z] / (p["tileDensity"] * c_of(S[z]) * dz) for z in range(n_z)]
            slab_new[k, i] = new
            tiles_new[k, i] = new[0] + q * dz / (2 * k_of(new[0]))
    r = p["fRad"] if seeding is None else seeding  # 13: the target, clamped to [fRad, fRadMax]
    if r < p["fRad"]:
        r = p["fRad"]
    if r > p["fRadMax"]:
        r = p["fRadMax"]
    f_next = f_n + (r - f_n) * (1 - math.exp(-p["dt"] / p["tauRad"]))
    nxt = solve(n + 1, f_next)
    T = np.empty((n_p, n_t))
    for j in range(n_p):
        t_up = sum(sector[k][j] * nxt[k][2] for k in range(4))
        for i in range(n_t):
            T[j, i] = t_up  # 12
    return T, slab_new, tiles_new, f_next


def test_H4_one_step_is_model_md_transcribed_literally():
    inp = written_inputs()
    m = model.Model(inp)
    rng = np.random.default_rng(4)
    p = inp.params
    # f_n differs from fRad and from the target, and the targets include one below fRad and one above fRadMax (clamped)
    for n, coils, f_n, seeding in ((137, (1, 0, 1, 1), 0.42, 0.55), (0, (0, 0, 0, 0), p["fRad"], None),
                                   (2501, (0, 1, 0, 1), 0.5, 0.95), (64, (1, 1, 1, 1), 0.33, 0.1)):
        slab = rng.uniform(p["Tcool"], 1500.0, (4, N_THETA, int(p["tileCells"])))
        got = m.step(model.State(n, np.zeros((N_PHI, N_THETA)), slab[..., 0], slab, f_n), coils, seeding)
        want_T, want_slab, want_tiles, want_f = _literal_step(inp, slab, n, coils, f_n, seeding)
        assert got.n == n + 1
        assert got.f == pytest.approx(want_f, rel=1e-14, abs=0)
        assert (got.f != f_n) == (seeding is not None)  # no seeding at f_n = fRad: f stays exactly
        np.testing.assert_allclose(got.T, want_T, rtol=1e-12, atol=0)
        np.testing.assert_allclose(got.slab, want_slab, rtol=1e-12, atol=0)
        np.testing.assert_allclose(got.tiles, want_tiles, rtol=1e-12, atol=0)
    # the loads of the step use f_n, not the parameter fRad and not f_(n+1): with f_n = fRad the tiles differ
    slab = rng.uniform(p["Tcool"], 1500.0, (4, N_THETA, int(p["tileCells"])))
    seeded = m.step(model.State(5, np.zeros((N_PHI, N_THETA)), slab[..., 0], slab, 0.5), (0, 0, 0, 0), 0.5)
    plain = m.step(model.State(5, np.zeros((N_PHI, N_THETA)), slab[..., 0], slab, p["fRad"]), (0, 0, 0, 0), 0.5)
    # (cooler at the strike line theta_12 = pi/2; the far tails of the strip may warm, since the cooler edge widens it)
    assert np.all(seeded.tiles[:, 12] < plain.tiles[:, 12])
    assert seeded.f == 0.5 and plain.f > p["fRad"]
    np.testing.assert_allclose(seeded.T, m.lcfs_temperature(6, (0, 0, 0, 0), 0.5), rtol=1e-15)
    np.testing.assert_allclose(plain.T, m.lcfs_temperature(6, (0, 0, 0, 0), plain.f), rtol=1e-15)


def test_H4_the_core_temperature_follows_from_iss04_energy_confinement():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    c = m.confinement()
    # rho 2/3 iota from the written surfaces (0.625 and 0.75): W7-X ~0.9
    assert 0.88 < inp.iota23 < 0.91
    # ISS04 at W7-X size and 7 MW (version 14; 7.5 MW until version 12: 0.149 s, 1.12 MJ, 1.27 keV): ~0.16 s, ~1.1 MJ
    # in ~30 m^3, <T> ~1.24 keV, T_0 ~3.4 keV (W7-X: 3-4 keV)
    assert c["tauE"] == pytest.approx(0.1555, rel=0.01) and c["volume"] == pytest.approx(30.5, rel=0.01)
    assert c["energy"] == pytest.approx(1.088e6, rel=0.01) and c["meanT"] == pytest.approx(1.237, rel=0.01)
    assert c["axisT"] == pytest.approx(p["Tcore0"], rel=1e-6)
    # stored energy is the profile integral: 3 n keV V (T_e + (T_0 - T_e)/3)
    assert 3 * p["coreDensity"] * p["keV"] * c["volume"] * (c["edgeT"] + (c["axisT"] - c["edgeT"]) / 3) == pytest.approx(c["energy"], rel=1e-12)
    # more heating, hotter core, but less than proportionally (tau_E falls as P^-0.61)
    hot = model.Model(inp.with_params(Pheat=2 * p["Pheat"])).confinement()
    assert c["meanT"] < hot["meanT"] < 2 * c["meanT"]
    assert hot["meanT"] / c["meanT"] == pytest.approx(2 ** (1 + p["iss04P"]), rel=1e-12)
    # a written Tcore0 that is not the scaling's is refused
    with pytest.raises(ValueError, match="ISS04"):
        model.Model(inp.with_params(Tcore0=3.0)).check_stability()


def test_H4_the_tile_conducts_and_conserves_energy():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    n_z = int(p["tileCells"])
    dz = p["tileThickness"] / n_z
    # energy: what enters the surface either stays in the tile (rho c dT dz) or goes to the water, every step
    st = m.initial_state()
    for _ in range(400):
        loads = m.heat_flux_loads(st, (0, 0, 0, 0))
        nxt = m.step(st, (0, 0, 0, 0))
        stored = (p["tileDensity"] * m.heat_capacity(st.slab) * dz * (nxt.slab - st.slab)).sum(axis=-1) / p["dt"]
        np.testing.assert_allclose(stored + m.sink_flux(st.slab), loads * p["MW"], rtol=1e-9, atol=1e-3)
        st = nxt
    # the material fits: k falls, c rises with temperature. Version 12 (D-053): k_ref is NB31's room-temperature 300
    # W/m/K (Hildebrandt et al., EPS 2005) with version 4's shape T_k kept (not re-fitted), so k(800 C) is ~142 W/m/K
    # (version 11: ~166 with k_ref 350); c ~1600 J/kg/K at 800 C
    assert p["kRef"] == 300.0 and m.conductivity(20.0) == 300.0
    assert m.conductivity(800.0) == pytest.approx(300 / (1 + 780 / 700), rel=1e-12) == pytest.approx(142, abs=0.5)
    assert "~142 W m⁻¹ K⁻¹ at 800 °C" in built()["model"]["parameters"]["kScale"]["description"]
    assert m.heat_capacity(800.0) == pytest.approx(1600, rel=0.05)
    # steady state under a uniform load: the closed form with k(T) (Kirchhoff transform) and the sink resistance
    q_mw = 10.0
    slab = np.full((1, 1, n_z), p["Tcool"])
    for _ in range(20000):
        slab, surf = m.conduct(slab, np.array([[q_mw]]))
    q = q_mw * p["MW"]
    t_back = p["Tcool"] + q * p["sinkResistance"]
    a = p["kRef"] * p["kScale"]
    want = p["Tref"] + p["kScale"] * ((1 + (t_back - p["Tref"]) / p["kScale"]) * math.exp(q * p["tileThickness"] / a) - 1)
    assert float(surf[0, 0]) == pytest.approx(want, rel=0.02)
    assert float(m.sink_flux(slab)[0, 0]) == pytest.approx(q, rel=1e-6)
    # the effective sink resistance is consistent with element tests (interlayer approaching ~1100 C above 22 MW/m^2)
    assert p["Tcool"] + 22e6 * p["sinkResistance"] == pytest.approx(1100, rel=0.1)


def test_H4_energy_is_conserved_power_in_equals_power_on_the_targets():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    shares = m.power_shares()
    assert shares.sum() == pytest.approx(p["Pheat"] * (1 - p["fRad"]), rel=1e-12)
    assert np.allclose(shares, shares[0], rtol=1e-6)  # four equal sectors (phi_k written to 7 significant figures)
    for coils in ((0, 0, 0, 0), (1, 1, 1, 1)):
        for n in (0, 77, 250):
            sol = m.solve(n, coils)
            b = m.compression(sol["B"], sol["a"])
            # what lands on the wetted area A_wet w_k (de-compressed to B_0) is exactly the divertor's power
            np.testing.assert_allclose(sol["q_t"] * p["wettedArea"] * sol["w"] / b, shares, rtol=1e-12)
            # the strip deposits exactly that power: it narrows as 1/B and widens with w_k as A_wet does, so each radian
            # of strip is still A_wet/(sqrt(2pi) s_theta) (version 8: w_k cancels)
            Q = m.strip_loads(sol["q_t"], sol["a"], sol["b"], sol["w"])
            area_per_rad = p["wettedArea"] / (math.sqrt(TAU) * p["sigmaTheta"])
            # (a grid sum of the Gaussian: ~1e-4 off its integral at the narrowest width, sigma_theta*w/1.23 < dtheta,
            # w ~ 0.95 for the hottest edge in version 8)
            np.testing.assert_allclose(Q.sum(axis=1) * m.dtheta * area_per_rad, shares, rtol=2e-4)
    # the coils move power between divertors (the field moves the islands) but never create or lose any
    total = p["Pheat"] * (1 - p["fRad"])
    for coils in ((1, 0, 1, 0), (1, 0, 0, 0), (0.5, 1, 0, 0.25), (1, 1, 1, 1)):
        moved = m.power_shares(coils)
        assert moved.sum() == pytest.approx(total, rel=1e-12)
        sol = m.solve(31, coils)
        np.testing.assert_allclose(sol["q_t"] * p["wettedArea"] * sol["w"] / sol["b"], moved, rtol=1e-12)
    one = m.power_shares((1, 0, 0, 0))
    eta = p["shareShift"]
    assert one[0] == pytest.approx(total / 4 * (1 - eta) * 4 / (4 - eta), rel=1e-6)  # D1 sheds, the others gain equally
    assert np.allclose(one[1:], total / 4 * 4 / (4 - eta), rtol=1e-6)
    np.testing.assert_allclose(m.power_shares((1, 1, 1, 1)), shares, rtol=1e-12)  # every coil on: nothing moves
    with pytest.raises(ValueError, match="shareShift"):
        model.Model(inp.with_params(shareShift=1.0)).check_stability()
    # no heating, no load and no plasma: the tiles stay at the coolant temperature
    cold = model.Model(inp.with_params(Pheat=0.0))
    _, st = model.run(cold, model.ALL_OFF, [200])
    assert np.all(st.tiles == p["Tcool"]) and np.all(st.slab == p["Tcool"]) and np.all(st.T == 0)


def test_H4_the_two_point_solution_satisfies_conduction_sheath_and_pressure_balance():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    nu = p["conductionExponent"]
    for q_t in (12.94, 16.0, 20.0):  # attached loads
        tu, tt = m.two_point(q_t)
        q_par = q_t * p["MW"] / math.sin(p["incidence"])
        # Spitzer conduction along L_c
        assert tu ** nu - tt ** nu == pytest.approx(nu * q_par * p["connectionLength"] / p["kappa0"], rel=1e-9)
        # version 11: the target power balance with the ionisation cost, q_par = Gamma_t keV (gamma T_t + E_ion), with
        # Gamma_t = n_t c_s, pressure balance n_t T_t = n_u T_u / 2, c_s = sqrt(2 e T_t / m_i)
        n_t = p["nSep"] * tu / (2 * tt)
        c_s = math.sqrt(2 * tt * p["keV"] / (p["ionMass"] * p["amu"]))
        assert n_t * c_s * p["keV"] * (p["sheathGamma"] * tt + p["ionisationCost"]) == pytest.approx(q_par, rel=1e-6)
        assert m.fold_temperature() < tt < tu
    # a low load is past the fold: the target sits exactly at T* = E_ion/gamma (the reduced, detached closure)
    tu, tt = m.two_point(1.0)
    assert tt == m.fold_temperature() and tu > 0
    # version 12 (D-053): at the operating point (W7-X's wetted area) every divertor is past the fold: upstream
    # ~0.13-0.15 keV, the target held at T* by the detached closure (below tTargetMin), the conduction still holds
    sol = m.solve(0, (0, 0, 0, 0))
    # version 14 at 7 MW: 0.129-0.140 keV (version 12 at 7.5 MW: 0.13-0.15)
    assert np.all((0.125 < sol["Tu"]) & (sol["Tu"] < 0.15)) and np.all(sol["Tt"] == m.fold_temperature())
    assert sol["detached"] == [True] * 4 and np.all(sol["Tt"] < p["tTargetMin"])
    for k in range(4):
        q_par = sol["q_t"][k] * p["MW"] / math.sin(p["incidence"])
        assert sol["Tu"][k] ** nu - sol["Tt"][k] ** nu == pytest.approx(
            nu * q_par * p["connectionLength"] / p["kappa0"], rel=1e-9)
    assert m.two_point(0.0) == (0.0, 0.0)


def test_H4_the_lcfs_sits_at_the_upstream_temperature():
    inp = written_inputs()
    m = model.Model(inp)
    for coils in ((0, 0, 0, 0), (1, 0, 1, 0)):
        sol = m.solve(0, coils)
        T = m.lcfs_temperature(0, coils)
        # every cell of a plane is that plane's upstream temperature: the targets (T_t) lie outside the LCFS
        up = (m.sector * sol["Tu"][:, None]).sum(axis=0)
        np.testing.assert_allclose(T, up[:, None] * np.ones((1, N_THETA)), rtol=1e-12)
        assert T.min() >= sol["Tu"].min() * (1 - 1e-9) and T.max() <= sol["Tu"].max() * (1 + 1e-9)
        # nothing on the LCFS is as cold as a target: the layer stays conduction-dominated (T_u/T_t ~ 3 at the hottest
        # target with a coil on in version 8, where the narrower footprint raises T_t)
        assert T.min() > 2 * sol["Tt"].max()


def test_H4_stability_is_the_tile_conduction():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    dz = p["tileThickness"] / p["tileCells"]
    number = p["dt"] * 2 * p["kRef"] / (p["tileDensity"] * p["cpRef"] * dz * dz)  # inner cells bind here
    assert m.check_stability() == number and 0 < number <= 1
    # without a sink resistance the back cell binds (k/dz + 2k/dz): 1.5 times the inner number
    bare = model.Model(inp.with_params(sinkResistance=0.0))
    assert bare.stability_number() == pytest.approx(1.5 * number, rel=1e-12)
    with pytest.raises(ValueError, match="unstable"):
        model.Model(inp.with_params(sinkResistance=0.0, dt=p["dt"] / number * 0.9)).check_stability()
    with pytest.raises(ValueError, match="whole number"):
        model.Model(inp.with_params(tileCells=6.5)).check_stability()
    assert f"here {number:.4f}" in built()["model"]["discretization"]
    with pytest.raises(ValueError, match="unstable"):
        model.Model(inp.with_params(dt=2.0)).check_stability()
    # the two-point iteration is checked converged at the operating loads (conduction-limited: T_t << T_u)...
    sol = m.solve(0, (0, 0, 0, 0))
    assert np.all((sol["Tt"] / sol["Tu"]) ** p["conductionExponent"] < 0.01)
    # ... and an operating point whose loads it cannot converge (10x the heating, ~130 MW/m^2) is refused
    with pytest.raises(ValueError, match="not converged"):
        model.Model(inp.with_params(Pheat=60.0)).check_stability()


def test_H4_a_coil_moves_the_strike_line_and_changes_B_by_epsilon_at_its_centre():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    for t in (0.0, 0.1, 0.125, 0.25, 0.4, 1.0):
        drive = math.cos(TAU * p["sweepFrequency"] * t)
        for k in range(4):
            coils = tuple(int(q == k) for q in range(4))
            a = m.coil_drive(coils, t)
            assert a[k] == pytest.approx(drive, abs=1e-15) and all(a[q] == 0 for q in range(4) if q != k)
            ts = m.strike_lines(a)
            assert ts[k] - inp.theta_d == pytest.approx(p["sweepAmplitude"] * drive, abs=1e-15)
            assert all(ts[q] == inp.theta_d for q in range(4) if q != k)
            # |B| at the coil centre (plane j_k, theta_12 = pi/2) changes by epsilon*a_k
            j, i = k * N_PHI // 4, 12
            B = m.field(a)
            assert B[j, i] / inp.b_lcfs[j, i] - 1 == pytest.approx(p["epsilon"] * drive, abs=1e-12)
            # ... and nowhere by more
            assert np.abs(B / inp.b_lcfs - 1).max() <= p["epsilon"] * abs(drive) + 1e-12
            # the target strip follows: its theta centroid sits at the swept strike line
            g = m.strip_loads(np.ones(4), a, np.ones(4))[k]
            off = np.array([model.wrap(th - inp.theta_d) for th in TAU * np.arange(N_THETA) / N_THETA])
            assert float(g @ off / g.sum()) == pytest.approx(p["sweepAmplitude"] * drive, abs=1e-6)
    # a coil that is off leaves the field exactly as VMEC gives it
    np.testing.assert_array_equal(m.field(m.coil_drive((0, 0, 0, 0), 0.3)), inp.b_lcfs)


@lru_cache(maxsize=1)
def all_on_at_3s() -> dict:
    return model.run(model.Model(written_inputs()), model.ALL_ON, [3000])[0][0]


def _golden(scenario: str, step: int) -> dict:
    sc = next(s for s in built()["model"]["golden"]["scenarios"] if s["id"] == scenario)
    return next(c for c in sc["checkpoints"] if c["step"] == step)


def test_H4_sweeping_lowers_the_peak_tile_temperature():
    off = _golden("coils-off", 3000)["peakTileC"]
    on = all_on_at_3s()["peakTileC"]
    assert all(o < f for o, f in zip(on, off, strict=True)), (on, off)
    # D1 and D3 on, D2 and D4 off: the swept diverters cool. The AC sweep has zero mean, so no power moves (eta 0,
    # D-045) and the unswept diverters do not change
    d13 = _golden("coils-D1-D3", 3000)["peakTileC"]
    assert d13[0] < off[0] and d13[2] < off[2]
    assert d13[1] == pytest.approx(off[1], rel=0.01) and d13[3] == pytest.approx(off[3], rel=0.01)
    # the share-shift mechanism (a DC island shift, version 6) still works when given a weight: the shed power heats
    # the other two
    m = model.Model(written_inputs().with_params(shareShift=0.3))
    moved = model.run(m, model.SCENARIOS[1]["coilSchedule"], [3000])[0][0]["peakTileC"]
    assert moved[1] > off[1] * 1.1 and moved[3] > off[3] * 1.1


def test_H4_runs_are_deterministic():
    m1, m2 = model.Model(written_inputs()), model.Model(written_inputs())
    for sc in model.SCENARIOS:
        a, sa = model.run(m1, sc["coilSchedule"], [700])
        b, sb = model.run(m2, sc["coilSchedule"], [700])
        assert a == b
        np.testing.assert_array_equal(sa.T, sb.T)
        np.testing.assert_array_equal(sa.tiles, sb.tiles)


# ---- H5: golden checkpoints and regimes -----------------------------------------------------------------------------
def test_H5_golden_scenarios_as_model_md_specifies():
    m = built()["model"]
    assert m["probes"] == [[12, 0], [12, 18], [12, 36], [12, 54], [0, 0], [24, 9], [36, 27], [6, 45]]
    golden = m["golden"]
    assert golden["relativeTolerance"] == 2e-6
    sc = {s["id"]: s for s in golden["scenarios"]}
    assert list(sc) == ["coils-off", "coils-D1-D3", "switch-at-1s", "seeding-at-1s", "uncorrected-at-1s"]
    assert sc["coils-off"]["coilSchedule"] == [{"fromStep": 0, "coils": [0, 0, 0, 0]}]
    assert sc["coils-D1-D3"]["coilSchedule"] == [{"fromStep": 0, "coils": [1, 0, 1, 0]}]
    assert sc["switch-at-1s"]["coilSchedule"] == [{"fromStep": 0, "coils": [0, 0, 0, 0]},
                                                  {"fromStep": 1000, "coils": [1, 1, 1, 1]}]
    f_max = m["parameters"]["fRadMax"]["value"]
    assert sc["seeding-at-1s"]["coilSchedule"] == [{"fromStep": 0, "coils": [0, 0, 0, 0]},
                                                   {"fromStep": 1000, "coils": [0, 0, 0, 0], "seeding": f_max}]
    assert sc["uncorrected-at-1s"]["coilSchedule"] == [
        {"fromStep": 0, "coils": [0, 0, 0, 0]}, {"fromStep": 1000, "coils": [0, 0, 0, 0], "errorFieldCorrection": "none"}]
    steps = {"coils-off": [250, 1000, 3000], "coils-D1-D3": [250, 1000, 3000], "switch-at-1s": [1000, 1500, 3000],
             "seeding-at-1s": [1000, 1500, 3000], "uncorrected-at-1s": [1000, 1500, 3000]}
    for sid, s in sc.items():
        assert [c["step"] for c in s["checkpoints"]] == steps[sid]
        for c in s["checkpoints"]:
            assert c["t"] == pytest.approx(c["step"] * 0.001, abs=1e-12)
            assert len(c["probesT"]) == 8 and len(c["peakTileC"]) == 4 and len(c["peakHeatFlux"]) == 4
            assert all(0.01 <= v <= 0.3 for v in c["probesT"] + [c["meanT"]])  # keV: 10-300 eV edge
            assert all(v > 30 for v in c["peakTileC"]) and all(v > 0 for v in c["peakHeatFlux"])
            if sid != "seeding-at-1s":  # no seeding: the radiated fraction stays exactly the intrinsic one
                assert c["fRad"] == m["parameters"]["fRad"]["value"]
    # before the switch the two schedules are identical, so are the states (the LCFS temperature of state 1000 is
    # evaluated with the coils that drove step 999, off in both)
    assert _golden("switch-at-1s", 1000)["probesT"] == _golden("coils-off", 1000)["probesT"]
    assert _golden("switch-at-1s", 1000)["peakTileC"] == _golden("coils-off", 1000)["peakTileC"]
    # ... but the heat flux at step 1000 is evaluated with the coils of step 1000 (on, a_k = cos(4 pi) = 1)
    assert _golden("switch-at-1s", 1000)["peakHeatFlux"] != _golden("coils-off", 1000)["peakHeatFlux"]
    assert model.coils_at(sc["switch-at-1s"]["coilSchedule"], 999) == (0, 0, 0, 0)
    assert model.coils_at(sc["switch-at-1s"]["coilSchedule"], 1000) == (1, 1, 1, 1)


def test_H5_golden_values_equal_a_fresh_run_on_the_written_inputs():
    """What the renderer does: read the artifact, run the model, compare. With the same (written) inputs the Python
    reference reproduces its own golden values exactly once rounded the same way."""
    a = built()
    fresh = io.normalize(model.golden(model.Model(model.inputs_from_artifact(a))))
    assert fresh == a["model"]["golden"]["scenarios"]
    # and within relativeTolerance of the unrounded run (the rounding is the only difference)
    tol = a["model"]["golden"]["relativeTolerance"]
    raw_run = model.golden(model.Model(model.inputs_from_artifact(a)))
    for w, r in zip(a["model"]["golden"]["scenarios"], raw_run, strict=True):
        for cw, cr in zip(w["checkpoints"], r["checkpoints"], strict=True):
            for key in ("probesT", "peakTileC", "peakHeatFlux"):  # 7 significant figures: <= 5e-7 relative
                np.testing.assert_allclose(cw[key], cr[key], rtol=tol / 3, atol=0)
            assert cw["meanT"] == pytest.approx(cr["meanT"], rel=tol / 3)


def test_H5_regime_requirements_hold():
    """MODEL.md "Operating point", redefined by version 12 (D-053, the owner's decision "Use W7-X's real area"): coils
    off every peak below the limit; every coil on lowers every peak; every coil on with seeding at fRadMax keeps every
    peak below the limit. (D-046's "some above, some below" retired with that decision.)"""
    p = built()["model"]["parameters"]
    limit = p["tileLimit"]["value"]
    off = _golden("coils-off", 3000)["peakTileC"]
    assert all(v < limit for v in off), off
    on = all_on_at_3s()["peakTileC"]
    assert all(o < f for o, f in zip(on, off, strict=True)), (on, off)
    assert p["spinup"]["value"] == 3.0 == _golden("coils-off", 3000)["t"]  # the view's starting state
    lim = built()["model"]["limitations"]
    for phrase in ("Energy is conserved by construction", "the owner's decision \"Use W7-X's real area\"",
                   "nothing is tuned", "all below the 1200 °C tile limit", "each lower",
                   "q_peak is an input, not a validation",
                   "the tile-temperature control loop is a safety net that stays idle"):
        assert phrase in lim, phrase
    for gone in ("high-power case", "both kept at MODEL.md's starting values", "NOT all below the limit", "NOT each lower"):
        assert gone not in lim, gone
    reg = model.regime(model.Model(written_inputs()), built()["model"]["golden"]["scenarios"])
    assert reg["ok"] is True and reg["off"] == off
    assert all(v < limit for v in reg["seeded"]), reg["seeded"]
    assert all(s < o for s, o in zip(reg["seeded"], on, strict=True))  # and below the coils alone
    assert reg["seededFRad"] == pytest.approx(p["fRadMax"]["value"], abs=1e-9)
    assert f"from 0 s the peak tile temperatures at 3 s are {artifact._tiles(reg['seeded'])}" in lim
    assert "all below the limit." in lim.split("radiative edge actuator")[1]
    # the regime fails when the coils-off tiles pass the limit (at 22 MW, above powerAtLimit; parameters otherwise as
    # written)
    weak = model.regime(model.Model(written_inputs().with_params(Pheat=22.0)))
    assert weak["ok"] is False and any(v > limit for v in weak["off"])


def test_H5_model_text_states_what_the_model_is():
    m = built()["model"]
    assert m["version"] == 14 and "version 14" in m["name"] and m["summary"]
    ids = [e["id"] for e in m["equations"]]
    assert ids == ["power", "error-field", "target-load", "two-point", "detachment", "lcfs-map", "field", "strike-line",
                   "core", "tiles", "radiation", "toroidal-current", "strike-position", "target-footprint",
                   "control-loop"]
    assert m["equations"][10]["text"].startswith("f_(n+1) = f_n + (r_n − f_n)·(1 − exp(−Δt/τ_rad))")
    assert all(e["text"] and e["meaning"] for e in m["equations"])
    assert m["equations"][0]["text"].startswith("P_k = P_heat·(1 − f_rad)")
    for phrase in ("wrap(x) = x − 2π·floor(x/(2π) + 0.5)", "quasi-steady", "largest fromStep ≤ n",
                   "φ_k = diverters.items[k].phi", "θ_d = diverters.thetaCentre", "B_s = surfaces[last].B",
                   "T_u = (T_t^ν + X)^(1/ν)", "N_2pt times", "f_(n+1) = f_n + (r_n − f_n)·(1 − exp(−Δt/τ_rad))",
                   "f = f_(n+1)", "the coils and correction of step n and f = f_n", "fRad = f_n", "not inherited",
                   "e_k = max(0, (1 + t_1) + t_2)", "errorFieldCorrection", "D = R·R − 4·γ·E_ion",
                   "s = (R + √D)/(2·γ)", "T_t = E_ion/γ (detached)", "q_plate,k = q_t,k·p_k", "no tolerance exit",
                   "detached[k] = detached_k"):
        assert phrase in m["discretization"], phrase
    lim = m["limitations"]
    for phrase in ("Reduced model, not a simulation of W7-X", "not fitted to measurements", "schematic",
                   "ten island-divertor units", "coil response is not validated", "later milestone",
                   "no 2D transport across the surface", "ISS04", "no momentum (pressure) loss", "2.5 times the power",
                   "not the GENE-X spatial-parallel run", "remains illustrative", "Śleczka et al., EPS 2018 P2.1020",
                   "8 turns (Füllenbach et al., SOFE 2017", "Detachment (version 11, D-052)", "f_rad ≈ 0.85 on W7-X", "≥ 15 % in Effenberg et al.",
                   "T_t below T* is not computed", "Stated mismatch", "separatrix density roughly constant",
                   "doi:10.1017/S0022377817000654", "doi:10.1088/1741-4326/ac0772", "doi:10.1088/1741-4326/abb51e",
                   "doi:10.1088/1361-6587/aaa7a9",
                   "\"High radiative power losses (≥ 80%) were found to reduce the divertor heat loads globally by 2/3\"",
                   "\"for the price of a loss of (≥ -15%) in the stored energy\"", "\"a rise time of less than 200 ms\"",
                   "Nucl. Fusion 59 (2019)", "contribution 37601"):
        assert phrase in lim, phrase
    assert "two-point model" in m["summary"] and "not a simulation of W7-X" in m["summary"]
    assert "the strip width is illustrative" in m["summary"] and "AC sweep experiment" in m["summary"]
    # version 14 (D-056): the sweep amplitude is not the measurement, and the event is a predicted scenario
    assert "is NOT the amplitude of W7-X's AC sweep experiment" in m["summary"] and "PREDICTED" in m["summary"]
    assert "a few cm at 600 A" not in m["summary"] and "~3 cm peak to peak and mapped" not in lim
    assert "high-power case" not in m["summary"] and "The wetted area is the one W7-X measured" in m["summary"]
    assert "every divertor is detached" in m["summary"] and "no tile nears the 1200 °C limit" in m["summary"]


# ---- H6: provenance, determinism, schema, manifest ------------------------------------------------------------------
def test_H6_provenance_geometry_derived_and_model_model():
    a = built()
    geo = a["geometryProvenance"]
    assert geo["kind"] == "derived"
    src = geo["sources"][0]
    assert src["sha256"] == io.sha256_file(paths.WOUT_W7X_KJM) and src["path"] == "data/raw/wout_w7x_kjm.nc"
    assert src["url"].endswith("wout_w7x_kjm.nc") and a["equilibrium"]["source"] == src
    assert "in T" in geo["units"] and "not normalised" in geo["units"] and "in m" in geo["units"]
    for phrase in ("9 flux surfaces", "48 VMEC theta x 72 phi", "8 field lines", "181 samples"):
        assert phrase in geo["coverage"]["description"], phrase
    assert geo["verification"]["outcome"] == "not-applicable"
    prov = a["provenance"]
    assert prov["kind"] == "model"
    assert prov["verification"]["outcome"] == "not-applicable"
    details = prov["verification"]["details"]
    assert "Reduced model, not a W7-X simulation" in details and "not fitted to measurements" in details
    assert "golden checkpoints" in details and "2e-06" in details
    assert prov["coverage"]["tStart"] == 0.0 and prov["coverage"]["tEnd"] == 3.0
    for p in (geo, prov):
        assert p["runtime"].startswith("not recorded") and "byte-deterministic" in p["runtime"]
    assert "MODEL.md" in prov["solverRevision"]
    urls = [s["url"] for s in prov["sources"]]
    assert "https://indico.ipp.cas.cz/event/13/contributions/110/" in urls
    assert "https://doi.org/10.1088/1741-4326/ab32c4" in urls
    assert "https://conferences.iaea.org/event/394/contributions/37601" in urls


def test_H6_artifact_is_schema_valid_and_byte_identical_on_rebuild():
    a = built()
    v = _validator()
    v.validate(a)
    data = io.dumps(artifact.build())
    assert data == io.dumps(a)  # rebuild: byte-identical (no timestamps, no randomness)
    assert len(data) < 1_500_000
    # the contract rejects what it must
    for bad in (lambda x: x.pop("model"), lambda x: x["diverters"]["items"].pop(),
                lambda x: x["provenance"].update(kind="measured"), lambda x: x.update(extra=1),
                lambda x: x["model"]["parameters"].pop("kRef"), lambda x: x["surfaces"][0]["B"].__setitem__(0, 0.0),
                lambda x: x["model"]["golden"]["scenarios"][0]["coilSchedule"][0]["coils"].append(1),
                lambda x: x["model"]["golden"]["scenarios"][0]["coilSchedule"][0].update(errorFieldCorrection="half"),
                lambda x: x["model"]["parameters"].pop("shareKappa1"),
                lambda x: x["model"]["parameters"].pop("tTargetMin"), lambda x: x["model"].pop("shareFixtures"),
                lambda x: x["model"]["shareFixtures"][0].pop("matches"),
                lambda x: x["model"]["parameters"].pop("ionisationCost"),
                lambda x: x["model"]["parameters"].pop("recombinationEnergy"),
                lambda x: x["model"].pop("detachmentFixtures"),
                lambda x: x["model"]["detachmentFixtures"][0].pop("printedDecimals"),
                # version 12 (D-053): status, and what each status allows
                lambda x: x["model"]["detachmentFixtures"][0].pop("status"),
                lambda x: x["model"]["detachmentFixtures"][0].update(status="maybe"),
                lambda x: x["model"]["detachmentFixtures"][0].update(matches=True),
                lambda x: x["model"]["detachmentFixtures"][0].update(computed=0.5),
                lambda x: x["model"]["detachmentFixtures"][0].pop("reason"),
                lambda x: x["model"]["detachmentFixtures"][4].update(computed=None),
                lambda x: x["model"]["detachmentFixtures"][4].update(matches=None),
                lambda x: x["model"]["detachmentFixtures"][4].update(claimed=1.0),
                lambda x: x["model"]["detachmentFixtures"][4].update(comparison="equal"),
                lambda x: x["model"]["detachmentFixtures"][1].update(claimed="ten"),
                lambda x: x["model"]["golden"]["scenarios"][0]["checkpoints"][0].update(detached=[True]),
                # version 14 (D-056): the event, its parameters, fixtures and limitations list
                lambda x: x["model"].pop("event"), lambda x: x["model"]["parameters"].pop("coilShift"),
                lambda x: x["model"]["parameters"].pop("ratingEdge"),
                lambda x: x["model"]["event"]["required"].update({"pass": False}),
                lambda x: x["model"]["event"]["zones"].pop(),
                lambda x: x["model"]["event"]["corners"].pop(),
                lambda x: x["model"]["event"]["corners"][0].pop("failureReason"),
                lambda x: x["model"]["event"]["fixtures"][0].pop("matches"),
                lambda x: x["model"]["event"]["fixtures"][0].update(claimed=1.0),
                lambda x: x["model"]["event"]["priorFixtures"][0].update(status="maybe"),
                lambda x: x["model"]["event"]["limitations"][0].pop("text"),
                lambda x: x["model"]["event"]["midpoint"]["series"]["icc"].pop(),
                lambda x: x["model"]["event"]["midpoint"]["coilsOff"]["overRating"][0].update(edge=1.0),
                lambda x: x["model"]["event"]["midpoint"]["loop"].pop("timeAtCap"),
                lambda x: x["model"]["event"].update(extra=1)):
        doc = copy.deepcopy(a)
        bad(doc)
        assert not v.is_valid(doc)
    # the on-disk artifact validates against the tightened contract too
    v.validate(json.loads((paths.ARTIFACTS / "heatfield.json").read_text(encoding="utf-8")))
    # both provenance kinds are pinned (model output can never be labelled as data; the VMEC geometry is derived):
    # every other kind of the shared enum - which that enum alone would accept - is rejected, and only at <field>.kind
    common = json.loads((paths.CONTRACTS / "common.schema.json").read_text(encoding="utf-8"))
    kinds = common["$defs"]["provenance"]["properties"]["kind"]["enum"]
    for field, pinned, named in (("provenance", "model", {"derived", "live"}),
                                 ("geometryProvenance", "derived", {"model", "archive"})):
        assert a[field]["kind"] == pinned
        others = [k for k in kinds if k != pinned]
        assert named <= set(others) and len(others) == len(kinds) - 1
        for wrong in others:
            doc = copy.deepcopy(a)
            doc[field]["kind"] = wrong
            errors = list(v.iter_errors(doc))
            assert errors, (field, wrong)
            assert all(list(e.absolute_path) == [field, "kind"] for e in errors), (field, wrong)


def test_H6_manifest_lists_heatfield():
    assert build_artifacts.FEATURES[-1] == "heatfield"
    schema = json.loads((paths.CONTRACTS / "manifest.schema.json").read_text(encoding="utf-8"))
    assert "heatfield" in schema["properties"]["artifacts"]["items"]["properties"]["id"]["enum"]
    manifest = json.loads((paths.ARTIFACTS / "manifest.json").read_text(encoding="utf-8"))
    entry = next(e for e in manifest["artifacts"] if e["id"] == "heatfield")
    assert entry["path"] == "heatfield.json" and entry["schema"] == "heatfield.schema.json"
    assert entry["sha256"] == io.sha256_file(paths.ARTIFACTS / "heatfield.json")
    assert (artifact.ARTIFACT_ID, artifact.SCHEMA) == ("heatfield", "heatfield.schema.json")


def test_H4_the_footprint_width_follows_the_edge_temperature_version_8():
    """MODEL.md step 8b: w = (T_u/T_lambda)^e_lambda (conduction-limited SOL: lambda_q ~ T_u^(-5/4)), solved with the two-point model."""
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    assert p["widthExponent"] == -1.25
    sol = m.solve(0, (0, 0, 0, 0))
    # the fixed point: each w_k is the width of its own T_u, and T_u is the two-point solution of its own load
    for k in range(4):
        # (N_2pt = 20 passes at contraction 5/14: converged to ~1e-9 of the first step's change)
        assert sol["w"][k] == pytest.approx((sol["Tu"][k] / p["widthRefTu"]) ** p["widthExponent"], rel=1e-9)
        assert sol["Tu"][k] == pytest.approx(m.two_point(float(sol["q_t"][k]))[0], rel=1e-9)
    # T_lambda is the self-consistent mean coils-off T_u (D-041), written to 7 significant figures: with it the mean
    # T_u at t = 0 returns it, as the build checks for Tcore0; so the nominal widths straddle 1 (0.95-1.06 at t = 0)
    assert sol["Tu"].mean() == pytest.approx(p["widthRefTu"], rel=1e-6)
    with pytest.raises(ValueError, match="widthRefTu"):
        model.Model(inp.with_params(widthRefTu=0.216125)).check_stability()  # the version-10 value
    assert np.all(np.abs(sol["w"] - 1) < 0.06)
    # the hotter edge has the narrower footprint
    order = np.argsort(sol["Tu"])
    assert np.all(np.diff(sol["w"][order]) < 0)
    # more power: hotter edge, narrower footprint, and a peak load that rises faster than the power
    hot = model.Model(inp.with_params(Pheat=2 * p["Pheat"])).solve(0, (0, 0, 0, 0))
    assert np.all(hot["Tu"] > sol["Tu"]) and np.all(hot["w"] < sol["w"])
    assert np.all(hot["q_t"] / sol["q_t"] > 2)


# ---- version 9 (D-047): the radiative edge actuator (impurity seeding), attached --------------------------------------
def test_H4_the_radiated_fraction_follows_its_target_with_the_lag_tauRad():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    f0, r, tau, dt = p["fRad"], p["fRadMax"], p["tauRad"], p["dt"]
    st = m.initial_state()
    assert st.f == f0
    fs = [st.f]
    for _ in range(600):
        st = m.step(st, (0, 0, 0, 0), r)
        fs.append(st.f)
    fs = np.array(fs)
    n = np.arange(len(fs))
    # f_n = r - (r - f_0) exp(-n dt/tau): the exact solution of df/dt = (r - f)/tau for a held target
    np.testing.assert_allclose(fs, r - (r - f0) * np.exp(-n * dt / tau), rtol=1e-12, atol=0)
    assert np.all(np.diff(fs) > 0) and np.all(fs < r)  # first order: monotone, no overshoot
    # after tau it has gone 1 - 1/e of the step (tau = 90.9 steps: between steps 90 and 91)
    frac = (fs - f0) / (r - f0)
    i_tau = tau / dt
    assert frac[int(math.floor(i_tau))] < 1 - math.exp(-1) < frac[int(math.ceil(i_tau))]
    assert float(np.interp(i_tau, n, frac)) == pytest.approx(1 - math.exp(-1), abs=2e-4)
    # the 10-90 % rise is ln 9 tau = 2.2 tau ~ 200 ms, W7-X's closed-loop rise time (IAEA 2025, 37601)
    t10 = float(np.interp(0.1, frac, n)) * dt
    t90 = float(np.interp(0.9, frac, n)) * dt
    assert t90 - t10 == pytest.approx(math.log(9) * tau, abs=dt / 10)
    assert t90 - t10 == pytest.approx(0.200, abs=0.002)
    # released, it relaxes back to the intrinsic fraction with the same time constant
    back = st
    for _ in range(int(round(tau / dt))):
        back = m.step(back, (0, 0, 0, 0), None)
    assert (back.f - f0) / (st.f - f0) == pytest.approx(math.exp(-round(tau / dt) * dt / tau), rel=1e-9)


def test_H4_the_seeding_target_is_clamped_to_fRad_fRadMax():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    assert m.seeding_target(None) == p["fRad"]
    assert m.seeding_target(0.0) == p["fRad"] and m.seeding_target(0.1) == p["fRad"]
    assert m.seeding_target(0.45) == 0.45
    assert m.seeding_target(0.95) == p["fRadMax"] and m.seeding_target(1.0) == p["fRadMax"]
    # a target outside the range drives f exactly as the clamped one does
    st = m.initial_state()
    hi, cap = st, st
    for _ in range(50):
        hi, cap = m.step(hi, (0, 0, 0, 0), 1.0), m.step(cap, (0, 0, 0, 0), p["fRadMax"])
    assert hi.f == cap.f
    low = st
    for _ in range(50):
        low = m.step(low, (0, 0, 0, 0), 0.0)
    assert low.f == p["fRad"]  # below the intrinsic fraction: no seeding, f stays
    # the schedule's seeding belongs to its own entry: an entry without one means no seeding, not the previous target
    sch = ({"fromStep": 0, "coils": (0, 0, 0, 0)}, {"fromStep": 10, "coils": (0, 0, 0, 0), "seeding": 0.6},
           {"fromStep": 20, "coils": (1, 1, 1, 1)})
    assert [model.seeding_at(sch, n) for n in (0, 9, 10, 19, 20, 99)] == [None, None, 0.6, 0.6, None, None]
    assert model.coils_at(sch, 19) == (0, 0, 0, 0) and model.coils_at(sch, 20) == (1, 1, 1, 1)
    out, end = model.run(m, sch, [10, 11, 20, 21])
    assert [c["fRad"] for c in out][:1] == [p["fRad"]] and out[1]["fRad"] > p["fRad"]
    assert out[3]["fRad"] < out[2]["fRad"]  # released at step 20: relaxing back
    assert end.f == out[3]["fRad"]


def test_H4_energy_is_conserved_with_the_radiated_fraction():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    for f in (p["fRad"], 0.45, p["fRadMax"]):
        for coils in ((0, 0, 0, 0), (1, 0, 1, 0), (1, 1, 1, 1)):
            shares = m.power_shares(coils, f)
            assert shares.sum() == pytest.approx(p["Pheat"] * (1 - f), rel=1e-12)  # the rest is radiated
            sol = m.solve(42, coils, f)
            np.testing.assert_allclose(sol["q_t"] * p["wettedArea"] * sol["w"] / sol["b"], shares, rtol=1e-12)
            Q = m.strip_loads(sol["q_t"], sol["a"], sol["b"], sol["w"])
            area_per_rad = p["wettedArea"] / (math.sqrt(TAU) * p["sigmaTheta"])
            np.testing.assert_allclose(Q.sum(axis=1) * m.dtheta * area_per_rad, shares, rtol=2e-4)
    # None is the intrinsic fraction, and the cache tells radiated fractions apart
    np.testing.assert_array_equal(m.solve(7, (1, 1, 1, 1))["q_t"], m.solve(7, (1, 1, 1, 1), p["fRad"])["q_t"])
    lo, hi = m.solve(7, (1, 1, 1, 1), p["fRad"]), m.solve(7, (1, 1, 1, 1), p["fRadMax"])
    assert np.all(hi["q_t"] < lo["q_t"]) and np.all(hi["Tu"] < lo["Tu"])
    # version 12: both are past the fold, so the target is held at T* and the upstream density falls instead
    assert np.all(hi["Tt"] == lo["Tt"]) and np.all(lo["Tt"] == m.fold_temperature())
    assert np.all(hi["nUpOut"] < lo["nUpOut"])
    # the cooler edge widens the footprint, so the peak load falls more than the power (0.4/0.7 of it)
    assert np.all(hi["w"] > lo["w"])
    assert np.all(hi["q_t"] / lo["q_t"] < (1 - p["fRadMax"]) / (1 - p["fRad"]))
    # the tile energy balance holds while f moves: what enters is stored or goes to the water
    n_z = int(p["tileCells"])
    dz = p["tileThickness"] / n_z
    st = m.initial_state()
    for _ in range(120):
        loads = m.heat_flux_loads(st, (0, 0, 0, 0))
        nxt = m.step(st, (0, 0, 0, 0), p["fRadMax"])
        stored = (p["tileDensity"] * m.heat_capacity(st.slab) * dz * (nxt.slab - st.slab)).sum(axis=-1) / p["dt"]
        np.testing.assert_allclose(stored + m.sink_flux(st.slab), loads * p["MW"], rtol=1e-9, atol=1e-3)
        st = nxt
    # the core is not affected by seeding (D-047: the stored-energy cost is not modelled)
    assert m.confinement()["axisT"] == pytest.approx(p["Tcore0"], rel=1e-6)


def test_H4_the_build_guards_the_target_closure_version_11():
    """D-052 replaces D-047's refusal of an fRadMax whose coils-off T_t falls below 8 eV: past the fold the closure
    detaches instead of failing, so the build requires a finite solution and a closure continuous at its fold."""
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    assert m.check_stability() > 0
    cold = m.solve(0, (0, 0, 0, 0), p["fRadMax"])
    # at the 0.6 ceiling every divertor is detached: the target sits exactly at T* (below tTargetMin, now a label)
    assert cold["detached"] == [True] * 4 and np.all(cold["Tt"] == m.fold_temperature())
    assert m.fold_temperature() < model.T_T_MIN == p["tTargetMin"] == 0.008
    # 0.8 (where W7-X detaches) is accepted now: still finite, still at T*, with a lower upstream density
    deep = model.Model(inp.with_params(fRadMax=0.8))
    assert deep.check_stability() > 0
    sol = deep.solve(0, (0, 0, 0, 0), 0.8)
    assert np.all(sol["Tt"] == m.fold_temperature()) and np.all(sol["nUpOut"] < cold["nUpOut"])
    # the closure's own parameters are checked: the plate cannot receive more than was conducted
    for bad in ({"recombinationEnergy": 0.031}, {"recombinationEnergy": -0.001}, {"ionisationCost": -0.01},
                {"sheathGamma": 0.0}):
        with pytest.raises(ValueError, match="target closure needs"):
            model.Model(inp.with_params(**bad)).check_stability()

    # a non-finite edge solution is refused
    class Broken(model.Model):
        def solve(self, n, coils, f=None, correction="full"):
            out = super().solve(n, coils, f, correction)
            return {**out, "Gamma": out["Gamma"] * np.nan}

    with pytest.raises(ValueError, match="not finite"):
        Broken(inp).check_stability()

    # the fold guard runs on a real solve across the hottest divertor's fold: a closure that jumps there is refused
    class Jump(model.Model):
        def target_closure(self, q_par, t_u):
            t_t, detached = super().target_closure(q_par, t_u)
            return (max(t_t, 1.5 * self.fold_temperature()), detached) if not detached else (t_t, detached)

    with pytest.raises(ValueError, match="not continuous at the fold"):
        Jump(inp).check_stability()
    # and the range itself is checked
    for bad in ({"fRadMax": 0.2}, {"fRadMax": 1.0}, {"tauRad": 0.0}):
        with pytest.raises(ValueError, match="radiated fraction needs"):
            model.Model(inp.with_params(**bad)).check_stability()


def test_H4_the_two_point_solution_converges_at_the_seeding_ceiling():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    nu = p["conductionExponent"]
    for coils in ((0, 0, 0, 0), (1, 1, 1, 1)):
        sol = m.solve(0, coils, p["fRadMax"])
        for k in range(4):
            q_t, tu, tt, w = sol["q_t"][k], sol["Tu"][k], sol["Tt"][k], sol["w"][k]
            q_par = q_t * p["MW"] / math.sin(p["incidence"])
            assert tu ** nu - tt ** nu == pytest.approx(nu * q_par * p["connectionLength"] / p["kappa0"], rel=1e-9)
            c_s = math.sqrt(2 * tt * p["keV"] / (p["ionMass"] * p["amu"]))
            # the target power balance holds with the closure's own upstream density (n_u while attached, n_u,out
            # once detached)
            n_t = sol["nUpOut"][k] * tu / (2 * tt)
            assert n_t * c_s * p["keV"] * (p["sheathGamma"] * tt + p["ionisationCost"]) == pytest.approx(q_par, rel=1e-6)
            assert w == pytest.approx((tu / p["widthRefTu"]) ** p["widthExponent"], rel=1e-9)
    # version 12: with no seeding every divertor is detached too (W7-X's wetted area): the upstream density falls
    sol = m.solve(0, (0, 0, 0, 0), p["fRad"])
    assert sol["detached"] == [True] * 4 and np.all(sol["nUpOut"] < p["nSep"])

    # the guard really runs at the operating loads: a solution that misses Spitzer conduction only there is refused
    class OffAtTheOperatingPoint(model.Model):
        def solve(self, n, coils, f=None, correction="full"):
            out = super().solve(n, coils, f, correction)
            return {**out, "Tu": out["Tu"] * 1.01} if self.radiated(f) == p["fRad"] else out

    with pytest.raises(ValueError, match=r"not converged .*conduction residual\) \(f_rad 0\.3\)"):
        OffAtTheOperatingPoint(inp).check_stability()

    # and an attached divertor's target power balance is checked (at 20 MW every divertor is attached at fRad)
    class OffTheBalance(model.Model):  # T_t 1 % off, with T_u moved so that Spitzer conduction still holds exactly
        def solve(self, n, coils, f=None, correction="full"):
            out = super().solve(n, coils, f, correction)
            if self.radiated(f) != p["fRad"]:
                return out
            tt = out["Tt"] * 1.01
            return {**out, "Tt": tt, "Tu": (tt ** nu + out["Tu"] ** nu - out["Tt"] ** nu) ** (1 / nu)}

    hot_inp = inp.with_params(Pheat=20.0)
    assert model.Model(hot_inp).solve(0, (0, 0, 0, 0), p["fRad"])["detached"] == [False] * 4
    with pytest.raises(ValueError, match=r"not converged .*target power balance residual\) \(f_rad 0\.3\)"):
        OffTheBalance(hot_inp).check_stability()

    # and a detached divertor away from the fold temperature is refused at the ceiling
    class OffTheFold(model.Model):
        def solve(self, n, coils, f=None, correction="full"):
            out = super().solve(n, coils, f, correction)
            return {**out, "Tt": out["Tt"] * 1.01} if self.radiated(f) == p["fRadMax"] else out

    with pytest.raises(ValueError, match=r"not at the fold \(f_rad 0\.6\)"):
        OffTheFold(inp).check_stability()


def test_H5_seeding_golden_and_the_lag_in_the_run():
    p = built()["model"]["parameters"]
    f0, f_max, tau = p["fRad"]["value"], p["fRadMax"]["value"], p["tauRad"]["value"]
    s1000, s1500, s3000 = (_golden("seeding-at-1s", n) for n in (1000, 1500, 3000))
    # before the seeding starts the run is the coils-off run, in every field (the target of step 1000 drives 1000 -> 1001)
    assert s1000 == _golden("coils-off", 1000)
    assert s1000["fRad"] == f0
    # 0.5 s later f has followed the lag: f_1500 = r - (r - f_0) exp(-500 dt/tau)
    assert s1500["fRad"] == pytest.approx(f_max - (f_max - f0) * math.exp(-0.5 / tau), rel=1e-6)
    assert s3000["fRad"] == pytest.approx(f_max, abs=1e-7)
    off3000 = _golden("coils-off", 3000)
    limit = p["tileLimit"]["value"]
    # seeding alone (coils off) brings the loads down by more than the power; version 12: every tile is below the
    # limit with or without it (W7-X's wetted area)
    assert all(v < limit for v in s3000["peakTileC"]) and all(v < limit for v in off3000["peakTileC"])
    for s, o in zip(s3000["peakHeatFlux"], off3000["peakHeatFlux"], strict=True):
        assert s / o < (1 - f_max) / (1 - f0)
    # the edge cools: lower upstream temperature on the LCFS
    assert s3000["meanT"] < off3000["meanT"] and s1500["meanT"] < _golden("coils-off", 1000)["meanT"]
    # once the load drops the tiles cool from their 1 s state
    assert all(a < b for a, b in zip(s1500["peakTileC"], s1000["peakTileC"], strict=True))


# ---- version 10 (D-051): the error field and its correction share the power between the divertors -------------------
def _closed_form_e(phi_deg: float, b1: float, b2: float) -> float:
    """MODEL.md step 6a from the spec's degrees (independent of model.error_field_weights)."""
    d = math.radians
    return max(0.0, 1 + 0.72 * (b1 / 1e-4) * math.cos(d(phi_deg + 15) - d(117))
               + 0.70 * (b2 / 1e-4) * math.cos(2 * d(phi_deg + 15) - d(84)))


def test_H4_full_correction_is_exactly_version_9():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    assert model.DEFAULT_CORRECTION == "full"
    assert m.error_weights("full") == [1.0, 1.0, 1.0, 1.0]  # exactly, not approximately
    assert m.error_weights() == [1.0] * 4
    # the shares are bit for bit version 9's formula (no e_k) for any coils and radiated fraction
    for f in (p["fRad"], 0.47, p["fRadMax"]):
        for coils in ((0, 0, 0, 0), (1, 0, 1, 0), (1, 1, 1, 1)):
            for eta in (0.0, 0.3):
                mm = model.Model(inp.with_params(shareShift=eta))
                u = [float(mm.sector[k].mean()) for k in range(4)]
                fk = [1 - eta * float(coils[k]) for k in range(4)]
                total, weighted = u[0], u[0] * fk[0]
                for k in range(1, 4):
                    total, weighted = total + u[k], weighted + u[k] * fk[k]
                v9 = [p["Pheat"] * (1 - f) * u[k] * fk[k] * total / weighted for k in range(4)]
                assert mm.power_shares(coils, f, "full").tolist() == v9
    # the four version-9 scenarios name no correction, so every step of them runs with "full" (e = 1, the shares above);
    # their written values equal a fresh run (test_H5_golden_values_equal_a_fresh_run_on_the_written_inputs)
    for sc in built()["model"]["golden"]["scenarios"][:4]:
        assert all("errorFieldCorrection" not in e for e in sc["coilSchedule"])
        assert all(model.correction_at(sc["coilSchedule"], n) == "full" for n in (0, 999, 1000, 3000))


def test_H4_power_is_conserved_under_every_correction():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    for correction in ("full", "trim", "none"):
        e = m.error_weights(correction)
        assert sum(e) / 4 == pytest.approx(1.0, abs=1e-6)  # four equally spaced divertors: the modes average out
        for f in (p["fRad"], p["fRadMax"]):
            for coils in ((0, 0, 0, 0), (1, 0, 1, 0), (1, 1, 1, 1)):
                shares = m.power_shares(coils, f, correction)
                assert shares.sum() == pytest.approx(p["Pheat"] * (1 - f), rel=1e-12)
                # with eta 0 each share follows its weight: P_k / P_mean = e_k / e_mean (the u_k of the written phi_k)
                np.testing.assert_allclose(shares / shares.mean(), np.array(e) / np.mean(e), rtol=1e-6)  # u_k equal to ~1e-7
                sol = m.solve(42, coils, f, correction)
                np.testing.assert_allclose(sol["q_t"] * p["wettedArea"] * sol["w"] / sol["b"], shares, rtol=1e-12)
    # the cache tells the settings apart
    assert not np.array_equal(m.solve(0, (0, 0, 0, 0), None, "none")["q_t"], m.solve(0, (0, 0, 0, 0))["q_t"])
    with pytest.raises(ValueError, match="errorFieldCorrection must be one of"):
        m.power_shares((0, 0, 0, 0), None, "half")


def test_H4_no_correction_moves_power_as_the_closed_form_says():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    b = 0.5e-4
    # the four schematic divertors (phi 0, 90, 180, 270 deg): the weights are the closed form of step 6a
    none = m.error_weights("none")
    trim = m.error_weights("trim")
    np.testing.assert_allclose(none, [_closed_form_e(90 * k, b, b) for k in range(4)], rtol=2e-6)
    np.testing.assert_allclose(trim, [_closed_form_e(90 * k, 0, b) for k in range(4)], rtol=2e-6)
    np.testing.assert_allclose(none, [1.130877, 1.146409, 1.280573, 0.442142], rtol=1e-5)
    # the n = 2 term with the illustrative psi_2 puts the most power on D3 (180 deg), not on D2 (90 deg), the divertor
    # nearest the n = 1 peak at psi_1 - delta = 102 deg; D4 (270 deg) gets least
    assert int(np.argmax(none)) == 2 and int(np.argmin(none)) == 3
    shares = m.power_shares((0, 0, 0, 0), None, "none")
    assert int(np.argmax(shares)) == 2 and shares[3] / shares.mean() == pytest.approx(0.442142, rel=1e-5)
    # the n = 1 term alone peaks at the divertor nearest 102 deg (D2)
    n1 = model.error_field_weights(p, inp.phi_k, (b, 0.0))
    assert int(np.argmax(n1)) == 1
    assert math.degrees(p["errorFieldPhase1"] - p["unitPhaseOffset"]) == pytest.approx(102, abs=1e-4)
    # on the five-unit ring (phi = 72 deg * m, the upper units at 72 m + 15 deg) no correction puts the most power on
    # the unit nearest 102 deg: module 2's upper unit (m = 1, 87 deg), as measured (LAZ18, GAO26); the coldest unit
    # (m = 4) gets ~0.31 of the mean
    ring = [model.TWO_PI * k / 5 for k in range(5)]
    w5 = model.error_field_weights(p, ring, model.residual_field(p, "none"))
    np.testing.assert_allclose(w5, [_closed_form_e(72 * k, b, b) for k in range(5)], rtol=2e-6)
    assert int(np.argmax(w5)) == 1 and int(np.argmin(w5)) == 4
    assert min(w5) / np.mean(w5) == pytest.approx(0.309, abs=0.001)


def test_H5_share_fixtures_claimed_against_computed():
    p = written_inputs().params
    fx = {f["id"]: f for f in built()["model"]["shareFixtures"]}
    assert list(fx) == ["rstd-trim-best", "rstd-trim-worst", "rstd-full"]
    assert [fx[i]["claimed"] for i in fx] == [0.27, 0.75, 0.067]  # GAO26, forward field, 1.8 MW
    # trim only: b22 left, Rstd = kappa_2 beta_2/1e-4 / sqrt(2) on five equally spaced units
    assert fx["rstd-trim-best"]["computed"] == pytest.approx(0.70 * 0.5 / math.sqrt(2), rel=1e-6)  # 0.2475
    # worst trim phase: b11 doubled (1e-4); the coldest unit's weight clips at 0, so the Rstd of the five weights
    # (0.543) falls below the unclipped closed form sqrt(0.72^2 + 0.35^2)/sqrt(2) = 0.566
    worst = model.error_field_weights(p, [model.TWO_PI * k / 5 for k in range(5)], (1e-4, 0.5e-4))
    assert worst[4] == 0.0
    # the ring the texts quote (1u..5u at the worst trim phase): 2u hottest as measured, 4u near the mean (measured low)
    assert [round(w, 2) for w in worst] == [1.06, 1.62, 1.33, 1.04, 0.0]
    psi1 = built()["model"]["parameters"]["errorFieldPhase1"]["description"]
    for text in (psi1, built()["model"]["limitations"]):
        assert "1u 1.06, 2u 1.62, 3u 1.33, 4u 1.04, 5u 0.00" in text and "receive significantly less heat" in text
    assert fx["rstd-trim-worst"]["computed"] == pytest.approx(0.542691, rel=1e-5)
    assert fx["rstd-trim-worst"]["computed"] < math.hypot(0.72, 0.35) / math.sqrt(2)
    assert fx["rstd-full"]["computed"] == 0.0  # the model has no residual field after full correction
    # none matches at the claim's printed precision (2 significant figures), and the artifact says so
    assert [fx[i]["matches"] for i in fx] == [False, False, False]
    for f in fx.values():
        assert "10.1088/1741-4326/ae738e" in f["source"] and f["description"]
    assert model.share_fixtures(p) and [f["computed"] for f in model.share_fixtures(p)] == pytest.approx(
        [fx[i]["computed"] for i in fx], rel=1e-6)
    lim = built()["model"]["limitations"]
    for phrase in ("rstd-trim-best: claimed 0.27, computed 0.25 (does not match)",
                   "rstd-trim-worst: claimed 0.75, computed 0.54 (does not match)",
                   "rstd-full: claimed 0.067, computed 0 (does not match)", "κ is not tuned",
                   "the uncorrected setting has no fixture"):
        assert phrase in lim, phrase


def test_H4_the_correction_belongs_to_its_schedule_entry():
    sch = ({"fromStep": 0, "coils": (0, 0, 0, 0)}, {"fromStep": 10, "coils": (0, 0, 0, 0), "errorFieldCorrection": "none"},
           {"fromStep": 20, "coils": (1, 1, 1, 1)}, {"fromStep": 30, "coils": (0, 0, 0, 0), "errorFieldCorrection": "trim"})
    # omitted means full, and it is not inherited from an earlier entry
    assert [model.correction_at(sch, n) for n in (0, 9, 10, 19, 20, 29, 30, 99)] == [
        "full", "full", "none", "none", "full", "full", "trim", "trim"]
    with pytest.raises(ValueError, match="errorFieldCorrection must be one of"):
        model.correction_at(({"fromStep": 0, "coils": (0, 0, 0, 0), "errorFieldCorrection": "off"},), 0)
    # the run uses it: the loads of step n use step n's correction
    m = model.Model(written_inputs())
    out, _ = model.run(m, sch, [9, 10, 20, 30])
    assert out[0]["peakHeatFlux"] == model.run(m, model.ALL_OFF, [9])[0][0]["peakHeatFlux"]
    assert out[1]["peakHeatFlux"] != out[0]["peakHeatFlux"]
    assert out[1]["peakHeatFlux"][2] > out[0]["peakHeatFlux"][2] and out[1]["peakHeatFlux"][3] < out[0]["peakHeatFlux"][3]


def test_H5_uncorrected_golden_and_the_attached_validity():
    p = built()["model"]["parameters"]
    u1000, u1500, u3000 = (_golden("uncorrected-at-1s", n) for n in (1000, 1500, 3000))
    off1000, off3000 = _golden("coils-off", 1000), _golden("coils-off", 3000)
    # state 1000 is coils-off's (the correction of step 1000 first acts on the tiles of 1001), but its heat flux is
    # evaluated with step 1000's correction, as switch-at-1s does for the coils
    assert u1000["probesT"] == off1000["probesT"] and u1000["peakTileC"] == off1000["peakTileC"]
    assert u1000["peakHeatFlux"] != off1000["peakHeatFlux"]
    # power moved from D4 to D1-D3: D4 cools, the others heat; the total on the targets is unchanged
    assert u3000["peakTileC"][3] < off3000["peakTileC"][3]
    assert all(u3000["peakTileC"][k] > off3000["peakTileC"][k] for k in range(3))
    assert u3000["fRad"] == p["fRad"]["value"] and u1500["peakTileC"][3] > u3000["peakTileC"][3]
    # version 11: the coldest divertor (D4) detaches with no correction, every coil off and no seeding: its target
    # sits at T* and its upstream density falls. Version 12 (W7-X's wetted area): every divertor is detached, with or
    # without correction (the golden records the flags), each held at T* (below tTargetMin) by the detached closure
    m = model.Model(written_inputs())
    unc = model.uncorrected(m, built()["model"]["golden"]["scenarios"])
    assert unc["detachedOff"] == [True] * 4 and u3000["detached"] == [True] * 4
    assert unc["ttOff"][3] == m.fold_temperature() and unc["nUpOutOff"][3] < 0.75 * p["nSep"]["value"]
    assert min(unc["nUpOutOff"]) == unc["nUpOutOff"][3]  # the coldest divertor's upstream density falls furthest
    assert all(t == m.fold_temperature() < model.T_T_MIN for t in unc["ttOff"])
    assert unc["ttOff"][3] == pytest.approx(m.solve(3000, (0, 0, 0, 0), None, "none")["Tt"][3], rel=1e-12)
    assert unc["offFromOneSecond"] == u3000["peakTileC"]
    lim = built()["model"]["limitations"]
    assert "D4 with every coil off" in lim and "holds T_t at T* = 4.29 eV" in lim
    assert f"D4 {1000 * unc['ttOff'][3]:.2f} eV" in lim and f"D4 {1000 * unc['ttOnSeeded'][3]:.2f} eV" in lim
    assert "the n = 2 term puts the most power on D3, not on D2" in lim
    assert "with no correction every divertor is on the reduced detached closure, which holds T_t at T* = 4.29 eV by " \
           "design" in lim
    assert "outside the attached model (not clamped)" not in lim
    for phrase in ("never plate to plate", "1.8 MW", "χ⊥ reduces it", "ψ_2 is illustrative", "δ = 15° is an inference",
                   "per-discharge DC setting", "not part of the fast control loop", "upper/lower drift asymmetry",
                   "doi:10.1088/1741-4326/ae738e", "doi:10.1088/1361-6587/aae96b", "Plasma Phys. Control. Fusion 60 (2018) 124002"):
        assert phrase in lim, phrase
    urls = [s["url"] for s in built()["provenance"]["sources"]]
    assert "https://doi.org/10.1088/1741-4326/ae738e" in urls and "https://doi.org/10.1088/1361-6587/aae96b" in urls
    # the build's attached-validity guard stays on the operating point (full correction) and rejects bad parameters
    assert m.check_stability() > 0
    with pytest.raises(ValueError, match="must not be negative"):
        model.Model(written_inputs().with_params(shareKappa1=-0.1)).check_stability()


# ---- version 11 (D-052): the target closure with an ionisation cost, and detachment ----------------------------------
def _v10_target(p: dict, q_par: float, t_u: float) -> float:
    """Version 10's sheath relation, literally: c = 2 q_par/(gamma n_u keV T_u), T_t = m_i amu c^2/(2 keV)."""
    c = 2 * q_par / (p["sheathGamma"] * p["nSep"] * p["keV"] * t_u)
    return p["ionMass"] * p["amu"] * c * c / (2 * p["keV"])


def test_H4_no_ionisation_cost_reproduces_the_version_10_target_relation():
    inp = written_inputs().with_params(ionisationCost=0.0, recombinationEnergy=0.0)
    p = inp.params
    m = model.Model(inp)
    for q_par in (1e7, 3.7e8, 9.9e8):
        for t_u in (0.12, 0.2163, 0.25):
            t_t, detached = m.target_closure(q_par, t_u)
            assert not detached and t_t == pytest.approx(_v10_target(p, q_par, t_u), rel=1e-13)
    # the whole edge: version 10's joint loop, transcribed, and a plate fraction of exactly 1
    nu = p["conductionExponent"]
    for f in (p["fRad"], p["fRadMax"]):
        for coils in ((0, 0, 0, 0), (1, 1, 1, 1)):
            sol = m.solve(17, coils, f)
            assert sol["plateFraction"].tolist() == [1.0] * 4 and sol["detached"] == [False] * 4
            np.testing.assert_array_equal(sol["q_plate"], sol["q_t"])
            for k in range(4):
                load = m.power_shares(coils, f)[k] * sol["b"][k]
                q_t = load / p["wettedArea"]
                x = nu * q_t * p["MW"] / math.sin(p["incidence"]) * p["connectionLength"] / p["kappa0"]
                tu = x ** (1 / nu)
                for _ in range(int(p["twoPointIterations"])):
                    tt = _v10_target(p, q_t * p["MW"] / math.sin(p["incidence"]), tu)
                    tu = (tt ** nu + x) ** (1 / nu)
                    q_t = load / (p["wettedArea"] * (tu / p["widthRefTu"]) ** p["widthExponent"])
                    x = nu * q_t * p["MW"] / math.sin(p["incidence"]) * p["connectionLength"] / p["kappa0"]
                assert sol["Tt"][k] == pytest.approx(tt, rel=1e-12) and sol["Tu"][k] == pytest.approx(tu, rel=1e-12)
                assert sol["q_t"][k] == pytest.approx(q_t, rel=1e-12)


def test_H4_the_fold_is_at_E_over_gamma():
    p = written_inputs().params
    m = model.Model(written_inputs())
    t_star = p["ionisationCost"] / p["sheathGamma"]
    assert m.fold_temperature() == t_star and 1000 * t_star == pytest.approx(30 / 7, rel=1e-12)  # 4.2857 eV
    # F(T) = (gamma T + E)/sqrt(T) is the target balance's T_t dependence; its minimum is at T* = E/gamma, 2 sqrt(gamma E)
    ts = np.linspace(0.2 * t_star, 5 * t_star, 400001)
    F = (p["sheathGamma"] * ts + p["ionisationCost"]) / np.sqrt(ts)
    assert ts[np.argmin(F)] == pytest.approx(t_star, rel=1e-4)
    assert F.min() == pytest.approx(2 * math.sqrt(p["sheathGamma"] * p["ionisationCost"]), rel=1e-9)
    # every attached root lies above T*, every detached point exactly at it
    c0 = m.sound_speed_unit()
    for q_par in np.geomspace(1e6, 1e9, 41):
        t_t, detached = m.target_closure(float(q_par), 0.2)
        r = 2 * q_par / (p["nSep"] * p["keV"] * 0.2 * c0)
        assert detached == (r * r < 4 * p["sheathGamma"] * p["ionisationCost"])
        assert (t_t == t_star) if detached else (t_t >= t_star)


def test_H4_the_closure_is_continuous_across_the_fold():
    # version 12: at the operating point every divertor is detached already at f = 0, so this property of the closure is
    # tested at 20 MW (every divertor attached at fRad; the build's fold guard scans the load instead, check_fold)
    inp = written_inputs().with_params(Pheat=20.0)
    p = inp.params
    m = model.Model(inp)
    t_star = m.fold_temperature()
    assert model.rollover(model.Model(written_inputs()), 0) is None
    r_star = model.rollover(m, 0)  # the hottest divertor's fold, every coil off, steady
    assert 0.5 < r_star < 0.6
    below, above = m.solve(0, (0, 0, 0, 0), r_star), m.solve(0, (0, 0, 0, 0), r_star + 1e-9)
    assert below["detached"][0] is False and above["detached"][0] is True
    # T_t approaches T* as the square root of the distance to the fold: (T_t - T*)/sqrt(dr) is constant (a kink)
    ratios = []
    for dr in (1e-4, 1e-5, 1e-6, 1e-7):
        s = m.solve(0, (0, 0, 0, 0), r_star - dr)
        ratios.append((s["Tt"][0] - t_star) / math.sqrt(dr))
    assert max(ratios) / min(ratios) < 1.05 and 0.015 < ratios[-1] < 0.025  # ~19 eV per sqrt of radiated fraction
    # T_t, Gamma_t, the plate load and the conducted load are continuous; tiny steps make tiny changes
    for key in ("Tt", "Gamma", "q_plate", "q_t", "Tu", "nUpOut"):
        a, b = below[key][0], above[key][0]
        assert b == pytest.approx(a, rel=1e-4), key
    # sampled finely across the fold, no neighbour-to-neighbour jump beyond the square-root approach
    rs = r_star + 1e-6 * np.arange(-50, 51)
    tt = np.array([m.solve(0, (0, 0, 0, 0), float(r))["Tt"][0] for r in rs])
    g = np.array([m.solve(0, (0, 0, 0, 0), float(r))["Gamma"][0] for r in rs])
    assert np.max(np.abs(np.diff(tt))) < 0.025 * math.sqrt(1e-6) * 1.5
    assert np.max(np.abs(np.diff(g))) / g.max() < 5e-3  # ~2e-3 at the step over the fold (sqrt approach)
    # the plate fraction is exactly (gamma T* + E_rec)/(2 E_ion) once detached
    assert above["plateFraction"][0] == pytest.approx((p["ionisationCost"] + p["recombinationEnergy"])
                                                      / (2 * p["ionisationCost"]), rel=1e-12)


def test_H4_power_accounting_plate_plus_ionisation_minus_recombination_is_conducted():
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    for correction in ("full", "none"):
        for f in (p["fRad"], 0.5, p["fRadMax"], 0.85):
            for coils in ((0, 0, 0, 0), (1, 1, 1, 1)):
                sol = m.solve(31, coils, f, correction)
                assert all(0 < v < 1 for v in sol["plateFraction"])
                # the strip deposits each divertor's plate power: P_k times its plate fraction
                Q = m.strip_loads(sol["q_plate"], sol["a"], sol["b"], sol["w"])
                area_per_rad = p["wettedArea"] / (math.sqrt(TAU) * p["sigmaTheta"])
                # (a grid sum of the Gaussian: up to ~4e-4 off its integral for the narrowest strip, D1 with no
                # correction, where the hottest edge has the narrowest footprint)
                np.testing.assert_allclose(Q.sum(axis=1) * m.dtheta * area_per_rad,
                                           m.power_shares(coils, f, correction) * sol["plateFraction"], rtol=5e-4)
    # the tiles get the plate load: the step's loads are heat_flux_loads, built from q_plate
    st = m.initial_state()
    sol = m.solve(0, (0, 0, 0, 0), p["fRad"])
    np.testing.assert_array_equal(m.heat_flux_loads(st, (0, 0, 0, 0)),
                                  m.strip_loads(sol["q_plate"], sol["a"], sol["b"], sol["w"]))


def test_H4_every_coil_on_and_seeded_detaches_every_divertor():
    reg = model.regime(model.Model(written_inputs()), built()["model"]["golden"]["scenarios"])
    p = written_inputs().params
    assert reg["seededDetached"] == [True, True, True, True]
    assert reg["seededTt"] == [model.Model(written_inputs()).fold_temperature()] * 4
    assert all(0.2 * p["nSep"] < n < 0.35 * p["nSep"] for n in reg["seededNUpOut"])  # version 12: 0.23-0.29 n_u
    assert reg["coldTt"] == pytest.approx(0.030 / 7, rel=1e-12)
    # version 12 (W7-X's wetted area): every divertor of every golden checkpoint is detached, seeded or not
    for sc in built()["model"]["golden"]["scenarios"]:
        assert all(c["detached"] == [True] * 4 for c in sc["checkpoints"]), sc["id"]
    lim = built()["model"]["limitations"]
    assert "D1, D2, D3, D4 are detached (target temperature held at 4.29 eV" in lim


def test_H5_regime_checks_version_11():
    """MODEL.md "Operating point" with the version 11 closure, as redefined by version 12 (D-053): the three
    requirements hold (not retuned); coils off no divertor passes the limit, and every one is detached."""
    lim = built()["model"]["parameters"]["tileLimit"]["value"]
    reg = model.regime(model.Model(written_inputs()), built()["model"]["golden"]["scenarios"])
    assert reg["ok"] is True
    assert [v > lim for v in reg["off"]] == [False] * 4 and reg["offDetached"] == [True] * 4
    assert all(o < f for o, f in zip(reg["on"], reg["off"], strict=True))
    assert all(v < lim for v in reg["seeded"])


_EV = re.compile(r"\d+(?:[.,]\d+)?\s*(?:[–-]\s*\d+(?:[.,]\d+)?\s*)?eV")
_TARGET_T = re.compile(r"target temperature|T_t\b|T_e,div|T_e,t\b|divertor temperature", re.IGNORECASE)
_MEASURED = re.compile(r"measur|observ|experiment", re.IGNORECASE)


def _measured_target_temperatures(doc) -> list[str]:
    """Every sentence (split at . and ;) of the strings in doc (the bulky grids skipped) that names W7-X, a measurement
    and a target temperature together with an eV value."""
    def strings(x):
        if isinstance(x, str):
            yield x
        elif isinstance(x, dict):
            for k, v in x.items():
                if k not in ("surfaces", "fieldLines", "grid"):
                    yield from strings(v)
        elif isinstance(x, list):
            for v in x:
                yield from strings(v)
    return [sent for t in strings(doc) for sent in re.split(r"(?<=[.;])\s+", t)
            if "W7-X" in sent and _MEASURED.search(sent) and _TARGET_T.search(sent) and _EV.search(sent)]


def test_H5_detachment_scan_and_fixtures_claimed_against_computed():
    """Version 11 (D-052) fixtures at the version-12 operating point (D-053): every divertor is detached already at
    f = 0, so the four scan fixtures have no attached reference and are not computable (never shown as a match, no
    ratio between two detached states); the anchor discharge, attached on W7-X, is a stated mismatch."""
    m = model.Model(written_inputs())
    p = written_inputs().params
    off = (0, 0, 0, 0)
    scan = model.detachment_scan(m)
    assert scan["hottest"] == 0 and [r["r"] for r in scan["rows"]] == list(model.DETACHMENT_SCAN)
    # every divertor detached at every f, from f = 0 on: no fold, no onset, no total-flux peak, nothing compared
    assert not model.attached_reference(m) and scan["attachedReference"] is False
    for f in (0.0, 0.1, 0.2, 0.3):
        for correction in ("full", "none"):
            assert m.solve(0, off, f, correction)["detached"] == [True] * 4, (f, correction)
    assert all(r["detached"] and r["nDetached"] == 4 and r["Tt"] == m.fold_temperature() for r in scan["rows"])
    assert scan["rollover"] == [None] * 4 and scan["onset"] is None
    assert scan["totalPeak"] is None and scan["hotPeakDrop"] is None and "peak" not in scan["points"]
    assert all(v is None for v in scan["computed"].values())
    # detached, the ion flux is q_par/(2 E_ion e): it falls with the conducted power, and the upstream density with it
    rows = {r["r"]: r for r in scan["rows"]}
    q_par = rows[0.8]["qConducted"] * p["MW"] / math.sin(p["incidence"])
    assert rows[0.8]["gamma"] == pytest.approx(q_par / (2 * p["ionisationCost"] * p["keV"]), rel=1e-12)
    g = [r["gamma"] for r in scan["rows"]]
    assert all(np.diff(g) < 0) and all(np.diff([r["nUpOut"] for r in scan["rows"]]) < 0)
    # the total target particle flux, integrated over the footprints (sum_k Gamma_k sin(alpha) A_wet w_k / b_k)
    for r in (0.35, 0.56, 0.85):
        sol = m.solve(0, off, r)
        want = float(np.sum(sol["Gamma"] * math.sin(p["incidence"]) * p["wettedArea"] * sol["w"] / sol["b"]))
        assert model.total_flux(m, r) == pytest.approx(want, rel=1e-12)
    # the total radiated fraction adds the ionisation and excitation loss the model's f excludes
    for key, pt in scan["points"].items():
        sol = m.solve(0, off, pt["r"])
        shares = m.power_shares(off, pt["r"])
        p_bar = float((shares * sol["plateFraction"]).sum() / shares.sum())
        assert pt["totalRadiated"] == pytest.approx(pt["r"] + (1 - pt["r"]) * (1 - p_bar), rel=1e-12), key
        assert pt["r"] < pt["totalRadiated"] < 1
    fx = {f["id"]: f for f in built()["model"]["detachmentFixtures"]}
    assert list(fx) == ["rollover-frad", "peak-heat-flux-reduction-085", "ion-flux-ratio-085", "ion-flux-drop-peak-to-09",
                        "anchor-attached"]
    # the claims as the papers state them (unchanged ids and claims)
    assert [fx[i]["claimed"] for i in fx] == [0.5, 10.0, 0.3, 3.0, "attached"]
    assert [fx[i]["comparison"] for i in fx] == ["equal", "atLeast", "equal", "range", "state"]
    assert fx["ion-flux-drop-peak-to-09"]["claimedMax"] == 5.0
    assert all("claimedMax" not in fx[i] for i in ("rollover-frad", "peak-heat-flux-reduction-085", "ion-flux-ratio-085",
                                                    "anchor-attached"))
    assert [fx[i]["printedDecimals"] for i in fx] == [2, 0, 2, 0, 0]
    for i in list(fx)[:4]:
        f = fx[i]
        assert f["status"] == "notComputable" and f["computed"] is None and f["matches"] is None, i
        assert f["reason"] == model.no_attached_reference(p)
        assert "excludes the hydrogen ionisation and excitation loss" in f["description"]
    # the model's f and W7-X's bolometric f_rad are kept apart: at f = 0, detached, the total radiated fraction is
    # 1 - (E_ion + E_rec)/(2 E_ion) = 0.2733 (computed from the parameters, written at 2 decimals)
    assert model.no_attached_reference(p) == (
        "every divertor is already detached at the model's f = 0 at this operating point (a total radiated fraction of "
        "about 0.27), so there is no attached reference; W7-X stays attached up to a bolometric f_rad ≈ 0.5")
    assert 1 - (p["ionisationCost"] + p["recombinationEnergy"]) / (2 * p["ionisationCost"]) == pytest.approx(0.2733,
                                                                                                         abs=1e-4)
    assert scan["points"]["0.35"]["totalRadiated"] > 0.35  # the same accounting as the scan's total radiated fraction
    # the anchor: W7-X #20180814.024 attached at P_div ≈ 4.5 MW; the model at P_div 4.5 MW (P_heat 4.5/(1 - fRad)),
    # coils off, full correction, f = fRad, is detached: a stated mismatch with its reason (Feng et al. 2021)
    anchor = fx["anchor-attached"]
    state = model.anchor_state(m)
    assert state["Pheat"] == pytest.approx(4.5 / (1 - p["fRad"]), rel=1e-15) and state["detached"] == [True] * 4
    assert anchor["status"] == "computed" and anchor["computed"] == "detached" == state["state"]
    assert anchor["matches"] is False and "Feng et al. 2021" in anchor["reason"]
    assert "#20180814.024" in anchor["description"] and "arXiv:2001.02067" in anchor["source"]
    assert model.fixture_matches("attached", "attached", None, "state", 0) is True
    assert model.fixture_matches("detached", "attached", None, "state", 0) is False
    assert model.fixture_matches(9.99, 10.0, None, "atLeast", 0) is False
    assert model.fixture_matches(5.01, 3.0, 5.0, "range", 0) is False
    with pytest.raises(ValueError, match="unknown comparison"):
        model.fixture_matches(1.0, 1.0, None, "range", 0)
    # no measured W7-X target temperature is quoted anywhere (none was found in the sources): no sentence of any artifact
    # text pairs W7-X, a measurement word and a target temperature with an eV value
    text = json.dumps(built()["model"], ensure_ascii=False)
    assert "20–40 eV" not in text and "20-40 eV" not in text
    assert _measured_target_temperatures(built()) == []
    assert _measured_target_temperatures({"x": ["The model holds T* = 4.29 eV.",
                                                "W7-X measured target temperatures of 20–40 eV; the model differs."]}) == [
        "W7-X measured target temperatures of 20–40 eV;"]  # the check finds a planted claim
    lim = built()["model"]["limitations"]
    for phrase in ("rollover-frad: claimed 0.5, not computable", "peak-heat-flux-reduction-085: claimed ≥ 10, not computable",
                   "ion-flux-ratio-085: claimed 0.3, not computable", "ion-flux-drop-peak-to-09: claimed 3–5, not computable",
                   "anchor-attached: claimed attached, computed detached (does not match)", "nothing is tuned to them",
                   "No ratio between two detached states is formed", "no momentum-loss factor was added",
                   "every divertor is attached only above P_heat ≈ 15.3 MW (no correction: ≈ 28.8 MW)",
                   "assumes a fixed density", "λ_q ∝ √n", "the total radiated fraction f + (1 − f)(1 − p̄)",
                   "rollover D1 none, D2 none, D3 none, D4 none"):
        assert phrase in lim, phrase
    assert "(matches)" not in lim.split("Fixtures (claimed as the papers state them")[1].split("Error field")[0]
    details = built()["provenance"]["verification"]["details"]
    assert "(0 of 1 computable match, 1 not; 4 not computable)" in details
    # The computed path where an attached reference exists, checked independently (version 11's checks) at 20 MW, where
    # every divertor is attached at fRad. This exercises the code; these are NOT fixture results of the model at its
    # operating point, and no number here is reported as one.
    hot = model.Model(written_inputs().with_params(Pheat=20.0))
    hot_scan = model.detachment_scan(hot)
    assert hot_scan["attachedReference"] is True and all(r is not None for r in hot_scan["rollover"])
    assert hot_scan["onset"] == min(hot_scan["rollover"])
    hot_rows = {r["r"]: r for r in hot_scan["rows"]}
    # the hottest divertor's ion flux rises while attached and falls once detached, peaking at its fold in f
    g = [r["gamma"] for r in hot_scan["rows"]]
    i_peak = int(np.argmax(g))
    assert 0 < i_peak < len(g) - 1
    assert all(np.diff(g[: i_peak + 1]) > 0) and all(np.diff(g[i_peak:]) < 0)
    k_hot = hot_scan["hottest"]
    assert hot_scan["rows"][i_peak - 1]["r"] < hot_scan["rollover"][k_hot] < hot_scan["rows"][i_peak + 1]["r"]
    # the total-flux peak against an independent grid (within one grid step, and at least the grid's maximum)
    r_peak = hot_scan["totalPeak"]["r"]
    grid = np.arange(0.30, 0.95, 0.0025)
    tot = np.array([model.total_flux(hot, float(r)) for r in grid])
    assert model.total_flux(hot, r_peak) >= tot.max()
    assert abs(r_peak - grid[int(np.argmax(tot))]) <= 0.0025
    assert r_peak == pytest.approx(hot_scan["rollover"][k_hot], abs=1e-3)  # where the hottest divertors fold
    # each compared quantity from the edge solution directly
    hc = hot_scan["computed"]
    q35 = hot.solve(0, off, 0.35)["q_plate"][k_hot]
    assert hc["peak-heat-flux-reduction-085"] == pytest.approx(q35 / hot_rows[0.85]["qPlate"], rel=1e-12)
    assert hc["ion-flux-ratio-085"] == pytest.approx(hot_rows[0.85]["gamma"] / hot.solve(0, off, 0.35)["Gamma"][k_hot],
                                                     rel=1e-12)
    assert hc["ion-flux-drop-peak-to-09"] == pytest.approx(
        model.total_flux(hot, r_peak) / model.total_flux(hot, 0.9), rel=1e-12)
    # the width cancels in the total flux, which follows the conducted power: (1 - r_peak)/(1 - 0.9) to ~1 %
    assert hc["ion-flux-drop-peak-to-09"] == pytest.approx((1 - r_peak) / 0.1, rel=0.01)
    for f in model.detachment_fixtures(hot, hot_scan)[:4]:
        assert f["status"] == "computed" and "reason" not in f and f["computed"] == hc[f["id"]]


# ---- version 12 (D-053): W7-X's measured wetted area ----------------------------------------------------------------
def test_H20_version_12_wetted_area_is_measured_and_its_consequences_are_shown():
    """H20 (D-053, MODEL.md version 12): the wetted area is W7-X's measured one (machine-wide A_wet = P_div/q_peak =
    1.5 m², Jakubowski et al. 2021), derived by its definition with T_lambda re-derived, not tuned; at the operating
    point no tile nears the limit and every divertor is detached (T_t held at T*); the power envelope (powerAtLimit,
    attachedAbove, heating capability) is reported; the spec's measured numbers reproduce. Amended by version 14 (D-056):
    P_heat 7 MW, so T_lambda and Tcore0 are re-derived (wettedArea's last digit moves) and every measured number below
    is the version-14 one (the version-12 values at 7.5 MW, superseded, are kept in the comments)."""
    a = built()
    inp = written_inputs()
    p = inp.params
    m = model.Model(inp)
    # the parameters: sourced and re-derived by their definitions (7 significant figures), nothing tuned
    # version 12 (superseded): (0.4865109, 0.1374099, 3.538761, 300.0, 7.5)
    assert (p["wettedArea"], p["widthRefTu"], p["Tcore0"], p["kRef"], p["Pheat"]) == (0.4865108, 0.1347278, 3.44288,
                                                                                        300.0, 7.0)
    area, t_lambda = model.derive_wetted_area(inp)
    assert float(f"{area:.7g}") == p["wettedArea"] and float(f"{t_lambda:.7g}") == p["widthRefTu"]
    assert float(f"{m.confinement()['axisT']:.7g}") == p["Tcore0"]
    assert m.machine_wetted_area() == pytest.approx(model.MACHINE_WETTED_AREA, rel=model.MACHINE_WETTED_AREA_TOLERANCE)
    assert m.power_shares().sum() == pytest.approx(4.9, rel=1e-12)  # P_div >= 4 MW, so the saturated 1.5 m² applies
    # the build refuses a wetted area that does not give the machine-wide 1.5 m²
    class OtherArea(model.Model):
        def machine_wetted_area(self):
            return 1.3

    with pytest.raises(ValueError, match="machine-wide A_wet of 1.3 m², not 1.5 m²"):
        OtherArea(inp).check_stability()
    assert m.check_stability() == pytest.approx(0.4448, abs=5e-5) and "here 0.4448" in a["model"]["discretization"]
    # the spec's measured numbers: coils off, every coil on, seeded (step 3000, full correction), uncorrected from 0
    reg = model.regime(m, a["model"]["golden"]["scenarios"])
    # version 12 at 7.5 MW (superseded): off 205.6/161.1/158.6/204.0, on 201.2/159.2/156.7/199.7, seeded
    # 100.3/83.2/82.2/99.7, uncorrected 245.1/193.8/222.6/77.0
    assert [round(v, 1) for v in reg["off"]] == [193.3, 152.0, 149.7, 191.8]
    assert [round(v, 1) for v in reg["on"]] == [189.2, 150.3, 148.0, 187.8]
    assert [round(v, 1) for v in reg["seeded"]] == [95.5, 79.6, 78.6, 94.9]
    unc = model.uncorrected(m, a["model"]["golden"]["scenarios"])
    assert [round(v, 1) for v in unc["offFromZero"]] == [229.9, 182.3, 209.1, 73.8]
    assert reg["ok"] is True and reg["machineWettedArea"] == m.machine_wetted_area()
    # every divertor detached, T_t held at T* (below tTargetMin) by the detached closure, at f 0-0.3, full and none
    for f in (0.0, 0.1, 0.2, 0.3):
        for correction in ("full", "none"):
            sol = m.solve(3000, (0, 0, 0, 0), f, correction)
            assert sol["detached"] == [True] * 4 and np.all(sol["Tt"] == m.fold_temperature())
    assert m.fold_temperature() < p["tTargetMin"]
    assert [model.rollover(m, k) for k in range(4)] == [None] * 4
    # the build's fold guard still crosses a real fold (in load): about 1.8 times the hottest coils-off load (version 12
    # at 7.5 MW: about 1.7)
    load = float(m.power_shares()[0] * m.solve(0, (0, 0, 0, 0))["b"][0])
    assert 1.7 < m.fold_load(0) / load < 1.9
    # the power envelope (reported, not required; the build only): the hottest coils-off tile reaches the limit at
    # ≈ 17.9 MW (full) and ≈ 15.8 MW (none) after 10 s; every divertor is attached above ≈ 15.3 / 28.8 MW (version 12:
    # 18.3 / 16.2 and 15.7 / 29.6 MW; the envelope moves because T_lambda is re-derived at 7 MW)
    lim = a["model"]["limitations"]
    for phrase in ("214 °C at 7.5 MW and 1070 °C at 17 MW with full correction",
                   "256 °C at 7.5 MW and 1417 °C at 17 MW with none",
                   "P_heat ≈ 17.9 MW with full correction and ≈ 15.8 MW with none",
                   "the uncorrected value is 15.8 MW against a capability of about 16–16.3 MW",
                   "12 halvings of 5–40 MW", "8.5 + 7 + 0.8 ≈ 16.3, given as about 16 MW",
                   "sum of system figures, not a published total", "not a pass/fail", "hot spots",
                   "every divertor is on the reduced detached closure, which holds T_t at T* = 4.29 eV by design",
                   "\"outside the attached model\" marks only an attached divertor below tTargetMin; there is none",
                   "attached only above P_heat ≈ 15.3 MW (no correction: ≈ 28.8 MW)", "A_wet = 0.4865108 m²",
                   "machine-wide A_wet = P_div/q_peak is 1.5000 m²", "0.6 has no physical basis"):
        assert phrase in lim, phrase
    # the bisected powers really bracket the limit at step 10000 (one batched run), and the batched tile run equals the
    # full model run bit for bit
    t = model.hottest_tiles(m, [(17.8815 - 0.01, "full"), (17.8815 + 0.01, "full"), (15.8136 - 0.01, "none"),
                                (15.8136 + 0.01, "none")])
    assert t[0] < p["tileLimit"] <= t[1] and t[2] < p["tileLimit"] <= t[3]
    cases = [(11.0, "none"), (7.5, "full"), (19.0, "full"), (14.0, "none")]  # stacked, both corrections
    assert model.hottest_tiles(m, cases, 400) == [
        max(model.run(model.Model(inp.with_params(Pheat=ph)), model.correction_schedule(c), [400])[0][0]["peakTileC"])
        for ph, c in cases]
    assert model.attached_above(m, "full") == pytest.approx(15.35, abs=0.005)  # version 12: 15.73
    urls = [src["url"] for src in a["provenance"]["sources"]]
    assert "https://doi.org/10.1088/1741-4326/ac1b68" in urls and "https://arxiv.org/abs/2001.02067" in urls
    assert (model.POWER_RANGE, model.POWER_BISECTIONS, model.LIMIT_STEP) == ((5.0, 40.0), 12, 10000)
    assert (model.HEATING_CAPABILITY_MW, model.ATTACH_RANGE, model.ATTACH_BISECTIONS) == (16.0, (1.0, 60.0), 30)


# ---- version 14 (D-056, ratings corrected by D-057): the toroidal-current strike-line shift and the control coils ----
@lru_cache(maxsize=1)
def event_record() -> dict:
    return built()["model"]["event"]


def _p() -> dict:
    return written_inputs().params


def test_H21_version_14_parameters_are_sourced_or_labelled_estimates():
    """H21: every version-14 parameter carries its source (D-056's sources and DOIs) or is labelled an estimate with its
    basis; P_heat is the scenario's 7 MW; the sweepAmplitude record is corrected and the sweep is not the protection."""
    params = built()["model"]["parameters"]
    d = {k: v["description"] for k, v in params.items()}
    assert params["Pheat"]["value"] == 7.0 and "Geiger et al., IAEA FEC 2010 THC/P2-02" in d["Pheat"]
    for key in ("currentInf", "currentTau"):
        assert "Geiger et al., IAEA FEC 2010 THC/P2-02" in d[key], key
    for key in ("strikeAt43", "strikeShift", "currentWindowStart"):
        assert "doi:10.1088/1741-4326/ab18d1" in d[key], key
    assert "Hölbe et al., WPS1-PR(16)16074" in d["currentWindowStart"]
    assert "Śleczka et al., EPS 2018 P2.1020" in d["coilShift"] and "7 cm" in d["coilShift"]
    assert "20 cm" in d["coilShiftHigh"]
    assert "doi:10.1088/1741-4326/acaf0e" in d["footprintWidth"] and "10 cm" in d["footprintWidth"]
    for key in ("ratingEdge", "ratingTopEnd", "ratingMain", "elementLength", "edgeTileLength"):
        assert "Boscary et al., WPS1-CP(16)16491" in d[key], key
    assert "Hölbe et al., WPS1-PR(16)16074" in d["qualificationEdge"] and "Not used for pass/fail" in d["qualificationEdge"]
    # D-057: the end tile's top surface is rated 5 MW/m² (Boscary §3); the 2 MW/m² is the side facing the gap
    assert "designed to withstand a heat flux of 5 MW/m²" in d["ratingEdge"] and "§3" in d["ratingEdge"]
    assert "pure.mpg.de item 2142866" in d["ratingEdge"] and "mainly radiation and neutral particles" in d["ratingEdge"]
    assert "D-057" in d["ratingEdge"] and "BELOW the design value" in d["qualificationEdge"]
    assert "ESTIMATE" in d["ratingTopEnd"] and "2 MW" not in d["ratingTopEnd"]
    assert "2500 A" in d["coilCurrentMax"] and "Füllenbach" in d["coilCurrentMax"]
    # estimates are labelled, with their basis
    assert "ESTIMATE" in d["edgeTileLength"] and "594 mm / 23" in d["edgeTileLength"]
    assert "ESTIMATE" in d["coilRampRate"] and "625 A" in d["coilRampRate"] and "79 kA/s" in d["coilRampRate"]
    assert "an estimate" in d["strikeShift"] and "an estimate" in d["coilShift"]
    assert "not tuned" in d["loopMargin"] and "fixed before the event was run" in d["loopHorizon"]
    # values as D-056 states them
    p = _p()
    assert (p["currentInf"], p["currentTau"], p["currentWindowStart"]) == (43.0, 40.0, 22.0)
    assert (p["strikeAt43"], p["strikeShift"], p["coilShift"], p["footprintWidth"]) == (0.05, 0.0027, 0.117, 0.1)
    assert (p["strikeAt43Low"], p["strikeAt43High"], p["strikeShiftLow"], p["strikeShiftHigh"], p["coilShiftHigh"]) == (
        0.03, 0.07, 0.0014, 0.004, 0.17)
    assert p["edgeTileLength"] == pytest.approx(0.594 / 23, rel=1e-6)
    assert (p["ratingEdge"], p["ratingTopEnd"], p["ratingMain"], p["qualificationEdge"], p["coilCurrentMax"]) == (
        5.0, 5.0, 10.0, 3.0, 2.5)
    # the sweep: corrected record, not the protection
    assert "NOT the measurement" in d["sweepAmplitude"] and "14 cm peak to peak" in d["sweepAmplitude"]
    assert "NOT the protection" in d["sweepAmplitude"] and "up to 20 cm" in d["sweepAmplitude"]


def test_H22_the_target_footprint_conserves_power_and_gives_zone_peaks_and_the_gap_fraction():
    """H22: on the target coordinate s the footprint is a Gaussian of integral width λ_int whose peak is the v12 plate
    load; over L_wet,k = A_wet w_k/(b_k λ_int) it carries exactly the divertor's plate power, split exactly between the
    gap (s < 0), the element and beyond it; each zone takes the Gaussian at its nearest point (the grid agrees)."""
    p, m, ev = _p(), model.Model(written_inputs()), event_record()
    sig = event.sigma_s(p)
    assert sig == pytest.approx(0.1 / math.sqrt(2 * math.pi), rel=1e-12) and ev["footprint"]["sigma"] == pytest.approx(sig)
    sol = m.solve(0, (0, 0, 0, 0), p["fRad"])
    plate_power = m.power_shares((0, 0, 0, 0), p["fRad"]) * sol["plateFraction"]
    for k in range(4):
        q = float(sol["q_plate"][k])
        assert ev["footprint"]["platePeak"][k] == pytest.approx(q, rel=2e-6)
        lw = event.wetted_length(p, float(sol["b"][k]), float(sol["w"][k]))
        assert q * p["footprintWidth"] * lw == pytest.approx(plate_power[k], rel=1e-12)  # power conserved
        for s_k in (-0.06, -0.0067, 0.0, 0.013, 0.05, 0.3, 0.58):
            fr = event.fractions(p, s_k)
            assert float(fr["gap"] + fr["target"] + fr["beyond"]) == pytest.approx(1.0, abs=1e-15)
            # numerical integral of the footprint over the element equals the target fraction of the power
            fine = np.linspace(0.0, p["elementLength"], 200001)
            on = np.trapezoid(event.footprint(p, q, s_k, fine), fine) * lw
            assert on == pytest.approx(float(fr["target"]) * plate_power[k], rel=1e-6, abs=1e-12)
    assert ev["footprint"]["wettedLengthRef"] == pytest.approx(p["wettedArea"] / p["footprintWidth"], rel=1e-6)
    # the zones and the grid (13 cells per tile, the zone edges are nodes)
    grid = event.target_grid(p)
    assert len(grid) == 300 and grid[0] == 0 and grid[-1] == pytest.approx(0.594)
    assert grid[13] == pytest.approx(p["edgeTileLength"], rel=1e-6) and grid[26] == pytest.approx(2 * p["edgeTileLength"], rel=1e-6)
    assert [z["id"] for z in ev["zones"]] == ["edge", "topEnd", "main"] and [z["rating"] for z in ev["zones"]] == [5, 5, 10]
    assert [z["label"] for z in ev["zones"]] == ["end tile", "top-end tile", "main area"]  # D-057: "edge tile" renamed
    for s_k in (-0.02, 0.01, 0.04, 0.2):
        peaks = event.zone_peaks(p, 2.0, s_k)
        prof = event.footprint(p, 2.0, s_k, grid)
        for z, (a, b) in enumerate(event.zone_bounds(p)):
            inside = (grid >= a - 1e-8) & (grid <= b + 1e-8)  # edges are nodes to the 7 written figures
            assert prof[inside].max() <= peaks[z] * (1 + 1e-6) and prof[inside].max() == pytest.approx(peaks[z], rel=2e-3)
    # the gap fraction: half the power when the strike line sits on the gap edge
    assert float(event.fractions(p, 0.0)["gap"]) == pytest.approx(0.5, abs=1e-15)


def test_H23_the_toroidal_current_moves_the_strike_line_towards_the_gap():
    """H23: I_tor(t) = I_∞(1 − exp(−t/τ)), the window starts at 22 kA (t_0 ≈ 28.7 s), the run ends at 5τ; s_k = s_43 −
    k_I(I_∞ − I_tor) − k_cc I_cc: below 43 kA the strike line is closer to the gap, positive I_cc moves it towards the
    gap and negative I_cc away from it (Śleczka 2018, Gao 2023)."""
    p, ev = _p(), event_record()
    t0 = event.window_start(p)
    assert float(event.current(p, t0)) == pytest.approx(22.0, rel=1e-12) and t0 == pytest.approx(28.667, abs=1e-3)
    assert ev["scenario"]["t0"] == pytest.approx(t0) and ev["scenario"]["tEnd"] == 200.0
    assert ev["scenario"]["itorEnd"] == pytest.approx(43 * (1 - math.exp(-5)), rel=1e-6)
    band = event.midpoint_band(p)
    assert float(event.strike_position(p, band, 43.0)) == pytest.approx(0.05)
    assert float(event.strike_position(p, band, 22.0)) == pytest.approx(0.05 - 0.0027 * 21)  # -6.7 mm: in the gap
    assert float(event.strike_position(p, band, 43.0, -1.0)) == pytest.approx(0.05 + 0.117)
    assert float(event.strike_position(p, band, 43.0, 0.6)) < 0.05
    times, i0 = event.time_grid(p)
    assert times[i0] == pytest.approx(t0) and times[0] >= 0 and times[-1] <= 200.0 + 1e-9


def test_H24_coils_off_no_zone_is_over_its_rating():
    """H24 (reported, D-057): with every coil off, from the window start, the event is computed and NO zone exceeds its
    rating: the hottest end tile (D1) peaks at ≈ 0.47 of 5 MW/m² (plate peak ≈ 2.37 MW/m²). Reported: per zone the
    max load/rating, the 43 kA end state, the run end, and the gap fraction."""
    ev = event_record()
    off = ev["midpoint"]["coilsOff"]
    assert ev["required"]["coilsOffOverRating"] is False and off["anyOverRating"] is False
    assert all(o[z] is None for o in off["overRating"] for z in ("edge", "topEnd", "main"))
    q = ev["footprint"]["platePeak"]
    assert q[0] == pytest.approx(2.374, abs=5e-4)
    assert off["maxLoadRatio"][0]["edge"] == pytest.approx(0.4748, abs=5e-5)
    assert off["maxLoadRatio"][0]["edge"] == pytest.approx(q[0] / 5.0, rel=1e-6)  # the peak sits on the end tile
    assert max(max(d.values()) for d in off["maxLoadRatio"]) == pytest.approx(0.4748, abs=5e-5)
    assert [round(d["edge"], 3) for d in off["maxLoadRatio"]] == [0.475, 0.359, 0.353, 0.471]
    assert off["end43"]["overRating"] is False and off["end43"]["loadRatio"][0]["edge"] == pytest.approx(0.395, abs=5e-4)
    assert off["gapFraction"]["atStart"] == pytest.approx(0.567, abs=5e-4)
    assert [r["itor"] for r in off["summary"]] == [22, 27, 32, 37, 42]
    # the coils-off run is just the closed form at each I_tor
    p = _p()
    qa = np.array(q)
    st = event.steady(p, event.midpoint_band(p), qa, 27.0)
    assert off["summary"][1]["loadRatio"][0]["edge"] == pytest.approx(float(st["ratio"][0, 0]), rel=2e-6)


def test_H25_the_loop_keeps_every_zone_within_rating_with_the_coils():
    """H25 (reported, D-057): at the model's load every zone is within the loop's margin, so the loop never energises
    a coil and its loads equal the coils-off ones. The loop itself is still checked on labelled synthetic loads: it
    commands negative I_cc (rate limited, capped at 2.5 kA) just enough to keep every zone within the margin, releases
    when the forecast clears, and hands over to seeding only when the coils at the cap cannot hold."""
    p, ev = _p(), event_record()
    lp = ev["midpoint"]["loop"]
    off = ev["midpoint"]["coilsOff"]
    assert ev["required"]["loopWithinRating"] is True and lp["withinRating"] is True and ev["required"]["pass"] is True
    assert lp["iccMin"] == 0.0 and all(d["iccMin"] == 0.0 for d in lp["perDivertor"])  # never energised
    assert lp["timeAtCap"] == 0 and lp["seedingUsed"] is False and lp["timeOverRating"] == 0
    assert [d["maxLoadRatio"] for d in lp["perDivertor"]] == off["maxLoadRatio"]
    assert ev["midpoint"]["series"]["edgeRatioLoop"] == ev["midpoint"]["series"]["edgeRatioOff"]
    q_of_f = event.plate_peaks(model.Model(written_inputs()))
    assert not event.run_event(p, event.midpoint_band(p), q_of_f, loop=True)["seeding"].any()
    # synthetic load (labelled; not the scenario): 4.8 MW/m² on every divertor exceeds 0.9 x 5 MW/m² on the end tiles
    synth = lambda f: np.full(4, 4.8 * (1 - f) / (1 - p["fRad"]))  # noqa: E731
    run = event.run_event(p, event.midpoint_band(p), synth, loop=True)
    assert np.all(np.abs(np.diff(run["icc"], axis=1)) <= p["coilRampRate"] * p["eventStep"] + 1e-12)
    assert np.all(run["icc"] <= 0) and np.all(run["icc"] >= -p["coilCurrentMax"]) and run["icc"].min() < 0
    assert np.all(run["loads"] / run["ratings"] <= p["loopMargin"] + 1e-9)
    assert float((run["loads"] / run["ratings"]).max()) == pytest.approx(p["loopMargin"], abs=1e-9)  # just enough
    # release when the forecast clears (s_43 7 cm, k_I 0.14 cm/kA: the strike line leaves the forbidden band)
    c = event.case(p, {"s43": 0.07, "kI": 0.0014, "kcc": 0.117}, synth)
    d1 = c["loop"]["perDivertor"][0]
    assert d1["iccMin"] < 0 and d1["releasedAt"] is not None and d1["iccAtEnd"] == 0.0
    # the reference command never puts the strike line into a forbidden zone now when the cap could avoid it
    bad = event.forbidden_intervals(p, 4.8)
    assert bad and event.forbidden_intervals(p, 2.374) == []  # the model's load forbids nothing
    s0w = np.linspace(-0.04, -0.02, 50)
    target, short = event.command(p, 4.8, s0w, 0.117)
    s_now = s0w[0] - 0.117 * target
    assert not short and not any(lo + 1e-12 < s_now < hi - 1e-12 for lo, hi in bad)
    # stress test (labelled; not the scenario): an unseeded peak of 12 MW/m² that the main area (10 MW/m²) cannot take
    # at any coil current -> the seeding backup is requested throughout (decided on the unseeded load, so it does not
    # chatter), f follows it to fRadMax, and coils plus seeding hold every zone within the margin
    stress = lambda f: np.full(4, 12.0 * (1 - f) / (1 - p["fRad"]))  # noqa: E731
    sr = event.run_event(p, event.midpoint_band(p), stress, loop=True)
    assert sr["seeding"].all() and sr["f"][0] == pytest.approx(p["fRadMax"], abs=1e-9)
    assert np.all(sr["loads"] / sr["ratings"] <= p["loopMargin"] + 1e-9)
    assert event.command(p, 12.0, np.array([0.0]), 0.117) == (-p["coilCurrentMax"], True)


def test_H26_the_build_stops_only_if_the_event_cannot_be_computed():
    """H26 (D-057, retiring D-056's required overload): check_required accepts the real event although no zone is over
    its rating, accepts a weaker model too, and raises only when a field is missing or a number is not finite."""
    ev = event_record()
    assert ev["required"]["coilsOffOverRating"] is False
    event.check_required(ev)  # no overload: the build does not stop
    weak = model.Model(written_inputs().with_params(Pheat=4.0))
    event.check_required(event.event_report(weak))
    broken = copy.deepcopy(ev)
    broken.pop("midpoint")
    with pytest.raises(ValueError, match="could not be computed"):
        event.check_required(broken)
    broken = copy.deepcopy(ev)
    broken["required"].pop("pass")
    with pytest.raises(ValueError, match="could not be computed"):
        event.check_required(broken)
    broken = copy.deepcopy(ev)
    broken["midpoint"]["loop"]["maxLoadRatio"] = float("nan")
    with pytest.raises(ValueError, match="non-finite"):
        event.check_required(broken)
    broken = copy.deepcopy(ev)
    broken["corners"][3]["coilsOffMaxLoadRatio"] = float("inf")
    with pytest.raises(ValueError, match=r"corners\[3\]"):
        event.check_required(broken)
    # numpy values are checked too (a NaN in an array or a numpy scalar), and an unknown type is refused, not skipped
    for bad_value, where in ((np.float32("nan"), "maxLoadRatio"), (np.array([1.0, np.nan]), "maxLoadRatio"),
                             (object(), "unexpected value")):
        broken = copy.deepcopy(ev)
        broken["midpoint"]["loop"]["maxLoadRatio"] = bad_value
        with pytest.raises(ValueError, match=where):
            event.check_required(broken)
    assert event._finite_numbers({"a": np.float64(1.0), "b": np.array([[1.0, 2.0]]), "c": np.bool_(True)}) == []
    # "pass" means computed: a run with a non-finite load is not computed
    p = _p()
    nan_q = lambda f: np.full(4, float("nan"))  # noqa: E731
    assert event.case(p, event.midpoint_band(p), nan_q)["pass"] is False


def test_H27_the_band_corners_are_reported():
    """H27: (a) and (b) at the 8 corners of the sourced band (s_43 3/7 cm, k_I 0.14/0.40 cm/kA, k_cc 11.7/17 cm/kA),
    reported. At the model's load no corner is over its rating coils off, the loop never fails, every corner is
    computed (pass) with no failure reason; the strike line still starts 5.4 cm into the gap at s_43 3 cm, k_I 0.40."""
    corners = event_record()["corners"]
    assert len(corners) == 8
    assert {(c["band"]["s43"], c["band"]["kI"], c["band"]["kcc"]) for c in corners} == {
        (s, k, c) for s in (0.03, 0.07) for k in (0.0014, 0.004) for c in (0.117, 0.17)}
    for c in corners:
        assert c["coilsOffOverRating"] is False and c["end43OverRating"] is False and c["edgeFirstOverItor"] is None
        assert c["loopWithinRating"] is True and c["loopTimeOverRating"] == 0 and c["iccMin"] == 0.0
        assert c["pass"] is True and c["failureReason"] is None
        assert c["coilsOffMaxLoadRatio"] == pytest.approx(0.4748, abs=5e-5)
        assert c["loopMaxLoadRatio"] == pytest.approx(c["coilsOffMaxLoadRatio"], rel=1e-9)
    deep = [c for c in corners if (c["band"]["s43"], c["band"]["kI"]) == (0.03, 0.004)]
    assert len(deep) == 2 and all(c["startS"] == pytest.approx(-0.054) for c in deep)


def test_H28_event_fixtures_claimed_against_computed():
    """H28: Hölbe/Lore (overloaded at 22–32 kA, acceptable at 43 kA) computed against the 5 MW/m² design value: NOT
    reproduced, a displayed mismatch (D-057); Lore's two shift statements (1–2 cm per 5 kA matches; 2–3 cm per 13–14 kA
    does not) and Śleczka's 14 cm peak to peak (matches); the three shift fixtures are labelled consistency checks."""
    fx = {f["id"]: f for f in event_record()["fixtures"]}
    assert list(fx) == ["holbe-lore-edge-overload", "lore-shift-5kA", "lore-shift-transform", "sleczka-peak-to-peak"]
    h = fx["holbe-lore-edge-overload"]
    assert h["claimed"] == "overloaded at 22–32 kA, acceptable at 43 kA" and h["comparison"] == "state"
    assert h["computed"] == "not overloaded at 22–32 kA, acceptable at 43 kA" and h["matches"] is False
    assert "MISMATCH" in h["description"] and "5 MW/m²" in h["description"] and "D-057" in h["description"]
    assert fx["lore-shift-5kA"]["computed"] == pytest.approx(1.35) and fx["lore-shift-5kA"]["matches"] is True
    t = fx["lore-shift-transform"]
    assert t["computed"] == pytest.approx(3.645) and t["matches"] is False and (t["claimed"], t["claimedMax"]) == (2, 3)
    sl = fx["sleczka-peak-to-peak"]
    assert sl["computed"] == pytest.approx(14.04) and sl["matches"] is True and sl["printedDecimals"] == 0
    for fid in ("lore-shift-5kA", "lore-shift-transform", "sleczka-peak-to-peak"):
        assert "CONSISTENCY CHECK" in fx[fid]["description"], fid
    for f in fx.values():
        assert f["status"] == "computed" and f["source"]
    # the state is computed, not written: a synthetic 6 MW/m² peak (labelled; not the scenario) overloads the end tile
    p = _p()
    q6 = np.full(4, 6.0)
    assert event.overload_state(p, event.midpoint_band(p), q6).startswith("overloaded at 22–32 kA")
    assert event.overload_state(p, {"s43": 0.03, "kI": 0.0027, "kcc": 0.117}, q6).endswith("overloaded at 43 kA")


def test_H28b_event_texts_follow_the_computed_result():
    """H28b (D-057 review): the fixture's and the limitations' verdicts are derived from the computed result, not
    written. At the written ratings: mismatch, qualification not exceeded, loop never energised. On a labelled copy at
    D-056's 2 MW/m² and a 1.5 MW/m² qualification (not the scenario): the state matches, the qualification is
    exceeded, and the loop energises D1 and D4 — the texts say so."""
    ev = event_record()
    h = next(f for f in ev["fixtures"] if f["id"] == "holbe-lore-edge-overload")
    lim = {x["id"]: x["text"] for x in ev["limitations"]}
    assert "NOT reproduced: a MISMATCH" in h["description"] and "qualification is not exceeded" in h["description"]
    assert "against it, too, the end tile is never over" in lim["heat-flux-not-temperature"]
    assert "BELOW it" in lim["heat-flux-not-temperature"]
    assert "it is not needed (it never energises a coil)" in lim["scraper"]
    alt = event.event_report(model.Model(written_inputs().with_params(ratingEdge=2.0, qualificationEdge=1.5)))
    ha = next(f for f in alt["fixtures"] if f["id"] == "holbe-lore-edge-overload")
    la = {x["id"]: x["text"] for x in alt["limitations"]}
    assert ha["matches"] is True and "is reproduced" in ha["description"] and "MISMATCH" not in ha["description"]
    assert "qualification is exceeded" in ha["description"]
    assert "coils off the end tile exceeds it" in la["heat-flux-not-temperature"] and "never over" not in la[
        "heat-flux-not-temperature"]
    assert "energises D1, D4" in la["scraper"] and "not needed" not in la["scraper"]
    assert "some zone is over its rating" in la["plate-load"]
    # the qualification and the power are read from the parameters, not written
    assert "The 1.5 MW/m² qualification" in la["heat-flux-not-temperature"] and "3 MW/m²" not in la["heat-flux-not-temperature"]
    assert "The 3 MW/m² qualification" in lim["heat-flux-not-temperature"]
    assert "at W7-X's 7 MW" in lim["plate-load"]
    assert "Hölbe's 1.5 MW/m² qualification is exceeded" in ha["description"]
    event.check_required(alt)


def test_H29_event_limitations_and_prior_fixtures_are_stated():
    """H29: the artifact lists what the view must state (predicted scenario; Naujoks 2026; the baffle side effect of
    Gao 2023 with no baffles in the model; the coarse Gaussian; the linear shift; heat flux not temperature; no ECCD; the
    scraper element), and marks every version-12 fixture group still valid or not applicable with a reason."""
    ev = event_record()
    lim = {x["id"]: x["text"] for x in ev["limitations"]}
    for key, phrase in (("predicted", "never measured as an event"), ("naujoks-2026", "doi:10.1002/ctpp.70122"),
                        ("baffles", "0.6 to 1.5 MW/m²"), ("baffles", "The model has no baffles"),
                        ("geometry", "few cm"), ("linear-shift", "an estimate"),
                        ("heat-flux-not-temperature", "not a temperature"), ("eccd", "insufficient"),
                        ("scraper", "designed answer"), ("plate-load", "3.5 MW/m²"), ("preramp", "not modelled"),
                        ("gap", "0.2 MW/m²"), ("gap", "no gap constraint"), ("sweep", "not the protection"),
                        ("horizontal-sign", "OPPOSITE direction"),
                        ("rating-corrected", "designed to withstand a heat flux of 5 MW/m²"),
                        ("rating-corrected", "mainly radiation and neutral particles"), ("rating-corrected", "2000 °C"),
                        ("plate-load", "no zone is over its rating"), ("gap", "never energises a coil"),
                        ("heat-flux-not-temperature", "BELOW it")):
        assert phrase in lim[key], (key, phrase)
    prior = {x["id"]: x for x in ev["priorFixtures"]}
    assert prior["shareFixtures"]["status"] == "stillValid"
    assert prior["detachmentFixtures: anchor-attached"]["status"] == "stillValid"
    assert any(x["status"] == "notApplicable" for x in prior.values())
    assert all(x["reason"] for x in prior.values())
    # the free-text limitations no longer say the toroidal-current shift is unmodelled
    assert "which version 14 models in the target coordinate" in built()["model"]["limitations"]
