"""
Command-line interface for batch stability verification, preset diagnostics,
and 2D stability boundary sweeps (e.g. SCR vs f_PLL, J vs D).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import __version__
from .analysis import analyze_small_signal
from .benchmarks import run_all_benchmarks
from .case_io import load_case_file
from .models import GFLParams, GridParams
from .presets import PRESETS
from .solver import simulate_inverter


def cmd_benchmark() -> int:
    res = run_all_benchmarks()
    print("=== 1. External Benchmark: Sun (2011) / Wen et al. (2015) Analytical D-Q Impedance vs. 15-State ODE ===")
    print(f"{'f_PLL(Hz)':>9} {'X/R':>5} | {'SCR_crit(Anal)':>14} {'SCR_crit(ODE)':>13} {'Err(%)':>7} | {'f_crit(Anal)':>12} {'f_crit(ODE)':>11}")
    print("-" * 82)
    for r in res["sun2011_wen2015"]:
        print(
            f"{r['f_pll']:9.1f} {r['xr_ratio']:5.1f} | "
            f"{r['scr_crit_wen_sun']:14.4f} {r['scr_crit_ode']:13.4f} {r['scr_err_pct']:6.2f}% | "
            f"{r['f_crit_wen_sun']:10.2f}Hz {r['f_crit_ode']:9.2f}Hz"
        )

    print("\n=== 2. External Benchmark: Kundur (1994, Ch. 12) Analytical Swing Mode vs. 14-State VSG ODE ===")
    print(f"{'SCR':>6} {'J(s)':>6} {'D':>6} | {'f_Kundur':>10} {'f_ODE':>10} {'Err(%)':>7} | {'zeta_Kundur':>11} {'zeta_ODE':>9}")
    print("-" * 78)
    for r in res["kundur1994"]:
        print(
            f"{r['scr']:6.2f} {r['j_virt']:6.1f} {r['d_virt']:6.1f} | "
            f"{r['f_kundur_hz']:8.3f}Hz {r['f_ode_hz']:8.3f}Hz {r['f_rel_err_pct']:6.2f}% | "
            f"{r['zeta_kundur']:11.3f} {r['zeta_ode']:9.3f}"
        )

    ja = res["jacobian_audit"]
    print("\n=== 3. Exact Analytical 11x11 Jacobian vs. Central-Difference (eps=1e-6) Audit ===")
    print(f"  Equilibrium converged : {ja['eq_ok']}")
    print(f"  Max matrix entry diff : {ja['max_entry_abs_err']:.3e}")
    print(f"  Max eigenvalue diff   : {ja['max_eig_abs_err']:.3e}")

    print("\n=== 4. Cross-Architecture Robustness Matrix: GFL vs GFM-VSG (vsg_va) vs GFM-Droop (droop_dvc) ===")
    print(f"{'Preset':<22} {'SCR':>5} | {'GFL':<18} | {'GFM-VSG (vsg_va)':<18} | {'GFM-Droop (droop_dvc)':<20}")
    print("-" * 92)
    for r in res["cross_architecture"]:
        gfl_s = f"{r['gfl_status']:<8} {r['gfl_pm_deg']:+6.1f}d"
        vsg_s = f"{r['vsg_status']:<8} {r['vsg_pm_deg']:+6.1f}d"
        dvc_s = f"{r['droop_status']:<8} {r['droop_f_dom_hz']:5.1f}Hz"
        print(f"{r['preset']:<22} {r['scr']:5.2f} | {gfl_s:<18} | {vsg_s:<18} | {dvc_s:<20}")
    return 0


def cmd_run_case(case_path: str) -> int:
    grid, gfl, gfm, event, meta = load_case_file(case_path)
    print(f"Loaded case: {case_path} | SCR={grid.scr}, X/R={grid.xr_ratio}, GFM variant={gfm.variant}, event={event.kind}")
    # An interactive case can be exported well after the default 1.8 s run.
    t_end = max(1.8, event.t_start + 1.0) if event.kind != "none" else 1.8
    for mode, params in (("gfl", gfl), ("gfm", gfm)):
        an = analyze_small_signal(mode, grid, params)
        sim = simulate_inverter(mode, grid, params, event, t_end=t_end, dt=float(meta.get("dt", 1e-4)), downsample=20)
        top = ", ".join(f"{it['state']}:{it['factor']*100:.0f}%" for it in an["dominant_participation"][:3])
        print(
            f"  {mode.upper():<4}: status={an['status']:<8} maxRe={an['max_real']:+7.2f} "
            f"f_dom={an['least_damped_freq_hz']:5.2f}Hz PM={an['phase_margin_deg']:+6.1f}d "
            f"Pend={float(sim['p_pcc'][-1]):.3f} | PF=[{top}]"
        )
    return 0


def cmd_presets() -> int:
    print(f"{'Preset':<22} {'Mode':<4} {'Eq':<5} {'Status':<9} {'maxRe':>7} {'f_osc':>7} {'zeta':>7} {'PM':>7} {'VM':>6} | {'f_range(Hz)':<15} {'Imax':>5} {'Pend':>6}")
    print("-" * 120)
    for key, pr in PRESETS.items():
        for mode, params in (("gfl", pr.gfl), ("gfm", pr.gfm)):
            an = analyze_small_signal(mode, pr.grid, params)
            sim = simulate_inverter(mode, pr.grid, params, pr.event, t_end=1.5, dt=1e-4, downsample=20)
            p_end = float(sim["p_pcc"][-1]) if len(sim["p_pcc"]) else float("nan")
            f_min = float(np.nanmin(sim["freq_hz"]))
            f_max = float(np.nanmax(sim["freq_hz"]))
            i_max = float(np.nanmax(sim["i_g_mag"]))
            print(
                f"{key:<22} {mode.upper():<4} {an['eq_ok']!s:<5} {an['status']:<9} "
                f"{an['max_real']:+7.2f} {an['least_damped_freq_hz']:6.2f}Hz {an['least_damped_zeta']:+7.3f} "
                f"{an['phase_margin_deg']:+6.1f}d {an['vector_margin']:6.3f} | "
                f"[{f_min:5.2f}, {f_max:5.2f}] {i_max:5.2f} {p_end:6.3f}"
            )
    return 0


def cmd_sweep(out_path: str | None) -> int:
    """Compute 2D SCR vs f_PLL stability boundary for GFL and J vs D for GFM."""
    scrs = np.linspace(1.1, 5.0, 14)
    f_plls = np.linspace(6.0, 50.0, 12)
    gfl_grid = []
    for f_pll in f_plls:
        row = []
        for scr in scrs:
            an = analyze_small_signal("gfl", GridParams(scr=float(scr)), GFLParams(f_pll=float(f_pll), p_ref=0.85))
            row.append(round(an["max_real"], 3))
        gfl_grid.append(row)

    result = {
        "scr": [round(float(v), 3) for v in scrs],
        "f_pll_hz": [round(float(v), 2) for v in f_plls],
        "gfl_max_real": gfl_grid,
    }
    if out_path:
        Path(out_path).write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(f"Saved stability sweep to {out_path}")
    else:
        print("GFL max(Re(lambda)) grid [rows=f_PLL (Hz), cols=SCR]:")
        header = "f_PLL\\SCR | " + " ".join(f"{s:6.2f}" for s in scrs)
        print(header)
        print("-" * len(header))
        for f_pll, row in zip(f_plls, gfl_grid):
            print(f"{f_pll:8.1f}  | " + " ".join(f"{v:+6.1f}" for v in row))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="weak-grid-lab",
        description="Weak Grid & GFM/VSG Instability Lab CLI",
    )
    parser.add_argument(
        "-V",
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )
    sub = parser.add_subparsers(dest="cmd")
    sub.add_parser("presets", help="Run small-signal and time-domain diagnostics for all presets")
    sub.add_parser("benchmark", help="Run Sun 2011 / Wen 2015 / Kundur 1994 external benchmarks & Jacobian audit")
    p_sweep = sub.add_parser("sweep", help="Compute 2D stability map (SCR vs f_PLL)")
    p_sweep.add_argument("--out", default=None, help="Optional JSON output file")
    p_case = sub.add_parser("run-case", help="Reproduce a Web-exported JSON case file in Python")
    p_case.add_argument("path", help="Path to weak-grid-lab/case/v1 JSON file")
    args = parser.parse_args(argv)

    if args.cmd == "sweep":
        return cmd_sweep(args.out)
    if args.cmd == "benchmark":
        return cmd_benchmark()
    if args.cmd == "run-case":
        try:
            return cmd_run_case(args.path)
        except (OSError, TypeError, ValueError) as exc:
            parser.error(str(exc))
    return cmd_presets()


if __name__ == "__main__":
    raise SystemExit(main())
