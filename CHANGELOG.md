# Changelog

All notable changes to **WeakGrid-GFM Lab** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.2] - 2026-12-29

### Fixed
- **Exported cases replay at the original disturbance time**: `exportCaseJSON()` writes the event's actual `t_start` instead of pinning it to 0.25 s, importing no longer reschedules the event, and stale injected events are cleared on reset. `weak-grid-lab run-case` simulates up to `max(1.8, t_start + 1.0)` seconds so a disturbance injected late in an interactive session is still evaluated.
- **Stricter `weak-grid-lab/case/v1` validation**: the schema string must match exactly, each section (`grid`, `gfl`, `gfm`, `event`, `solver`, `metadata`) must be an object, and `solver.dt` (20–500 µs) and `event.t_start` must be finite numbers. Invalid case files now exit through the CLI parser with a readable message; the browser importer applies the same checks.
- **Python and JavaScript defaults agree** for implicit disturbance fields (`v_sag = 0.25`, `dp_step = 0.30`, `scr_post = 1.5`).

### Changed
- `bundle.py` only builds from a checkout that contains `web/index.html` (never a sibling directory, and never from an installed wheel), and `pyproject.toml` limits package discovery to `weak_grid_lab*` so tests are no longer packaged.
- READMEs (both languages) now state that the paired `GFM`/`GFL` CSV export is recorded at 500 Hz — one sample every 20 steps of the 10 kHz RK4 solver — and list the current test counts (12 Python, 26 browser).
- Test coverage extended to 12 Python tests and 26 browser-engine tests.

## [0.3.1] - 2026-12-16

### Fixed
- **KPI row no longer wraps at 1280 px**: `.kpi-metrics` is a fixed-minimum 5-column single-row grid with `white-space: nowrap` titles and compact column widths up to 1360 px, so KPI cards keep their height instead of jumping by 36.9 px during a run.
- **Status strip stops flickering during SSO**: large-signal / LVRT alerts are latched for 500 ms (`LARGE_SIG_HOLD_MS`) and cleared immediately on reset or preset switch, removing the ~22 Hz flicker as oscillation peaks cross the threshold.
- **Trip state gets its own branch**: when GFL or GFM diverges, the status strip shows a red `GFL-TRIP` / `GFM-TRIP` warning (`.state-danger`) instead of falling back to the idle "small-signal model valid" message.
- Shorter English sub-bar copy at 1280 px (`Click to jump · White: Re(λ)=0`) and `(N/A)` labels for `droop_dvc` avoid ellipsis truncation and wrapped labels; `charts.js` header comment reworded to a plain module description.

## [0.3.0] - 2026-12-16

### Added
- **Instrument bench layout**: single-row 44 px top bar with a `Data / Export` menu, a fixed 26 px status strip (no canvas shift when LVRT fires), and the four primary controls (`SCR`, `f_PLL`, `J`, `D`) kept above the fold with direct numeric inputs; secondary parameters collapse into an expandable section. The stability-map sub-tabs move to their own sub-bar.
- **Canvas instrumentation**: 17 px per-channel header strips on the oscilloscope so traces no longer collide with titles, wider CH1 frequency range (no 58 Hz clipping), higher-contrast dashed legends, hover cursors and readouts on the oscilloscope, Nyquist, Bode and pole plots, and an edge-clamped marker with a hint label when the operating point lies outside the 2D map range.
- `Q` / `I_g` channel toggles and an `abc` source switch for both machines.

### Changed
- **Neutral instrument styling**: replaced the glowing VSG badge, emoji icons, breathing animations and decorative dots with a neutral dark-gray instrument palette.
- Preset descriptions and both READMEs rewritten in neutral engineering tone (no exclamation marks or promotional phrasing); the export filenames follow the same naming. Added an "Engineering notes & known limitations" section covering the averaged-model assumption, why two GFM architectures are included, and the current validation boundary.
- Refreshed `docs/ui_dashboard.png` (1440×820) and `docs/weak-grid-demo.gif` (15 s, 1080×615, 1.24 MB) from the upgraded bench.

### Fixed
- Dragging sliders no longer freezes the phase map: heatmap recomputation is debounced at 150 ms through `recomputeHeatmapIfVisible()`.
- Removed `text-transform: uppercase` on KPI labels so physical symbols render as `δ (°)` and `f (Hz)`.
- Completed English UI strings: `Model & Scope` dialog, `GFM Map`, `GFM-VI Limit` and the document `<title>`.
- `droop_dvc` now disables `sl_j` and relabels the oscilloscope / phasor plots (`GFM (Droop)`, `E_gfm`).
- `Esc` closes dialogs; injecting a disturbance while paused resumes the run; resetting after an N-1 trip restores the original SCR; `loadPreset()` now syncs `#presetSelect`.

## [0.2.1] - 2026-12-15

### Fixed
- Only mark a trigger edge when it is a real `0 -> 1` transition: the export trigger must fall strictly after the window's first sample, so a window with no disturbance now writes `trigger_event = 0` on every row instead of claiming a trigger at the first sample. `hasExportTriggerEdge()` exposes the same check to the UI.
- Exporting GFL, GFM or the paired CSV from a window without a disturbance edge now shows a dismissible bilingual notice explaining that TraceLab should align on the first sample, or that a disturbance has to be triggered before exporting.

## [0.2.0] - 2026-12-12

