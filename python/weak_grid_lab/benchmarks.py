"""
External Literature Benchmarks & Analytical Jacobian Verification:

1. Sun (2011) IEEE TPEL / Wen et al. (2015) IEEE TPEL Analytical D-Q Impedance
   Benchmark for GFL Weak-Grid Critical SCR (independent closed-form transfer
   matrix vs. full 15-state nonlinear ODE Jacobian eigenvalues).
2. Kundur (1994, Ch. 12) Analytical 2nd-Order Swing Equation Modal Benchmark
   for GFM/VSG (f_n, zeta vs. full 14-state nonlinear ODE eigenvalues).
3. Exact Closed-Form Analytical 11x11 Jacobian vs. Central-Difference Jacobian
   (eps = 1e-6) precision audit for GFM-Droop (droop_dvc).
4. Cross-Architecture Robustness Matrix: GFL vs GFM-VSG (vsg_va) vs GFM-Droop (droop_dvc).
"""

from __future__ import annotations

import math
from dataclasses import replace
from typing import Dict, List, Tuple
import numpy as np

from .analysis import analyze_small_signal, linearize_closed_loop
from .models import GFLParams, GFMParams, GridParams, dq_from_DQ
from .presets import PRESETS
from .solver import _gfl_gains, gfl_equilibrium, gfm_equilibrium, solve_pcc_power_flow


# ---------------------------------------------------------------------------
# 1. Independent Closed-Form Wen (2015) / Sun (2011) Analytical GFL Admittance
# ---------------------------------------------------------------------------

