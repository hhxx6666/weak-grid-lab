"""
Small-Signal Stability Analysis Engine:
1. Exact numerical Jacobian linearization of full closed-loop GFL/GFM ODEs -> s-plane eigenvalues.
2. Exact open-PCC inverter+LC filter state-space linearization -> 2x2 dq admittance Y_inv(jw)
   and impedance Z_inv(jw) = Y_inv(jw)^{-1}.
3. Generalized Nyquist Criterion (GNC) characteristic loci:
   - GFL (Norton/current-source form): L_GFL(jw) = Z_g(jw) @ Y_GFL(jw)
   - GFM (Thevenin/voltage-source form): L_GFM(jw) = Y_g(jw) @ Z_GFM(jw)
4. PCC-voltage-aligned dq Impedance Bode data (Z_dd, Z_qq vs Z_g).
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple
import numpy as np

from .models import GFLParams, GFMParams, GridParams
from .solver import (
    gfl_control_step,
    gfl_equilibrium,
    gfl_rhs,
    gfm_control_step,
    gfm_droop_control_step,
    gfm_equilibrium,
    gfm_rhs,
    state_names_for,
)


def _grid_impedance_dq(grid: GridParams, omega_rad_s: float) -> np.ndarray:
    """2x2 Grid Thevenin impedance matrix Z_g(j*omega) in synchronous D-Q frame."""
    s = 1j * omega_rad_s
    r_g = grid.r_g
    x_g = grid.x_g
    z_diag = r_g + s * (x_g / grid.omega_b)
    return np.array([
        [z_diag, -x_g],
        [x_g, z_diag],
    ], dtype=np.complex128)


def _open_pcc_subsystem_gfl(
    x_sub: np.ndarray,
    v_p: np.ndarray,
    grid: GridParams,
    p: GFLParams,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Open-PCC Inverter+LC Filter subsystem for GFL.
    x_sub excludes (i_gD, i_gQ) -> 13 states:
      [i_fD, i_fQ, v_cD, v_cQ, delta_pll, x_pll, v_p_filt, i_d_ref_f, i_q_ref_f,
       x_id, x_iq, v_pd_ff, v_pq_ff]
    Input u = [v_pD, v_pQ]
    Output y = [i_gD, i_gQ] (net current injected INTO the grid at PCC).
    """
    wb = grid.omega_b
    i_fD, i_fQ = x_sub[0], x_sub[1]
    v_cD, v_cQ = x_sub[2], x_sub[3]
    v_pD, v_pQ = v_p[0], v_p[1]

    # From v_p = v_c + r_d * i_c  =>  i_c = (v_p - v_c) / r_d
    i_cD = (v_pD - v_cD) / grid.r_d
    i_cQ = (v_pQ - v_cQ) / grid.r_d
    i_gD = i_fD - i_cD
    i_gQ = i_fQ - i_cQ

    # Build full state view for shared gfl_control_step
    x_full = np.empty(15, dtype=np.float64)
    x_full[0:4] = x_sub[0:4]
    x_full[4] = i_gD
    x_full[5] = i_gQ
    x_full[6:] = x_sub[4:]

    v_iD, v_iQ, d_ctrl, _ = gfl_control_step(x_full, grid, p, v_pD, v_pQ, i_fD, i_fQ, 0.0)

    dx = np.empty(13, dtype=np.float64)
    dx[0] = (wb / grid.l_f) * (v_iD - v_pD - grid.r_f * i_fD + grid.l_f * i_fQ)
    dx[1] = (wb / grid.l_f) * (v_iQ - v_pQ - grid.r_f * i_fQ - grid.l_f * i_fD)
    dx[2] = (wb / grid.c_f) * (i_cD + grid.c_f * v_cQ)
    dx[3] = (wb / grid.c_f) * (i_cQ - grid.c_f * v_cD)
    dx[4:] = d_ctrl
    return dx, np.array([i_gD, i_gQ], dtype=np.float64)