### Added
- **Paired GFL / GFM Time-Domain CSV Export (TraceLab CSV Integration)**:
  - Added `TwinLabSimulator.exportInverterCSV("gfl" | "gfm")` producing canonical single-inverter CSVs (`time_s`, `freq_Hz`, `P_pu`, `Q_pu`, `Vp_pu`, `Ig_pu`, `delta_deg`, `trigger_event`, `va..ic`) with automatic `0 -> 1` disturbance trigger markers and diverged `NaN` row filtering so exported pairs drop directly into [TraceLab CSV](https://hhxx6666.github.io/tracelab-csv/).
  - Upgraded the Web topbar CSV control into a bilingual dropdown (`Export GFL/GFM CSV`) supporting paired GFM+GFL download, individual GFM/GFL downloads, combined twin CSV download, and a direct link to TraceLab CSV.
- **CLI Version & Package Metadata**:
  - Added `weak-grid-lab --version` / `-V` (backed by `weak_grid_lab.__version__` synced with `pyproject.toml` / `importlib.metadata`) and `[project.urls]` metadata in `pyproject.toml`.
- **Engineering Baseline & Repository Hygiene**:
  - Added `.gitattributes` marking `dist/weak-grid-lab-standalone.html` as `linguist-generated=true`.
  - Upgraded `.github/workflows/ci.yml` and `.github/workflows/pages.yml` to `actions/checkout@v7` (`persist-credentials: false`), `actions/setup-node@v7`, top-level `permissions: { contents: read }`, OS × Python 3.11/3.12/3.13 test matrix (`ubuntu-latest`, `windows-latest`), Ruff + Biome static checks, and standalone HTML artifact upload.

### Changed
- Cleaned up Python package and test files to pass `ruff check python` with 0 errors and `web/js` to pass `@biomejs/biome` with 0 errors.
- Added prominent GitHub Pages live laboratory and single-file Release links at the top of `README.md` and `README.zh-CN.md`.

## [0.1.0] - 2026-12-10

### Added
- **Dual-Inverter 10 kHz RK4 Real-Time Physics Engine** (`web/js/physics_engine.js` & `python/weak_grid_lab/`):
  - 15-state Grid-Following (GFL) inverter with SRF-PLL, dq current loop, Q-V support, and reactive-priority LVRT.
  - **Two structurally distinct Grid-Forming (GFM) implementations**:
    - `vsg_va` (14 states): Dynamic Virtual Admittance VSG with swing equation ($J, D$), virtual stator ODE, inner current loop, and adaptive VI-LVRT circular current limiter.
    - `droop_dvc` (11 states): P-f / Q-V Droop Direct-Voltage-Controlled GFM with single-loop bridge EMF forming, high-pass transient active damping, and Threshold Virtual Impedance (TVI) fault current limiting.
- **Zero-Dependency In-Browser Linear Algebra & Modal Analysis** (`web/js/math_linalg.js`):
  - Dense `Float64Array` real/complex LU solvers, Francis double-shift QR eigenvalue solver, and complex shifted inverse iteration for left/right eigenvector modal participation factors.
- **4 High-DPI Real-Time Canvas Instruments** (`web/js/charts.js`):
  - Multi-channel Digital Oscilloscope (`dq` Frequency/Power/Voltage/Current + zoomed 3-phase instantaneous `v_abc`/`i_abc` EMT mode).
  - Small-Signal Impedance Stability Analyzer (`Generalized Nyquist GNC`, `dq Impedance Bode`, `s-Plane Poles + Participation Factor Bars`, and interactive click-to-jump `2D Stability Phase Map`).
  - Power-Angle Trajectory (`δ-Δf` Phase Portrait & `P-δ` Static/Transient Limit Curve with SEP/UEP).
  - Synchronous Rotating Phasor Diagram ($V_g$-aligned $D$-$Q$ frame with $I_{\max}$ & LVRT threshold circles).
- **Runtime Large-Signal / LVRT Scope-of-Validity Warning Banner** (`#largeSignalBanner`):
  - Automatically alerts users during active LVRT or current/voltage saturation that linear small-signal criteria do not apply.
- **External Literature Benchmark & Precision Audit Suite** (`python/weak_grid_lab/benchmarks.py`):
  - Sun (2011) / Wen et al. (2015) analytical dq impedance critical SCR match (`< 0.95%` relative error).
  - Kundur (1994, Ch. 12) analytical 2nd-order swing frequency match (`0.45%–1.47%`) with physical explanation of damping gap.
  - Exact closed-form 11×11 analytical Jacobian vs. central-difference ($\varepsilon = 10^{-6}$) audit (`< 5×10⁻⁷`).
  - Cross-architecture robustness matrix across all 6 curated presets (GFL vs. GFM-VSG vs. GFM-Droop).
- **Automated Cross-Language Verification & CI/CD**:
  - 10 Python `unittest` verification tests + 23 zero-dependency JavaScript tests (including 18-point Python-vs-JS golden verification) runnable in both Node.js CI and browser (`web/tests/runner.html`).
  - Reproducible Case JSON export/import (`weak-grid-lab/case/v1`) shared between Web UI and Python CLI (`run-case`).
  - GitHub Actions CI workflow (`.github/workflows/ci.yml`), GitHub Pages auto-deploy workflow (`.github/workflows/pages.yml`), and single-file offline bundle (`dist/weak-grid-lab-standalone.html`).