def wen2015_analytical_gfl_admittance(
    grid: GridParams,
    p: GFLParams,
    omega_rad_s: float,
) -> Tuple[np.ndarray, float]:
    """
    Independent closed-form frequency-domain 2x2 dq admittance Y_gfl(jw) in the
    steady-state PCC-voltage-aligned d-q frame following:
      - J. Sun, IEEE Trans. Power Electron., vol. 26, no. 11, pp. 3075-3077, 2011.
      - B. Wen, D. Boroyevich, R. Burgos, P. Mattavelli, Z. Shen, IEEE Trans.
        Power Electron., vol. 30, no. 10, pp. 5952-5963, 2015 (Eq. 9-17).

    Does NOT call the ODE solver or numerical Jacobian; uses only analytical
    transfer functions evaluated at the analytical load-flow operating point.
    """
    wb = grid.omega_b
    s = 1j * omega_rad_s
    kp_pll, ki_pll, kp_i, ki_i = _gfl_gains(grid, p)

    # Analytical load-flow equilibrium in PCC-aligned d-q frame (v_pq0 = 0)
    v_p, i_g, _ = solve_pcc_power_flow(grid, p.p_ref, p.q_ref, p.k_qv)
    v_c = v_p / complex(1.0, grid.r_d * grid.c_f)
    i_c = complex(0.0, grid.c_f) * v_c
    i_f = i_g + i_c
    v_i = v_p + complex(grid.r_f, grid.l_f) * i_f

    theta_p0 = math.atan2(v_p.imag, v_p.real)
    v_pd0 = abs(v_p)
    i_fd0, i_fq0 = dq_from_DQ(i_f.real, i_f.imag, theta_p0)
    v_id0, v_iq0 = dq_from_DQ(v_i.real, v_i.imag, theta_p0)

    # 1) SRF-PLL closed-loop angle transfer function: d_delta / d_vpq
    #    delta(s) = (kp_pll + ki_pll/s) / s * (v_pq - v_pd0 * delta)
    #    => G_pll(s) = (kp_pll*s + ki_pll) / (s^2 + v_pd0*kp_pll*s + v_pd0*ki_pll)
    G_pll = (kp_pll * s + ki_pll) / (s * s + v_pd0 * kp_pll * s + v_pd0 * ki_pll)
    # PLL frequency deviation transfer: d(dw_pu) / d_vpq = (s / wb) * G_pll
    G_w_pll = (s / wb) * G_pll

    # 2) Inner current PI controller & decoupling
    G_ci = kp_i + ki_i / s
    G_ff = p.k_ff / (1.0 + s * p.tau_ff)

    # 3) Outer power / voltage magnitude loop sensitivity: d(i_ref) / d(v_pd)
    #    v_p_filt = v_pd / (1 + s*tau_v), i_d_cmd = P / v_p_filt, i_q_cmd = -(Q + k_qv*(V_g - v_p_filt)) / v_p_filt
    #    d(i_d_cmd)/dv = -P / v^2,  d(i_q_cmd)/dv = (Q + k_qv*V_g) / v^2
    H_v = 1.0 / (1.0 + s * p.tau_v)
    H_p = 1.0 / (1.0 + s * p.tau_p)
    did_dv = -(p.p_ref / (v_pd0 * v_pd0)) * H_v * H_p
    diq_dv = ((p.q_ref + p.k_qv * grid.v_g) / (v_pd0 * v_pd0)) * H_v * H_p
    G_pv = np.array([[did_dv, 0.0], [diq_dv, 0.0]], dtype=np.complex128)

    # 4) Plant inductor impedance in synchronous d-q frame:
    #    Z_L(s) * di_f = dv_i - dv_p
    Z_L = np.array([
        [grid.r_f + s * grid.l_f / wb, -grid.l_f],
        [grid.l_f, grid.r_f + s * grid.l_f / wb],
    ], dtype=np.complex128)

    # Controller decoupling cancels off-diagonal (-L_f, +L_f) in Z_L:
    # dv_i = (G_ff - G_ci*0)*dv_p_c + G_ci*(di_ref - di_f_c) + G_dec_c*di_f_c + (rot terms)*d_delta + (w_pu*L_f terms)*dw_pu
    # Linearizing Park & inverse Park rotations (Wen 2015 Eq. 11-15):
    #   v_p_c = v_p + [0, -v_pd0]^T * d_delta
    #   i_f_c = i_f + [i_fq0, -i_fd0]^T * d_delta
    #   v_i   = v_i_c + [-v_iq0, v_id0]^T * d_delta
    # Combine into M_i * di_f = M_v * dv_p => Y_L(s) = -di_f / dv_p = -M_i^{-1} M_v
    G_dec = np.array([[0.0, -grid.l_f], [grid.l_f, 0.0]], dtype=np.complex128)
    M_i = Z_L + G_ci * np.eye(2, dtype=np.complex128) - G_dec

    # Direct voltage terms on RHS (for dv_i - dv_p):
    #   dv_i_direct = G_ff * dv_p + G_ci * G_pv * dv_p
    M_v = (G_ff - 1.0) * np.eye(2, dtype=np.complex128) + G_ci * G_pv

    # PLL angle & frequency coupling terms (multiply d_vpq = [0, 1] * dv_p):
    #   from v_p_c rotation: G_ff * [0, -v_pd0]^T
    #   from i_f_c rotation in -G_ci*i_f_c + G_dec*i_f_c: (-G_ci*I + G_dec) * [i_fq0, -i_fd0]^T
    #   from w_pu decoupling term [-L_f*i_fq0, +L_f*i_fd0]^T * G_w_pll
    #   from inverse Park rotation of bridge voltage: [-v_iq0, v_id0]^T
    col_delta = (
        np.array([0.0, -G_ff * v_pd0], dtype=np.complex128)
        + (-G_ci * np.eye(2) + G_dec) @ np.array([i_fq0, -i_fd0], dtype=np.complex128)
        + np.array([-v_iq0, v_id0], dtype=np.complex128)
    ) * G_pll + np.array([-grid.l_f * i_fq0, grid.l_f * i_fd0], dtype=np.complex128) * G_w_pll

    M_v[:, 1] += col_delta

    # Passive admittance into inverter bridge branch (i_f flowing out => Y_bridge = -di_f/dv_p)
    Y_bridge = -np.linalg.solve(M_i, M_v)

    # Shunt LC filter capacitor branch with series damping resistor R_d:
    #   Z_c_branch(s) = R_d*I + Y_C(s)^{-1}, where Y_C(s) = (s*C_f/wb)*I + [0, -C_f; C_f, 0]
    Y_C = np.array([
        [s * grid.c_f / wb, -grid.c_f],
        [grid.c_f, s * grid.c_f / wb],
    ], dtype=np.complex128)
    Z_c_branch = grid.r_d * np.eye(2, dtype=np.complex128) + np.linalg.inv(Y_C)
    Y_shunt = np.linalg.inv(Z_c_branch)

    # Total passive admittance at PCC looking into inverter + filter
    Y_total = Y_bridge + Y_shunt
    return Y_total, theta_p0