def _open_pcc_subsystem_gfm(
    x_sub: np.ndarray,
    v_p: np.ndarray,
    grid: GridParams,
    p: GFMParams,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Open-PCC Inverter+LC Filter subsystem for GFM ('vsg_va' = 12 states, 'droop_dvc' = 9 states).
    """
    wb = grid.omega_b
    i_fD, i_fQ = x_sub[0], x_sub[1]
    v_cD, v_cQ = x_sub[2], x_sub[3]
    v_pD, v_pQ = v_p[0], v_p[1]

    i_cD = (v_pD - v_cD) / grid.r_d
    i_cQ = (v_pQ - v_cQ) / grid.r_d
    i_gD = i_fD - i_cD
    i_gQ = i_fQ - i_cQ

    x_full = np.empty(len(x_sub) + 2, dtype=np.float64)
    x_full[0:4] = x_sub[0:4]
    x_full[4] = i_gD
    x_full[5] = i_gQ
    x_full[6:] = x_sub[4:]

    if p.variant == "droop_dvc":
        v_iD, v_iQ, d_ctrl, _ = gfm_droop_control_step(
            x_full, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, 0.0
        )
    else:
        v_iD, v_iQ, d_ctrl, _ = gfm_control_step(
            x_full, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, 0.0
        )

    dx = np.empty(len(x_sub), dtype=np.float64)
    dx[0] = (wb / grid.l_f) * (v_iD - v_pD - grid.r_f * i_fD + grid.l_f * i_fQ)
    dx[1] = (wb / grid.l_f) * (v_iQ - v_pQ - grid.r_f * i_fQ - grid.l_f * i_fD)
    dx[2] = (wb / grid.c_f) * (i_cD + grid.c_f * v_cQ)
    dx[3] = (wb / grid.c_f) * (i_cQ - grid.c_f * v_cD)
    dx[4:] = d_ctrl
    return dx, np.array([i_gD, i_gQ], dtype=np.float64)


def linearize_closed_loop(
    mode: str,
    grid: GridParams,
    params,
    x0: np.ndarray,
) -> np.ndarray:
    """Central-difference Jacobian A = df/dx of the full closed-loop system."""
    rhs = (
        (lambda xv: gfl_rhs(0.0, xv, grid, params, None)[0])
        if mode == "gfl"
        else (lambda xv: gfm_rhs(0.0, xv, grid, params, None)[0])
    )
    n = len(x0)
    A = np.empty((n, n), dtype=np.float64)
    eps = 1e-6
    for j in range(n):
        xp = x0.copy()
        xm = x0.copy()
        xp[j] += eps
        xm[j] -= eps
        A[:, j] = (rhs(xp) - rhs(xm)) / (2.0 * eps)
    return A


def linearize_open_pcc(
    mode: str,
    grid: GridParams,
    params,
    x0: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, float]:
    """
    Linearize open-PCC inverter+filter subsystem around equilibrium x0.
    Returns (A, B, C, D, theta_p0) where:
        dx_sub = A x_sub + B v_p
        i_g    = C x_sub + D v_p
    and passive admittance Y_inv(s) = -(C (sI - A)^{-1} B + D).
    """
    i_cD0 = x0[0] - x0[4]
    i_cQ0 = x0[1] - x0[5]
    v_p0 = np.array([x0[2] + grid.r_d * i_cD0, x0[3] + grid.r_d * i_cQ0], dtype=np.float64)
    theta_p0 = math.atan2(v_p0[1], v_p0[0])

    x_sub0 = np.concatenate([x0[0:4], x0[6:]])
    sub_fn = (
        (lambda xs, vp: _open_pcc_subsystem_gfl(xs, vp, grid, params))
        if mode == "gfl"
        else (lambda xs, vp: _open_pcc_subsystem_gfm(xs, vp, grid, params))
    )

    n = len(x_sub0)
    A = np.empty((n, n), dtype=np.float64)
    C = np.empty((2, n), dtype=np.float64)
    B = np.empty((n, 2), dtype=np.float64)
    D = np.empty((2, 2), dtype=np.float64)
    eps = 1e-6

    for j in range(n):
        xp = x_sub0.copy()
        xm = x_sub0.copy()
        xp[j] += eps
        xm[j] -= eps
        fxp, yp = sub_fn(xp, v_p0)
        fxm, ym = sub_fn(xm, v_p0)
        A[:, j] = (fxp - fxm) / (2.0 * eps)
        C[:, j] = (yp - ym) / (2.0 * eps)

    for k in range(2):
        vp_p = v_p0.copy()
        vp_m = v_p0.copy()
        vp_p[k] += eps
        vp_m[k] -= eps
        fxp, yp = sub_fn(x_sub0, vp_p)
        fxm, ym = sub_fn(x_sub0, vp_m)
        B[:, k] = (fxp - fxm) / (2.0 * eps)
        D[:, k] = (yp - ym) / (2.0 * eps)

    return A, B, C, D, theta_p0


def compute_participation_factors(
    A_cl: np.ndarray,
    state_names: List[str],
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Compute sorted eigenvalues and normalized modal participation matrix P[k, i],
    where P[k, i] = |V[k, i] * W[i, k]| / sum_m |V[m, i] * W[i, m]|
    measures relative participation of state k in mode i (Kundur 1994, §12.3.1).
    """
    vals, V = np.linalg.eig(A_cl)
    order = np.argsort(-vals.real)
    vals = vals[order]
    V = V[:, order]
    try:
        W = np.linalg.inv(V)
        raw = np.abs(V * W.T)
        col_sums = np.sum(raw, axis=0, keepdims=True)
        col_sums = np.where(col_sums > 1e-15, col_sums, 1.0)
        P = raw / col_sums
    except np.linalg.LinAlgError:
        raw = np.abs(V) ** 2
        col_sums = np.sum(raw, axis=0, keepdims=True)
        P = raw / np.where(col_sums > 1e-15, col_sums, 1.0)
    return vals, P


def analyze_small_signal(
    mode: str,
    grid: GridParams,
    params,
    freqs_hz: np.ndarray | None = None,
    eigenvalues_only: bool = False,
) -> Dict:
    """
    Perform complete small-signal stability analysis for GFL or GFM:
    - Equilibrium & closed-loop eigenvalues + modal participation factors
    - Dominant oscillatory/unstable mode (freq, damping ratio, max real part, top states)
    - Impedance Bode curves (PCC-aligned Z_dd, Z_qq vs Z_g)
    - Generalized Nyquist characteristic loci lambda_1(jw), lambda_2(jw)
    - Phase margin & minimum distance to (-1, j0)
    """
    if freqs_hz is None:
        freqs_hz = np.logspace(math.log10(0.5), math.log10(400.0), 140)

    if mode == "gfl":
        x0, eq_ok = gfl_equilibrium(grid, params)
    else:
        x0, eq_ok = gfm_equilibrium(grid, params)

    names = state_names_for(mode, params)
    A_cl = linearize_closed_loop(mode, grid, params, x0)
    eigs, P_mat = compute_participation_factors(A_cl, names)

    max_real = float(eigs[0].real) if len(eigs) else 0.0
    dom_eig = eigs[0]
    dom_freq_hz = abs(float(dom_eig.imag)) / (2.0 * math.pi)
    dom_mag = abs(dom_eig)
    dom_zeta = (-float(dom_eig.real) / dom_mag) if dom_mag > 1e-9 else 1.0

    # Dominant oscillatory mode closest to the imaginary axis in the sub-synchronous/control band (0.2 - 120 Hz)
    osc_indices = [i for i, e in enumerate(eigs) if 1.2 < e.imag < 2.0 * math.pi * 120.0]
    if not osc_indices:
        osc_indices = [i for i, e in enumerate(eigs) if e.imag > 1.0]
    if osc_indices:
        ld_idx = max(osc_indices, key=lambda idx: float(eigs[idx].real))
    else:
        ld_idx = 0
    least_damped = eigs[ld_idx]

    # Top participating states for the dominant oscillatory mode
    pf_col = P_mat[:, ld_idx]
    pf_order = np.argsort(-pf_col)
    top_participation = [
        {"state": names[int(k)], "factor": float(pf_col[int(k)])}
        for k in pf_order[:6]
    ]

    if eigenvalues_only:
        status = (
            "UNSTABLE" if (not eq_ok or max_real > 0.05)
            else ("MARGINAL" if (max_real > -1.0 or (dom_zeta < 0.08 and dom_freq_hz > 0.3)) else "STABLE")
        )
        return {
            "mode": mode,
            "eq_ok": eq_ok,
            "status": status,
            "eigs": eigs,
            "max_real": max_real,
            "dom_freq_hz": dom_freq_hz,
            "dom_zeta": dom_zeta,
            "least_damped_freq_hz": abs(float(least_damped.imag)) / (2.0 * math.pi),
            "least_damped_zeta": (-float(least_damped.real) / abs(least_damped)) if abs(least_damped) > 1e-9 else 1.0,
            "state_names": names,
            "participation_matrix": P_mat,
            "dominant_mode_idx": ld_idx,
            "dominant_participation": top_participation,
        }

    # Open-PCC admittance / impedance sweep
    A_s, B_s, C_s, D_s, theta_p0 = linearize_open_pcc(mode, grid, params, x0)
    n_s = A_s.shape[0]
    eye_n = np.eye(n_s, dtype=np.complex128)

    # Rotation matrix from global D-Q to steady-state PCC-aligned d-q
    c0, s0 = math.cos(theta_p0), math.sin(theta_p0)
    R_pcc = np.array([[c0, s0], [-s0, c0]], dtype=np.complex128)
    R_pcc_T = R_pcc.T

    n_f = len(freqs_hz)
    lam1 = np.empty(n_f, dtype=np.complex128)
    lam2 = np.empty(n_f, dtype=np.complex128)
    z_dd = np.empty(n_f, dtype=np.complex128)
    z_qq = np.empty(n_f, dtype=np.complex128)
    z_g_dd = np.empty(n_f, dtype=np.complex128)

    prev_l1 = None
    prev_l2 = None

    for k, f_hz in enumerate(freqs_hz):
        w = 2.0 * math.pi * f_hz
        s = 1j * w
        # Y_inv(jw) = -(C (sI - A)^{-1} B + D)
        M = s * eye_n - A_s
        G = C_s @ np.linalg.solve(M, B_s) + D_s
        Y_inv = -G
        Z_inv = np.linalg.inv(Y_inv)
        Z_g = _grid_impedance_dq(grid, w)

        # Rotate into PCC voltage-aligned d-q frame for Bode physical interpretation
        Z_inv_pcc = R_pcc @ Z_inv @ R_pcc_T
        Z_g_pcc = R_pcc @ Z_g @ R_pcc_T
        z_dd[k] = Z_inv_pcc[0, 0]
        z_qq[k] = Z_inv_pcc[1, 1]
        z_g_dd[k] = Z_g_pcc[0, 0]

        # Minor loop gain matrix L(jw)
        if mode == "gfl":
            L = Z_g @ Y_inv
        else:
            L = np.linalg.inv(Z_g) @ Z_inv

        # 2x2 eigenvalues analytically for speed & continuity
        tr = L[0, 0] + L[1, 1]
        det = L[0, 0] * L[1, 1] - L[0, 1] * L[1, 0]
        disc = np.sqrt(tr * tr - 4.0 * det)
        e1 = 0.5 * (tr + disc)
        e2 = 0.5 * (tr - disc)

        if prev_l1 is not None:
            # Match branches continuously to avoid jumps
            d_same = abs(e1 - prev_l1) + abs(e2 - prev_l2)
            d_swap = abs(e2 - prev_l1) + abs(e1 - prev_l2)
            if d_swap < d_same:
                e1, e2 = e2, e1
        lam1[k] = e1
        lam2[k] = e2
        prev_l1, prev_l2 = e1, e2

    # Compute Vector Margin (min distance to -1 + j0) and Phase Margin near unit circle
    dist1 = np.abs(lam1 + 1.0)
    dist2 = np.abs(lam2 + 1.0)
    vector_margin = float(min(np.min(dist1), np.min(dist2)))

    pm_deg = 180.0
    pm_freq_hz = 0.0
    for branch in (lam1, lam2):
        mags = np.abs(branch)
        for k in range(n_f - 1):
            if (mags[k] - 1.0) * (mags[k + 1] - 1.0) <= 0.0:
                # Linear interpolation at |lambda| == 1
                denom = abs(mags[k + 1] - mags[k])
                frac = abs(1.0 - mags[k]) / denom if denom > 1e-12 else 0.5
                pt = branch[k] + frac * (branch[k + 1] - branch[k])
                ang = math.degrees(math.atan2(pt.imag, pt.real))
                # Distance to -180 deg
                pm = 180.0 - abs(ang)
                if pm < pm_deg:
                    pm_deg = pm
                    pm_freq_hz = float(freqs_hz[k] + frac * (freqs_hz[k + 1] - freqs_hz[k]))

    if not eq_ok or max_real > 0.05:
        status = "UNSTABLE"
        pm_signed = -abs(pm_deg) if pm_deg < 45.0 else pm_deg
    elif max_real > -1.0 or (dom_zeta < 0.08 and dom_freq_hz > 0.3):
        status = "MARGINAL"
        pm_signed = pm_deg
    else:
        status = "STABLE"
        pm_signed = pm_deg

    return {
        "mode": mode,
        "eq_ok": eq_ok,
        "status": status,
        "x0": x0,
        "eigs": eigs,
        "max_real": max_real,
        "dom_freq_hz": dom_freq_hz,
        "dom_zeta": dom_zeta,
        "least_damped_freq_hz": abs(float(least_damped.imag)) / (2.0 * math.pi),
        "least_damped_zeta": (-float(least_damped.real) / abs(least_damped)) if abs(least_damped) > 1e-9 else 1.0,
        "state_names": names,
        "participation_matrix": P_mat,
        "dominant_mode_idx": ld_idx,
        "dominant_participation": top_participation,
        "vector_margin": vector_margin,
        "phase_margin_deg": pm_signed,
        "pm_freq_hz": pm_freq_hz,
        "freqs_hz": freqs_hz,
        "lam1": lam1,
        "lam2": lam2,
        "z_dd": z_dd,
        "z_qq": z_qq,
        "z_g_dd": z_g_dd,
    }
