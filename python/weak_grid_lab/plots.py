"""
Generate publication-grade Matplotlib summary figures for documentation and
engineering reports:
  1. 2D Stability Boundary Map: GFL max Re(lambda) over (SCR, f_PLL)
  2. Dual Generalized Nyquist Criterion at SCR=1.35 (GFL unstable vs GFM stable)
  3. Deep Fault LVRT Ride-Through (Vg -> 0.2 pu, 250 ms)
  4. Grid Frequency Drop (-0.5 Hz): GFM Synthetic Inertia vs GFL Passive Tracking
"""

from __future__ import annotations

from pathlib import Path

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from .analysis import analyze_small_signal
from .models import GFLParams, GridParams
from .presets import PRESETS
from .solver import simulate_inverter


def generate_summary_figure(out_path: Path | None = None) -> Path:
    if out_path is None:
        out_path = Path(__file__).resolve().parents[2] / "docs" / "stability_comparison.png"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    plt.rcParams.update({
        "figure.facecolor": "#0a0f17",
        "axes.facecolor": "#0d1420",
        "axes.edgecolor": "#334155",
        "axes.labelcolor": "#cbd5e1",
        "xtick.color": "#94a3b8",
        "ytick.color": "#94a3b8",
        "text.color": "#e2e8f0",
        "grid.color": "#1e293b",
        "legend.facecolor": "#0f172a",
        "legend.edgecolor": "#334155",
    })

    fig, axes = plt.subplots(2, 2, figsize=(13, 8.6), dpi=150)
    fig.suptitle(
        "Weak Grid & GFM/VSG vs GFL Stability Laboratory — Verified Physics Benchmarks",
        fontsize=13.5, fontweight="bold", color="#f8fafc", y=0.975,
    )

    # Panel A: 2D SCR vs f_PLL Stability Map for GFL
    ax = axes[0, 0]
    scrs = np.linspace(1.2, 5.0, 22)
    fplls = np.linspace(5.0, 45.0, 18)
    Z = np.empty((len(fplls), len(scrs)))
    for i, fp in enumerate(fplls):
        for j, scr in enumerate(scrs):
            an = analyze_small_signal("gfl", GridParams(scr=float(scr)), GFLParams(p_ref=0.8, f_pll=float(fp)))
            Z[i, j] = np.clip(an["max_real"], -40.0, 80.0)
    cf = ax.contourf(scrs, fplls, Z, levels=20, cmap="RdYlGn_r", vmin=-40, vmax=60)
    ax.contour(scrs, fplls, Z, levels=[0.0], colors=["#ffffff"], linewidths=2.0)
    cbar = fig.colorbar(cf, ax=ax, pad=0.02)
    cbar.set_label("max Re(λ) [1/s]", fontsize=9)
    ax.set_title("(a) GFL Weak-Grid Stability Map (P=0.8 pu)", fontsize=11, pad=8)
    ax.set_xlabel("Short-Circuit Ratio (SCR)")
    ax.set_ylabel("PLL Bandwidth f_PLL (Hz)")
    ax.text(1.55, 34, "UNSTABLE\n(SSO)", color="#fff", fontweight="bold", fontsize=9)
    ax.text(3.6, 11, "STABLE", color="#052e16", fontweight="bold", fontsize=9)

    # Panel B: Generalized Nyquist at SCR = 1.35 (Preset 2)
    ax = axes[0, 1]
    pr2 = PRESETS["weak_pll_instability"]
    an_l = analyze_small_signal("gfl", pr2.grid, pr2.gfl)
    an_m = analyze_small_signal("gfm", pr2.grid, pr2.gfm)
    th = np.linspace(0, 2 * np.pi, 200)
    ax.plot(np.cos(th), np.sin(th), "--", color="#475569", lw=1.0, label="Unit Circle")
    ax.plot(an_l["lam1"].real, an_l["lam1"].imag, color="#fb923c", lw=2.0, label=f"GFL Zg·Ygfl (PM={an_l['phase_margin_deg']:+.1f}°)")
    ax.plot(an_l["lam1"].real, -an_l["lam1"].imag, color="#fb923c", lw=1.0, alpha=0.35)
    ax.plot(an_m["lam1"].real, an_m["lam1"].imag, color="#38bdf8", lw=2.2, label=f"GFM Yg·Zgfm (PM={an_m['phase_margin_deg']:+.1f}°)")
    ax.plot(an_m["lam1"].real, -an_m["lam1"].imag, color="#38bdf8", lw=1.0, alpha=0.35)
    ax.scatter([-1.0], [0.0], color="#f43f5e", marker="x", s=80, linewidths=2.2, zorder=5, label="(-1, j0)")
    ax.set_xlim(-2.2, 1.4)
    ax.set_ylim(-1.6, 1.6)
    ax.grid(True, alpha=0.35)
    ax.set_title("(b) Generalized Nyquist at SCR=1.35 (GFL SSO vs GFM Stable)", fontsize=11, pad=8)
    ax.set_xlabel("Re(λ)")
    ax.set_ylabel("Im(λ)")
    ax.legend(fontsize=8.5, loc="upper right")

    # Panel C: Deep Fault LVRT (Vg -> 0.2 pu, 250 ms)
    ax = axes[1, 0]
    pr4 = PRESETS["lvrt_fault"]
    s_l = simulate_inverter("gfl", pr4.grid, pr4.gfl, pr4.event, t_end=1.8, dt=1e-4, downsample=20)
    s_m = simulate_inverter("gfm", pr4.grid, pr4.gfm, pr4.event, t_end=1.8, dt=1e-4, downsample=20)
    ax.axvspan(0.25, 0.50, color="#f43f5e", alpha=0.14, label="Fault Window (Vg=0.2pu)")
    ax.plot(s_l["t"], s_l["p_pcc"], color="#fb923c", lw=1.8, label="GFL P_pcc (pu)")
    ax.plot(s_m["t"], s_m["p_pcc"], color="#38bdf8", lw=2.0, label="GFM P_pcc (pu)")
    ax.plot(s_m["t"], s_m["i_g_mag"], "--", color="#7dd3fc", lw=1.3, label="GFM |I_g| (VI-limited)")
    ax.axhline(1.2, color="#f43f5e", ls=":", lw=1.1, label="I_max = 1.2 pu")
    ax.grid(True, alpha=0.35)
    ax.set_title("(c) Deep Fault LVRT Ride-Through (250 ms, SCR=3.0)", fontsize=11, pad=8)
    ax.set_xlabel("Time (s)")
    ax.set_ylabel("Per-Unit (pu)")
    ax.legend(fontsize=8, loc="lower right")

    # Panel D: Grid Frequency Drop (-0.5 Hz) — Synthetic Inertia
    ax = axes[1, 1]
    pr5 = PRESETS["freq_inertia"]
    f_l = simulate_inverter("gfl", pr5.grid, pr5.gfl, pr5.event, t_end=1.6, dt=1e-4, downsample=20)
    f_m = simulate_inverter("gfm", pr5.grid, pr5.gfm, pr5.event, t_end=1.6, dt=1e-4, downsample=20)
    ax.plot(f_l["t"], f_l["p_pcc"], color="#fb923c", lw=1.9, label="GFL P_pcc (No Natural Inertia)")
    ax.plot(f_m["t"], f_m["p_pcc"], color="#38bdf8", lw=2.2, label="GFM/VSG P_pcc (Synthetic Inertia + Droop)")
    ax.axvline(0.25, color="#34d399", ls="--", lw=1.2, label="Freq Drop Start (-1.5 Hz/s)")
    ax.grid(True, alpha=0.35)
    ax.set_title("(d) Grid Frequency Drop (Δf=-0.5 Hz): Inertial Power Support", fontsize=11, pad=8)
    ax.set_xlabel("Time (s)")
    ax.set_ylabel("Active Power P (pu)")
    ax.legend(fontsize=8.5, loc="upper right")

    fig.tight_layout(rect=[0, 0, 1, 0.95])
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path


if __name__ == "__main__":
    p = generate_summary_figure()
    print(f"Generated summary figure: {p}")