def sun2011_critical_scr_analytical(
    f_pll: float,
    xr_ratio: float = 8.0,
    p_ref: float = 0.80,
    scr_lo: float = 1.15,
    scr_hi: float = 6.0,
) -> Tuple[float, float]:
    """
    Find critical SCR where Sun (2011) / Wen (2015) Generalized Nyquist Criterion
    crosses marginal stability (min phase margin crosses 0 deg / (-1, j0) encirclement)
    purely from the independent analytical impedance model.
    Returns (scr_crit, f_crit_hz).
    """
    freqs = np.logspace(math.log10(2.0), math.log10(150.0), 120)

    def is_unstable_gnc(scr: float) -> Tuple[bool, float]:
        grid = GridParams(scr=scr, xr_ratio=xr_ratio)
        p = GFLParams(p_ref=p_ref, f_pll=f_pll)
        wb = grid.omega_b
        # Count winding of det(I + Z_g(jw) Y_wen(jw)) = (1+lam1)(1+lam2) around origin
        # Equivalently track argument change of det(I + L(jw)) from w=0+ to w=inf
        prev_ang = None
        total_dtheta = 0.0
        min_det = 1e9
        f_min = 0.0
        for f in freqs:
            w = 2.0 * math.pi * f
            Y_w, _ = wen2015_analytical_gfl_admittance(grid, p, w)
            Z_g = np.array([
                [grid.r_g + 1j * w * grid.x_g / wb, -grid.x_g],
                [grid.x_g, grid.r_g + 1j * w * grid.x_g / wb],
            ], dtype=np.complex128)
            M = np.eye(2, dtype=np.complex128) + Z_g @ Y_w
            det_val = M[0, 0] * M[1, 1] - M[0, 1] * M[1, 0]
            if abs(det_val) < min_det:
                min_det = abs(det_val)
                f_min = float(f)
            ang = math.atan2(det_val.imag, det_val.real)
            if prev_ang is not None:
                d = ang - prev_ang
                while d > math.pi:
                    d -= 2.0 * math.pi
                while d < -math.pi:
                    d += 2.0 * math.pi
                total_dtheta += d
            prev_ang = ang
        # Clockwise encirclement => net negative phase change (~ -2*pi for complex conjugate RHP pair)
        return total_dtheta < -math.pi, f_min

    lo, hi = scr_lo, scr_hi
    f_crit = 0.0
    for _ in range(18):
        mid = 0.5 * (lo + hi)
        unst, fm = is_unstable_gnc(mid)
        f_crit = fm
        if unst:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi), f_crit


def ode_critical_scr(
    f_pll: float,
    xr_ratio: float = 8.0,
    p_ref: float = 0.80,
    scr_lo: float = 1.15,
    scr_hi: float = 6.0,
) -> Tuple[float, float]:
    """Find critical SCR where full 15-state GFL ODE max(Re(lambda)) crosses 0."""
    lo, hi = scr_lo, scr_hi
    f_crit = 0.0
    for _ in range(18):
        mid = 0.5 * (lo + hi)
        an = analyze_small_signal(
            "gfl",
            GridParams(scr=mid, xr_ratio=xr_ratio),
            GFLParams(p_ref=p_ref, f_pll=f_pll),
            eigenvalues_only=True,
        )
        f_crit = an["least_damped_freq_hz"]
        if an["max_real"] > 0.0:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi), f_crit


# ---------------------------------------------------------------------------
# 2. Kundur (1994, Ch. 12) Analytical 2nd-Order Swing Equation Benchmark
# ---------------------------------------------------------------------------

