"""
Physics and numerical verification tests for Weak Grid & GFM/VSG Lab.
Uses Python stdlib unittest + numpy (zero extra test dependencies).
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dataclasses import replace

from weak_grid_lab import (
    PRESETS,
    GFLParams,
    GFMParams,
    GridParams,
    analyze_small_signal,
    dump_case_dict,
    gfl_equilibrium,
    gfm_equilibrium,
    load_case_dict,
    run_all_benchmarks,
    simulate_inverter,
)
from weak_grid_lab.solver import gfl_rhs, gfm_rhs


class TestPhysicsKernel(unittest.TestCase):
    def test_equilibria_zero_residual(self) -> None:
        grid = GridParams(scr=4.0, xr_ratio=7.0)
        gfl = GFLParams(p_ref=0.8, q_ref=0.1)
        gfm = GFMParams(p_ref=0.8, q_ref=0.1)

        x_gfl, ok_gfl = gfl_equilibrium(grid, gfl)
        self.assertTrue(ok_gfl)
        dx_gfl, aux_gfl = gfl_rhs(0.0, x_gfl, grid, gfl, None)
        self.assertLess(float(np.linalg.norm(dx_gfl, ord=np.inf)), 1e-7)
        # Filter shunt damping resistor R_d dissipates ~0.0002 pu from i_f -> i_g
        self.assertAlmostEqual(aux_gfl["p_pcc"], 0.8, delta=0.002)

        x_gfm, ok_gfm = gfm_equilibrium(grid, gfm)
        self.assertTrue(ok_gfm)
        dx_gfm, aux_gfm = gfm_rhs(0.0, x_gfm, grid, gfm, None)
        self.assertLess(float(np.linalg.norm(dx_gfm, ord=np.inf)), 1e-7)
        self.assertAlmostEqual(aux_gfm["p_pcc"], 0.8, delta=0.002)

    def test_strong_grid_both_stable(self) -> None:
        pr = PRESETS["strong_baseline"]
        an_gfl = analyze_small_signal("gfl", pr.grid, pr.gfl)
        an_gfm = analyze_small_signal("gfm", pr.grid, pr.gfm)
        self.assertEqual(an_gfl["status"], "STABLE")
        self.assertEqual(an_gfm["status"], "STABLE")
        self.assertLess(an_gfl["max_real"], -1.0)
        self.assertLess(an_gfm["max_real"], -1.0)

    def test_weak_grid_gfl_destabilizes_while_gfm_stable(self) -> None:
        pr = PRESETS["weak_pll_instability"]
        an_gfl = analyze_small_signal("gfl", pr.grid, pr.gfl)
        an_gfm = analyze_small_signal("gfm", pr.grid, pr.gfm)
        self.assertEqual(an_gfl["status"], "UNSTABLE")
        self.assertGreater(an_gfl["max_real"], 0.0)
        self.assertEqual(an_gfm["status"], "STABLE")
        self.assertLess(an_gfm["max_real"], -0.5)

    def test_stiff_grid_low_damping_gfm_underdamped(self) -> None:
        pr = PRESETS["gfm_low_damping"]
        an_gfm = analyze_small_signal("gfm", pr.grid, pr.gfm)
        self.assertLess(an_gfm["least_damped_zeta"], 0.08)

    def test_lvrt_current_limiting_and_recovery(self) -> None:
        pr = PRESETS["lvrt_fault"]
        sim_gfl = simulate_inverter("gfl", pr.grid, pr.gfl, pr.event, t_end=2.5, dt=1e-4, downsample=20)
        sim_gfm = simulate_inverter("gfm", pr.grid, pr.gfm, pr.event, t_end=2.5, dt=1e-4, downsample=20)
        self.assertTrue(np.all(np.isfinite(sim_gfl["p_pcc"])))
        self.assertTrue(np.all(np.isfinite(sim_gfm["p_pcc"])))
        # During sustained fault window (after 30 ms LC capacitor discharge), current is clamped near I_max
        fault_mask = (sim_gfm["t"] >= 0.28) & (sim_gfm["t"] <= 0.49)
        self.assertLess(float(np.max(sim_gfm["i_g_mag"][fault_mask])), 1.32)
        self.assertLess(float(np.max(sim_gfl["i_g_mag"][fault_mask])), 1.32)
        # Active power recovers cleanly to setpoint after post-fault inertial swing settles
        self.assertAlmostEqual(float(sim_gfm["p_pcc"][-1]), pr.gfm.p_ref, delta=0.08)
        self.assertAlmostEqual(float(sim_gfl["p_pcc"][-1]), pr.gfl.p_ref, delta=0.08)

    def test_frequency_drop_gfm_inertial_response(self) -> None:
        pr = PRESETS["freq_inertia"]
        sim_gfl = simulate_inverter("gfl", pr.grid, pr.gfl, pr.event, t_end=1.2, dt=1e-4, downsample=20)
        sim_gfm = simulate_inverter("gfm", pr.grid, pr.gfm, pr.event, t_end=1.2, dt=1e-4, downsample=20)
        # GFM injects significant inertial + droop power boost above P_ref during frequency drop
        peak_p_gfm = float(np.max(sim_gfm["p_pcc"]))
        peak_p_gfl = float(np.max(sim_gfl["p_pcc"]))
        self.assertGreater(peak_p_gfm, pr.gfm.p_ref + 0.15)
        self.assertGreater(peak_p_gfm, peak_p_gfl + 0.10)

    def test_second_gfm_variant_droop_dvc_confirms_weak_grid_and_lvrt(self) -> None:
        # Variant B (P-f/Q-V Droop Direct-Voltage GFM) must confirm weak-grid resilience
        pr_weak = PRESETS["weak_pll_instability"]
        gfm_dvc = replace(pr_weak.gfm, variant="droop_dvc")
        an_dvc = analyze_small_signal("gfm", pr_weak.grid, gfm_dvc)
        self.assertTrue(an_dvc["eq_ok"])
        self.assertEqual(an_dvc["status"], "STABLE")
        self.assertLess(an_dvc["max_real"], -2.0)

        # And exhibit stiff-grid low-damping dual instability just like VSG
        pr_low_d = PRESETS["gfm_low_damping"]
        an_dvc_lowd = analyze_small_signal("gfm", pr_low_d.grid, replace(pr_low_d.gfm, variant="droop_dvc"))
        self.assertEqual(an_dvc_lowd["status"], "UNSTABLE")

        # And ride through 250 ms deep LVRT with TVI current limiting
        pr_lvrt = PRESETS["lvrt_fault"]
        sim_dvc = simulate_inverter(
            "gfm", pr_lvrt.grid, replace(pr_lvrt.gfm, variant="droop_dvc"), pr_lvrt.event,
            t_end=1.8, dt=1e-4, downsample=20,
        )
        fault_mask = (sim_dvc["t"] >= 0.28) & (sim_dvc["t"] <= 0.49)
        self.assertTrue(np.all(np.isfinite(sim_dvc["p_pcc"])))
        self.assertLess(float(np.max(sim_dvc["i_g_mag"][fault_mask])), 1.30)
        self.assertAlmostEqual(float(sim_dvc["p_pcc"][-1]), pr_lvrt.gfm.p_ref, delta=0.05)

    def test_participation_factors_identify_physical_drivers(self) -> None:
        pr_weak = PRESETS["weak_pll_instability"]
        an_gfl = analyze_small_signal("gfl", pr_weak.grid, pr_weak.gfl, eigenvalues_only=True)
        top_gfl_states = {it["state"] for it in an_gfl["dominant_participation"][:3]}
        self.assertIn("delta_pll", top_gfl_states)
        self.assertAlmostEqual(float(np.sum(an_gfl["participation_matrix"][:, an_gfl["dominant_mode_idx"]])), 1.0, places=5)

        an_gfm = analyze_small_signal("gfm", pr_weak.grid, pr_weak.gfm, eigenvalues_only=True)
        top_gfm_states = {it["state"] for it in an_gfm["dominant_participation"][:2]}
        self.assertEqual(top_gfm_states, {"delta_vsg", "dw_vsg"})

    def test_external_benchmarks_and_analytical_jacobian_audit(self) -> None:
        res = run_all_benchmarks()
        for row in res["sun2011_wen2015"]:
            self.assertLess(row["scr_err_pct"], 1.5)
        for row in res["kundur1994"]:
            self.assertLess(row["f_rel_err_pct"], 2.5)
        ja = res["jacobian_audit"]
        self.assertTrue(ja["eq_ok"])
        self.assertLess(ja["max_entry_abs_err"], 1e-5)
        self.assertLess(ja["max_eig_abs_err"], 1e-5)
        ca = res["cross_architecture"]
        self.assertEqual(len(ca), len(PRESETS))
        by_key = {r["preset"]: r for r in ca}
        self.assertEqual(by_key["weak_pll_instability"]["gfl_status"], "UNSTABLE")
        self.assertEqual(by_key["weak_pll_instability"]["vsg_status"], "STABLE")
        self.assertEqual(by_key["weak_pll_instability"]["droop_status"], "STABLE")
        self.assertEqual(by_key["gfm_low_damping"]["vsg_status"], "UNSTABLE")
        self.assertEqual(by_key["gfm_low_damping"]["droop_status"], "UNSTABLE")

    def test_case_json_roundtrip(self) -> None:
        pr = PRESETS["lvrt_fault"]
        gfm_dvc = replace(pr.gfm, variant="droop_dvc")
        payload = dump_case_dict(pr.grid, pr.gfl, gfm_dvc, pr.event, preset="lvrt_fault", view_mode="twin")
        g2, l2, m2, e2, meta = load_case_dict(payload)
        self.assertEqual(g2.scr, pr.grid.scr)
        self.assertEqual(l2.f_pll, pr.gfl.f_pll)
        self.assertEqual(m2.variant, "droop_dvc")
        self.assertEqual(e2.kind, "sag")
        self.assertEqual(meta["gfmVariant"], "droop_dvc")
        with self.assertRaisesRegex(ValueError, "Unsupported case schema"):
            load_case_dict({**payload, "schema": "weak-grid-lab/case/v2"})

    def test_case_time_settings_and_partial_event(self) -> None:
        data = {"schema": "weak-grid-lab/case/v1", "event": {"kind": "sag"}}
        event = load_case_dict(data)[3]
        self.assertEqual((event.t_start, event.v_sag, event.dp_step, event.scr_post), (0.2, 0.25, 0.3, 1.5))
        for dt in [0, -1, "bad", float("inf"), True]:
            with self.subTest(dt=dt), self.assertRaisesRegex(ValueError, "dt"):
                load_case_dict({**data, "solver": {"dt": dt}})
        with self.assertRaisesRegex(ValueError, "t_start"):
            load_case_dict({**data, "event": {"kind": "sag", "t_start": "late"}})

    def test_cli_version_matches_pyproject(self) -> None:
        from weak_grid_lab import __version__

        pyproject_text = (ROOT.parent / "pyproject.toml").read_text(encoding="utf-8")
        match = re.search(r'(?m)^version\s*=\s*"([^"]+)"', pyproject_text)
        self.assertIsNotNone(match)
        expected = match.group(1)
        self.assertEqual(__version__, expected)

        proc = subprocess.run(
            [sys.executable, "-m", "weak_grid_lab.cli", "--version"],
            cwd=str(ROOT.parent),
            env={**os.environ, "PYTHONPATH": str(ROOT)},
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertEqual(proc.stdout.strip(), f"weak-grid-lab {expected}")


if __name__ == "__main__":
    unittest.main()
