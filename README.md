# WeakGrid-GFM Lab

**Interactive Weak Grid & Grid-Forming (GFM / VSG & Droop-DVC) vs. Grid-Following (GFL) Instability Laboratory**

[简体中文](README.zh-CN.md) | English

> **Live Online Laboratory (GitHub Pages):** **[https://hhxx6666.github.io/weak-grid-lab/](https://hhxx6666.github.io/weak-grid-lab/)** — zero installation, runs at 10 kHz RK4 directly in your browser.
>
> **Offline Single-File Release:** Download `weak-grid-lab-standalone.html` from [GitHub Releases](https://github.com/hhxx6666/weak-grid-lab/releases) (or double-click [`dist/weak-grid-lab-standalone.html`](dist/weak-grid-lab-standalone.html)) to run completely offline.

A lightweight, zero-dependency, open-source Web & Python laboratory for exploring weak-grid sub-synchronous oscillations (SSO), synthetic inertia, low-voltage ride-through (LVRT), small-signal impedance stability, modal participation factors, and 2D stability phase diagrams — running in your browser at 10 kHz RK4 (`dt = 100 µs`) and cross-verified against published analytical literature benchmarks.

![15-second live demo: clicking the 2D SCR × f_PLL phase map from SCR = 4.00 to 1.35 triggers 18.4 Hz GFL SSO with RHP poles and PLL participation dominance while GFM/VSG stays stable, then exports paired CSVs into TraceLab CSV](docs/weak-grid-demo.gif)

*15-second workflow: clicking the 2D `SCR × f_PLL` map from `SCR = 4.00` across the `Re(λ) = 0` boundary to `SCR = 1.35` excites an **18.4 Hz** GFL sub-synchronous oscillation with right-half-plane poles and dominant PLL participation while GFM/VSG stays stable, then exports paired CSVs into [TraceLab CSV](https://hhxx6666.github.io/tracelab-csv/) where the out-of-tolerance intervals (`±0.10 pu`) are flagged automatically. See also [Static Dashboard Screenshot](docs/ui_dashboard.png) and [Literature Benchmark Plots](docs/stability_comparison.png).*

## What Is Included

- **Two Grid-Forming Architectures (`vsg_va` & `droop_dvc`)**:
  - **Dynamic Virtual Admittance VSG (`vsg_va`, 14 states)**: Swing equation ($J, D$), dynamic virtual stator ODE $(R_v, X_v)$, inner dq current PI loop, and adaptive VI-LVRT circular current limiter.
  - **P-f / Q-V Droop Direct-Voltage GFM (`droop_dvc`, 11 states)**: First-order power-filter frequency droop ($\Delta\omega = (P_{\text{ref}} - P_f)/D$, no explicit rotor inertia state), single-loop direct bridge voltage synthesis, high-pass transient active damping, and Threshold Virtual Impedance (TVI) fault current limiting.
  - Both GFM topologies remain small-signal stable at `SCR = 1.35` (where GFL oscillates at 18.4 Hz) and both lose damping on a stiff grid with low $D$ (`SCR = 8.0, D = 1.5`, at 1.69 Hz and 20.65 Hz respectively).
- **2D Stability Phase Map (`SCR × f_PLL` & `GFM` Maps)**:
  - Live heatmap with the $\max \text{Re}(\lambda) = 0$ boundary contour and operating-point pin (plus an edge indicator when the current operating point falls outside map bounds); click any point to jump directly to that operating condition.
- **Modal Participation Factors & Hover Readouts**:
  - Normalized left/right eigenvector participation factors $p_{ki} = \frac{|V_{ki} W_{ik}|}{\sum_m |V_{mi} W_{im}|}$ computed in the browser via shifted inverse iteration (and `np.linalg.eig` in Python), plus hover readouts across the oscilloscope, Nyquist, Bode, and s-plane plots and direct numeric input for every parameter.
- **Reproducible Case JSON (`weak-grid-lab/case/v1`)**:
  - Export/import operating points, disturbances, and GFM architecture as a single JSON file ([example](examples/weak_grid_pll_sso.json)), runnable in both the browser and `python -m weak_grid_lab.cli run-case`. The case stores one disturbance with its original `event.t_start` in seconds. Both readers accept `solver.dt` from 20 to 500 µs and default to 100 µs.
- **Paired GFL / GFM CSV Export (TraceLab CSV Compatible)**:
  - Export matched `GFM` (baseline) and `GFL` (candidate) CSVs at 500 Hz by default (one sample every 20 steps of the 10 kHz RK4 solver) with shared headers (`time_s`, `freq_Hz`, `P_pu`, `Q_pu`, `Vp_pu`, `Ig_pu`, `delta_deg`, `va..ic`) and an automatic `0 -> 1` `trigger_event` marker at disturbance injection for [TraceLab CSV](https://hhxx6666.github.io/tracelab-csv/).

## Literature Benchmarks & Analytical Checks

Reproducible via `PYTHONPATH=python python -m weak_grid_lab.cli benchmark`:

### 1. Sun (2011) / Wen et al. (2015) IEEE TPEL Analytical D-Q Impedance Criterion vs. 15-State GFL ODE

Independent closed-form frequency-domain 2×2 dq admittance $\mathbf{Y}_{\text{Wen2015}}(j\omega)$ + Sun (2011) Generalized Nyquist Criterion vs. full 15-state nonlinear ODE eigenvalues ($P_{\text{ref}} = 0.80\text{ pu}$):

| $f_{\text{PLL}}$ (Hz) | $X/R$ | $SCR_{\text{crit}}$ (Analytical) | $SCR_{\text{crit}}$ (15-State ODE) | Rel. Error | $f_{\text{crit}}$ (Analytical vs. ODE) |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 12.0 | 8.0 | 2.2366 | 2.2205 | **0.72%** | 22.74 Hz vs. 22.61 Hz |
| 20.0 | 8.0 | 2.9661 | 2.9448 | **0.72%** | 30.39 Hz vs. 30.33 Hz |
| 35.0 | 8.0 | 3.6437 | 3.6109 | **0.91%** | 42.13 Hz vs. 41.64 Hz |
| 20.0 | 4.0 | 2.7610 | 2.7382 | **0.83%** | 29.31 Hz vs. 28.89 Hz |

### 2. Kundur (1994, Ch. 12) Analytical Swing Equation vs. 14-State VSG ODE ($J=6\text{ s}, D=25$)

| $SCR$ | $f_{\text{Kundur}}$ | $f_{\text{ODE}}$ | Freq. Rel. Error | $\zeta_{\text{Kundur}}$ vs. $\zeta_{\text{ODE}}$ |
| :---: | :---: | :---: | :---: | :---: |
| 8.0 | 2.157 Hz | 2.125 Hz | **1.47%** | 0.152 vs. 0.111 |
| 3.0 | 1.564 Hz | 1.557 Hz | **0.45%** | 0.207 vs. 0.178 |
| 1.5 | 1.063 Hz | 1.075 Hz | **1.17%** | 0.298 vs. 0.276 |

> **Why is $\zeta_{\text{ODE}}$ lower than $\zeta_{\text{Kundur}}$ (by 27% at `SCR=8`, narrowing to 7% at `SCR=1.5`)?**
> The classical 2nd-order lossless Kundur formula omits the phase lag of the active-power measurement LPF ($\tau_p = 5\text{ ms}$), virtual stator & LC filter electromagnetic dynamics, line resistance $R_g + R_v$, and inner current-loop dynamics. These lags inject negative damping that scales with the electromechanical oscillation frequency ($f_n$), so the damping reduction is strongest in stiff grids (`SCR=8`, $f_n = 2.13\text{ Hz}$) and naturally diminishes as the grid weakens (`SCR=1.5`, $f_n = 1.08\text{ Hz}$). Matching frequency within 1.5% while capturing this physically expected stiff-grid damping erosion is an important fidelity check of the full 14-state model.

### 3. Analytical 11×11 Jacobian vs. Central-Difference ($\varepsilon = 10^{-6}$) Check

Comparing hand-derived closed-form partial derivatives for `droop_dvc` against the central-difference Jacobian used by the real-time analyzer:
- **Max matrix entry absolute error**: `4.76 × 10⁻⁷`
- **Max complex eigenvalue absolute error**: `1.09 × 10⁻⁷`

### 4. Cross-Architecture Stability Summary (`GFL` vs. `GFM-VSG` vs. `GFM-Droop`)

Also printed in Section 4 of `cli benchmark`: across all 6 presets, both `vsg_va` and `droop_dvc` remain `STABLE` in the weak-grid PLL SSO case (`SCR = 1.35`) and both exhibit stiff-grid low-damping dual instability (`SCR = 8.0, D = 1.5`) at their respective characteristic frequencies (`1.69 Hz` vs. `20.65 Hz`).

## Scope of Validity & Modeling Boundaries

1. **Local vs. Global Stability**: When an operating point is small-signal unstable ($\max \text{Re}(\lambda) > 0$), the linearized equilibrium is **not an attractor**. s-plane poles and GNC margins provide *local* Lyapunov indicators only; nonlinear limit cycles, current-clamped oscillations, and transient region-of-attraction (RoA) escape must be judged from the time-domain ODE trajectories and `δ-Δf` / `P-δ` phase portraits.
2. **Non-Smooth / Large-Signal Regimes**: Small-signal impedance plots (GNC / Bode) and closed-loop eigenvalues assume smooth, unsaturated steady-state operation. During deep LVRT voltage sags or whenever `I_max`, `V_max`, or adaptive virtual-impedance limiters engage, small-signal linear criteria **do not apply** (the fixed status bar flags active limiters in amber).
3. **Numerical Jacobian Conditioning**: Real-time linearization uses central finite differences ($\varepsilon = 10^{-6}$). Although checked to $\sim 10^{-7}$ against the analytical Jacobian under nominal per-unit scaling, extreme parameter combinations should be cross-checked with time-domain integration and the Python benchmark suite.

## Engineering Notes & Known Limitations

- **Why a per-unit dq averaged model at 10 kHz RK4?** Using an averaged bridge voltage model with a fixed 100 µs step keeps the browser solver interactive while resolving PLL, outer power-loop, inner current-loop, and LCL dynamics cleanly up to a few hundred hertz. The trade-off is that PWM switching harmonics, inverter dead-time distortion, and discrete-time digital control delay ($1.5 T_s$) are omitted; high-frequency harmonic resonance (> 1 kHz) therefore sits outside this model's scope.
- **Why include two GFM implementations?** Implementing both a 14-state virtual-admittance VSG and an 11-state direct-voltage droop controller ensures that observed weak-grid resilience and stiff-grid damping loss reflect grid-forming synchronization physics rather than an artifact of one swing-equation parameterization.
- **Validation status**: Current verification covers analytical small-signal benchmarks (Sun 2011, Wen 2015, Kundur 1994), an analytical 11×11 Jacobian check, and 18 Python-vs-JS golden operating points. Hardware-in-the-loop or bench converter waveforms are not included yet; adding real lab captures via the TraceLab CSV workflow is planned as a separate step.

## Quick Start

### 1. Instant Browser Launch (Online or Zero-Dependency Offline)

- **Online (GitHub Pages):** Open **[https://hhxx6666.github.io/weak-grid-lab/](https://hhxx6666.github.io/weak-grid-lab/)** directly in any modern browser.
- **Offline Single-File:** Double-click [`dist/weak-grid-lab-standalone.html`](dist/weak-grid-lab-standalone.html) (or download it from [GitHub Releases](https://github.com/hhxx6666/weak-grid-lab/releases)) — no server or internet required.
- **Quantitative GFL vs. GFM Waveform Diff:** Click **Data / Export ▾ → Export GFM + GFL Pair CSV (TraceLab)**, then drop both CSVs into **[TraceLab CSV](https://hhxx6666.github.io/tracelab-csv/)** (`time_s` and `trigger_event` are detected automatically).

### 2. Automated Verification (Python + Browser/Node JS) & Benchmarks

```bash
# 0) Optional editable install to expose the `weak-grid-lab` CLI command
python -m pip install -e .
weak-grid-lab --version

# 1) Python physics, dual-GFM, participation, benchmark, CLI & JSON roundtrip tests (12 tests)
python -m unittest discover -s python/tests -v

# 2) Browser/Node JavaScript engine tests (26 tests including an 18-point Python-vs-JS golden check,
#    LVRT warning-banner trigger flags, synthetic inertia, 2D heatmap, JSON & CSV export)
node web/tests/test_web_engine.js
# Or open web/tests/runner.html directly in any browser!

# 3) Sun 2011 / Wen 2015 / Kundur 1994 benchmarks + analytical Jacobian + cross-architecture matrix
PYTHONPATH=python python -m weak_grid_lab.cli benchmark

# 4) Reproduce a browser-exported Case JSON directly in Python
PYTHONPATH=python python -m weak_grid_lab.cli run-case examples/weak_grid_pll_sso.json

# 5) Rebuild and verify the single-file offline HTML bundle from web/
PYTHONPATH=python python -m weak_grid_lab.bundle
PYTHONPATH=python python -m weak_grid_lab.bundle --check
```

GitHub Actions workflows are included for automated Python + Node.js CI (`.github/workflows/ci.yml`) and automatic GitHub Pages deployment of `web/` (`.github/workflows/pages.yml`). See [CHANGELOG.md](CHANGELOG.md) for release notes.

## Citation

If you use this lab in academic work, cite it through [`CITATION.cff`](CITATION.cff) — GitHub renders a **Cite this repository** button from it — or with:

```bibtex
@software{wu2026weakgrid,
  author  = {Wu, Jiawei},
  title   = {WeakGrid-GFM Lab: Interactive Weak-Grid Stability Laboratory for GFL and Grid-Forming (GFM/VSG & Droop-DVC) Inverters},
  year    = {2026},
  version = {0.3.1},
  url     = {https://github.com/hhxx6666/weak-grid-lab},
  license = {MIT}
}
```

## License

MIT License — see [LICENSE](LICENSE).