def kundur1994_vsg_benchmark(grid: GridParams, p: GFMParams) -> Dict[str, float]:
    """
    Compare classical 2nd-order swing equation analytical (f_n, zeta)
    against full 14-state nonlinear VSG eigenvalues.
    """
    an = analyze_small_signal("gfm", grid, p, eigenvalues_only=True)
    x0, _ = gfm_equilibrium(grid, p)
    delta0 = float(x0[6])
    q0 = float(x0[9])
    e0 = max(0.6, min(1.25, p.v_ref + p.k_q * (p.q_ref - q0)))
    x_tot = grid.x_g + p.x_v
    ks = (e0 * grid.v_g / x_tot) * math.cos(delta0)
    wn_anal = math.sqrt(grid.omega_b * ks / p.j_virt)
    zeta_anal = p.d_virt / (2.0 * math.sqrt(grid.omega_b * ks * p.j_virt))
    fn_anal = wn_anal / (2.0 * math.pi)
    fd_anal = fn_anal * math.sqrt(max(0.0, 1.0 - zeta_anal * zeta_anal))
    return {
        "scr": grid.scr,
        "j_virt": p.j_virt,
        "d_virt": p.d_virt,
        "f_kundur_hz": fd_anal,
        "zeta_kundur": zeta_anal,
        "f_ode_hz": an["least_damped_freq_hz"],
        "zeta_ode": an["least_damped_zeta"],
        "f_rel_err_pct": 100.0 * abs(fd_anal - an["least_damped_freq_hz"]) / max(fd_anal, 1e-6),
    }


# ---------------------------------------------------------------------------
# 3. Exact Closed-Form Analytical 11x11 Jacobian vs. Central-Difference Audit
# ---------------------------------------------------------------------------

def analytical_jacobian_droop_dvc(
    grid: GridParams,
    p: GFMParams,
    x0: np.ndarray,
) -> np.ndarray:
    """
    Exact closed-form analytical 11x11 Jacobian df/dx for GFM-Droop (droop_dvc)
    in unsaturated normal operation (validating central-difference eps=1e-6 accuracy).
    States: [i_fD, i_fQ, v_cD, v_cQ, i_gD, i_gQ, delta, p_filt, q_filt, i_fd_lpf, i_fq_lpf]
    """
    wb = grid.omega_b
    r_g, x_g = grid.r_g, grid.x_g
    l_f, r_f, c_f, r_d = grid.l_f, grid.r_f, grid.c_f, grid.r_d

    i_fD, i_fQ = x0[0], x0[1]
    v_cD, v_cQ = x0[2], x0[3]
    i_gD, i_gQ = x0[4], x0[5]
    delta = x0[6]
    p_filt, q_filt = x0[7], x0[8]
    i_fd_lpf, i_fq_lpf = x0[9], x0[10]

    c = math.cos(delta)
    s = math.sin(delta)
    i_fd = i_fD * c + i_fQ * s
    i_fq = -i_fD * s + i_fQ * c

    v_pD = v_cD + r_d * (i_fD - i_gD)
    v_pQ = v_cQ + r_d * (i_fQ - i_gQ)

    e_emf = p.v_ref + p.k_q * (p.q_ref - q_filt)
    r_va = max(0.0, p.r_v - r_f)
    x_va = max(0.0, p.x_v - l_f)
    r_eff = r_va + p.r_ad

    # Bridge voltage in dq:
    #   v_id = e_emf - r_eff * i_fd + x_va * i_fq + r_ad * i_fd_lpf
    #   v_iq =       - r_eff * i_fq - x_va * i_fd + r_ad * i_fq_lpf
    # Transform to D-Q: v_i = R(delta) v_idq
    # Note R(delta) * [-r_eff, x_va; -x_va, -r_eff] * R(-delta) = [-r_eff, x_va; -x_va, -r_eff] (rotation invariant!)
    # So:
    #   v_iD = e_emf*c - r_eff*i_fD + x_va*i_fQ + r_ad*(i_fd_lpf*c - i_fq_lpf*s)
    #   v_iQ = e_emf*s - r_eff*i_fQ - x_va*i_fD + r_ad*(i_fd_lpf*s + i_fq_lpf*c)
    J = np.zeros((11, 11), dtype=np.float64)

    # Row 0: d(i_fD)/dt = (wb/l_f) * (v_iD - v_pD - r_f*i_fD + l_f*i_fQ)
    k_lf = wb / l_f
    J[0, 0] = k_lf * (-r_eff - r_d - r_f)
    J[0, 1] = k_lf * (x_va + l_f)
    J[0, 2] = -k_lf
    J[0, 4] = k_lf * r_d
    J[0, 6] = k_lf * (-e_emf * s + p.r_ad * (-i_fd_lpf * s - i_fq_lpf * c))
    J[0, 8] = k_lf * (-p.k_q * c)
    J[0, 9] = k_lf * (p.r_ad * c)
    J[0, 10] = k_lf * (-p.r_ad * s)

    # Row 1: d(i_fQ)/dt = (wb/l_f) * (v_iQ - v_pQ - r_f*i_fQ - l_f*i_fD)
    J[1, 0] = k_lf * (-x_va - l_f)
    J[1, 1] = k_lf * (-r_eff - r_d - r_f)
    J[1, 3] = -k_lf
    J[1, 5] = k_lf * r_d
    J[1, 6] = k_lf * (e_emf * c + p.r_ad * (i_fd_lpf * c - i_fq_lpf * s))
    J[1, 8] = k_lf * (-p.k_q * s)
    J[1, 9] = k_lf * (p.r_ad * s)
    J[1, 10] = k_lf * (p.r_ad * c)

    # Row 2..3: d(v_cD, v_cQ)/dt
    k_cf = wb / c_f
    J[2, 0] = k_cf;  J[2, 3] = wb;  J[2, 4] = -k_cf
    J[3, 1] = k_cf;  J[3, 2] = -wb; J[3, 5] = -k_cf

    # Row 4..5: d(i_gD, i_gQ)/dt = (wb/x_g) * (v_p - v_g - r_g*i_g +/- x_g*i_g)
    k_xg = wb / x_g
    J[4, 0] = k_xg * r_d; J[4, 2] = k_xg; J[4, 4] = k_xg * (-r_d - r_g); J[4, 5] = wb
    J[5, 1] = k_xg * r_d; J[5, 3] = k_xg; J[5, 4] = -wb;                 J[5, 5] = k_xg * (-r_d - r_g)

    # Row 6: d(delta)/dt = wb * (p_ref - p_filt) / D
    J[6, 7] = -wb / max(p.d_virt, 0.5)

    # Row 7: d(p_filt)/dt = (v_pD*i_gD + v_pQ*i_gQ - p_filt) / tau_p_droop
    inv_tp = 1.0 / max(p.tau_p_droop, 2e-3)
    J[7, 0] = inv_tp * (r_d * i_gD)
    J[7, 1] = inv_tp * (r_d * i_gQ)
    J[7, 2] = inv_tp * i_gD
    J[7, 3] = inv_tp * i_gQ
    J[7, 4] = inv_tp * (v_pD - r_d * i_gD)
    J[7, 5] = inv_tp * (v_pQ - r_d * i_gQ)
    J[7, 7] = -inv_tp

    # Row 8: d(q_filt)/dt = (v_pQ*i_gD - v_pD*i_gQ - q_filt) / tau_q
    inv_tq = 1.0 / max(p.tau_q, 2e-3)
    J[8, 0] = inv_tq * (-r_d * i_gQ)
    J[8, 1] = inv_tq * (r_d * i_gD)
    J[8, 2] = inv_tq * (-i_gQ)
    J[8, 3] = inv_tq * i_gD
    J[8, 4] = inv_tq * (v_pQ + r_d * i_gQ)
    J[8, 5] = inv_tq * (-v_pD - r_d * i_gD)
    J[8, 8] = -inv_tq

    # Row 9..10: d(i_fd_lpf, i_fq_lpf)/dt = (i_fdq - i_fdq_lpf) / tau_ad
    inv_tad = 1.0 / max(p.tau_ad, 1e-3)
    J[9, 0] = inv_tad * c;  J[9, 1] = inv_tad * s;  J[9, 6] = inv_tad * i_fq;  J[9, 9] = -inv_tad
    J[10, 0] = -inv_tad * s; J[10, 1] = inv_tad * c; J[10, 6] = -inv_tad * i_fd; J[10, 10] = -inv_tad
    return J


def verify_analytical_vs_fd_jacobian(
    grid: GridParams | None = None,
    p: GFMParams | None = None,
) -> Dict[str, float]:
    """Compare exact analytical 11x11 Jacobian against central-difference (eps=1e-6)."""
    if grid is None:
        grid = GridParams(scr=3.0, xr_ratio=7.0)
    if p is None:
        p = GFMParams(variant="droop_dvc", p_ref=0.8, d_virt=20.0, x_v=0.15)
    x0, ok = gfm_equilibrium(grid, p)
    J_anal = analytical_jacobian_droop_dvc(grid, p, x0)
    J_fd = linearize_closed_loop("gfm", grid, p, x0)
    max_entry_err = float(np.max(np.abs(J_anal - J_fd)))

    e_anal = np.sort_complex(np.linalg.eigvals(J_anal))
    e_fd = np.sort_complex(np.linalg.eigvals(J_fd))
    max_eig_err = float(np.max(np.abs(e_anal - e_fd)))
    return {
        "eq_ok": ok,
        "max_entry_abs_err": max_entry_err,
        "max_eig_abs_err": max_eig_err,
    }


def cross_architecture_matrix() -> List[Dict]:
    """
    4. Cross-Architecture Robustness Matrix across all 6 presets comparing:
       GFL (SRF-PLL) vs GFM-VSG (vsg_va) vs GFM-Droop (droop_dvc).
    """
    rows: List[Dict] = []
    for key, pr in PRESETS.items():
        gfm_dvc = replace(pr.gfm, variant="droop_dvc")
        an_gfl = analyze_small_signal("gfl", pr.grid, pr.gfl)
        an_vsg = analyze_small_signal("gfm", pr.grid, pr.gfm)
        an_dvc = analyze_small_signal("gfm", pr.grid, gfm_dvc)
        rows.append({
            "preset": key,
            "scr": pr.grid.scr,
            "gfl_status": an_gfl["status"],
            "gfl_max_real": an_gfl["max_real"],
            "gfl_pm_deg": an_gfl["phase_margin_deg"],
            "gfl_f_dom_hz": an_gfl["least_damped_freq_hz"],
            "vsg_status": an_vsg["status"],
            "vsg_max_real": an_vsg["max_real"],
            "vsg_pm_deg": an_vsg["phase_margin_deg"],
            "vsg_f_dom_hz": an_vsg["least_damped_freq_hz"],
            "droop_status": an_dvc["status"],
            "droop_max_real": an_dvc["max_real"],
            "droop_pm_deg": an_dvc["phase_margin_deg"],
            "droop_f_dom_hz": an_dvc["least_damped_freq_hz"],
        })
    return rows


def run_all_benchmarks() -> Dict:
    """Execute all 4 benchmark & verification sections and return structured report."""
    sun_rows = []
    for f_pll, xr in [(12.0, 8.0), (20.0, 8.0), (35.0, 8.0), (20.0, 4.0)]:
        scr_a, f_a = sun2011_critical_scr_analytical(f_pll, xr_ratio=xr, p_ref=0.80)
        scr_o, f_o = ode_critical_scr(f_pll, xr_ratio=xr, p_ref=0.80)
        sun_rows.append({
            "f_pll": f_pll,
            "xr_ratio": xr,
            "scr_crit_wen_sun": scr_a,
            "scr_crit_ode": scr_o,
            "scr_err_pct": 100.0 * abs(scr_a - scr_o) / max(scr_o, 1e-6),
            "f_crit_wen_sun": f_a,
            "f_crit_ode": f_o,
        })

    kundur_rows = [
        kundur1994_vsg_benchmark(GridParams(scr=8.0), GFMParams(j_virt=6.0, d_virt=25.0, x_v=0.15)),
        kundur1994_vsg_benchmark(GridParams(scr=3.0), GFMParams(j_virt=6.0, d_virt=25.0, x_v=0.15)),
        kundur1994_vsg_benchmark(GridParams(scr=1.5), GFMParams(j_virt=6.0, d_virt=25.0, x_v=0.15)),
    ]

    jac_audit = verify_analytical_vs_fd_jacobian()
    cross_arch = cross_architecture_matrix()

    return {
        "sun2011_wen2015": sun_rows,
        "kundur1994": kundur_rows,
        "jacobian_audit": jac_audit,
        "cross_architecture": cross_arch,
    }
