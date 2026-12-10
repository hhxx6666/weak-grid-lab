"""
Time-domain RK4 solvers and steady-state equilibrium finders for GFL and GFM/VSG
inverters connected to a weak AC grid in the global synchronous D-Q frame.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Tuple
import numpy as np

from .models import (
    DisturbanceEvent,
    GFLParams,
    GFMParams,
    GridParams,
    DQ_from_dq,
    dq_from_DQ,
    grid_inputs_at_time,
    saturate_vector,
)


# ---------------------------------------------------------------------------
# GFL State Indices (15 states)
# ---------------------------------------------------------------------------
# 0: i_fD, 1: i_fQ
# 2: v_cD, 3: v_cQ
# 4: i_gD, 5: i_gQ
# 6: delta_pll, 7: x_pll
# 8: v_p_filt
# 9: i_d_ref_f, 10: i_q_ref_f
# 11: x_id, 12: x_iq
# 13: v_pd_ff, 14: v_pq_ff
GFL_STATE_NAMES = [
    "i_fD", "i_fQ", "v_cD", "v_cQ", "i_gD", "i_gQ",
    "delta_pll", "x_pll", "v_p_filt", "i_d_ref", "i_q_ref",
    "x_id", "x_iq", "v_pd_ff", "v_pq_ff",
]
GFL_N_STATES = len(GFL_STATE_NAMES)

GFM_VSG_STATE_NAMES = [
    "i_fD", "i_fQ", "v_cD", "v_cQ", "i_gD", "i_gQ",
    "delta_vsg", "dw_vsg", "p_filt", "q_filt",
    "i_vd", "i_vq", "x_id", "x_iq",
]
GFM_DROOP_STATE_NAMES = [
    "i_fD", "i_fQ", "v_cD", "v_cQ", "i_gD", "i_gQ",
    "delta_dvc", "p_filt", "q_filt", "i_fd_lpf", "i_fq_lpf",
]
GFM_N_STATES = len(GFM_VSG_STATE_NAMES)


def state_names_for(mode: str, params=None) -> List[str]:
    if mode == "gfl":
        return list(GFL_STATE_NAMES)
    if params is not None and getattr(params, "variant", "vsg_va") == "droop_dvc":
        return list(GFM_DROOP_STATE_NAMES)
    return list(GFM_VSG_STATE_NAMES)


def _gfl_gains(grid: GridParams, p: GFLParams) -> Tuple[float, float, float, float]:
    wn_pll = 2.0 * math.pi * p.f_pll
    kp_pll = 2.0 * p.zeta_pll * wn_pll
    ki_pll = wn_pll * wn_pll

    w_ci = 2.0 * math.pi * p.f_ci
    kp_i = w_ci * grid.l_f / grid.omega_b
    ki_i = w_ci * grid.r_f + (w_ci * kp_i) / 5.0
    return kp_pll, ki_pll, kp_i, ki_i


def _gfm_gains(grid: GridParams, p: GFMParams) -> Tuple[float, float]:
    w_ci = 2.0 * math.pi * p.f_ci
    kp_i = w_ci * grid.l_f / grid.omega_b
    ki_i = w_ci * grid.r_f + (w_ci * kp_i) / 5.0
    return kp_i, ki_i


def gfl_control_step(
    x: np.ndarray,
    grid: GridParams,
    p: GFLParams,
    v_pD: float,
    v_pQ: float,
    i_fD: float,
    i_fQ: float,
    dp_ref: float = 0.0,
) -> Tuple[float, float, np.ndarray, Dict[str, float]]:
    """
    Evaluate GFL controller algebraics & controller state derivatives given PCC voltage
    and filter inductor current. Shared between full closed-loop ODE and open-PCC
    small-signal impedance linearization so both are 100% consistent.
    """
    wb = grid.omega_b
    kp_pll, ki_pll, kp_i, ki_i = _gfl_gains(grid, p)

    delta_pll = x[6]
    x_pll = x[7]
    v_p_filt = max(x[8], 0.05)
    i_d_ref_f = x[9]
    i_q_ref_f = x[10]
    x_id = x[11]
    x_iq = x[12]
    v_pd_ff = x[13]
    v_pq_ff = x[14]

    # Park transform into PLL d-q frame
    v_pd, v_pq = dq_from_DQ(v_pD, v_pQ, delta_pll)
    i_fd, i_fq = dq_from_DQ(i_fD, i_fQ, delta_pll)
    v_p_mag = math.hypot(v_pD, v_pQ)

    # SRF-PLL dynamics (clamped frequency deviation for numerical safety during loss of sync)
    dw_pll_rad = kp_pll * v_pq + x_pll
    dw_pll_pu = max(-0.5, min(0.5, dw_pll_rad / wb))
    d_delta_pll = wb * dw_pll_pu
    d_x_pll = ki_pll * v_pq
    if (dw_pll_rad / wb > 0.5 and v_pq > 0.0) or (dw_pll_rad / wb < -0.5 and v_pq < 0.0):
        d_x_pll = 0.0

    # Voltage magnitude filter
    d_v_p_filt = (v_p_mag - x[8]) / max(p.tau_v, 1e-4)

    # Outer power reference -> d-q current references + Q-V support + LVRT reactive priority
    p_target = p.p_ref + dp_ref
    q_target = p.q_ref + p.k_qv * (grid.v_g - v_p_filt)
    v_eff = max(v_p_filt, 0.18)

    lvrt_active = p.lvrt_enabled and (v_p_filt < p.v_lvrt_th)
    if lvrt_active:
        i_q_cmd = -min(p.i_max, p.k_q_lvrt * (p.v_lvrt_th - v_p_filt) + max(0.0, q_target / v_eff))
        i_d_avail = math.sqrt(max(0.0, p.i_max * p.i_max - i_q_cmd * i_q_cmd))
        i_d_cmd = max(-i_d_avail, min(i_d_avail, p_target / v_eff))
    else:
        i_d_raw = p_target / v_eff
        i_q_raw = -q_target / v_eff
        i_d_cmd, i_q_cmd, _ = saturate_vector(i_d_raw, i_q_raw, p.i_max)

    d_i_d_ref_f = (i_d_cmd - i_d_ref_f) / max(p.tau_p, 1e-4)
    d_i_q_ref_f = (i_q_cmd - i_q_ref_f) / max(p.tau_p, 1e-4)

    # Voltage feedforward filter
    d_v_pd_ff = (v_pd - v_pd_ff) / max(p.tau_ff, 1e-4)
    d_v_pq_ff = (v_pq - v_pq_ff) / max(p.tau_ff, 1e-4)

    # Inner dq current control with decoupling & filtered voltage feedforward
    err_id = i_d_ref_f - i_fd
    err_iq = i_q_ref_f - i_fq
    w_pu = 1.0 + dw_pll_pu

    v_id_raw = p.k_ff * v_pd_ff - w_pu * grid.l_f * i_fq + kp_i * err_id + x_id
    v_iq_raw = p.k_ff * v_pq_ff + w_pu * grid.l_f * i_fd + kp_i * err_iq + x_iq
    v_id, v_iq, v_sat = saturate_vector(v_id_raw, v_iq_raw, p.v_max)

    # Back-calculation anti-windup
    aw_gain = 1.0 / max(kp_i, 1e-3)
    d_x_id = ki_i * err_id + aw_gain * (v_id - v_id_raw) * 20.0
    d_x_iq = ki_i * err_iq + aw_gain * (v_iq - v_iq_raw) * 20.0

    # Inverse Park transform to global D-Q
    v_iD, v_iQ = DQ_from_dq(v_id, v_iq, delta_pll)

    d_ctrl = np.array([
        d_delta_pll, d_x_pll, d_v_p_filt,
        d_i_d_ref_f, d_i_q_ref_f,
        d_x_id, d_x_iq,
        d_v_pd_ff, d_v_pq_ff,
    ], dtype=np.float64)

    aux = {
        "dw_pu": dw_pll_pu,
        "freq_hz": grid.f_nom * (1.0 + dw_pll_pu),
        "delta_rad": delta_pll,
        "v_p_mag": v_p_mag,
        "v_sat": float(v_sat),
        "lvrt_active": float(lvrt_active),
        "i_d_ref": i_d_ref_f,
        "i_q_ref": i_q_ref_f,
        "v_iD": v_iD,
        "v_iQ": v_iQ,
    }
    return v_iD, v_iQ, d_ctrl, aux


def gfl_rhs(
    t: float,
    x: np.ndarray,
    grid: GridParams,
    p: GFLParams,
    event: Optional[DisturbanceEvent] = None,
) -> Tuple[np.ndarray, Dict[str, float]]:
    """Full 15-state closed-loop ODE right-hand side for GFL connected to weak grid."""
    v_gD, v_gQ, v_g_mag, theta_g, df_g, scr_eff, dp_ref = grid_inputs_at_time(t, grid, event)
    wb = grid.omega_b

    z_g = 1.0 / max(scr_eff, 0.2)
    r_g = z_g / math.sqrt(1.0 + grid.xr_ratio * grid.xr_ratio)
    x_g = r_g * grid.xr_ratio

    i_fD, i_fQ = x[0], x[1]
    v_cD, v_cQ = x[2], x[3]
    i_gD, i_gQ = x[4], x[5]

    # PCC voltage with capacitor series damping resistor
    i_cD = i_fD - i_gD
    i_cQ = i_fQ - i_gQ
    v_pD = v_cD + grid.r_d * i_cD
    v_pQ = v_cQ + grid.r_d * i_cQ

    v_iD, v_iQ, d_ctrl, aux = gfl_control_step(x, grid, p, v_pD, v_pQ, i_fD, i_fQ, dp_ref)

    # Electromagnetic network dynamics in global D-Q frame (omega_frame = 1.0 pu)
    d_i_fD = (wb / grid.l_f) * (v_iD - v_pD - grid.r_f * i_fD + grid.l_f * i_fQ)
    d_i_fQ = (wb / grid.l_f) * (v_iQ - v_pQ - grid.r_f * i_fQ - grid.l_f * i_fD)

    d_v_cD = (wb / grid.c_f) * (i_cD + grid.c_f * v_cQ)
    d_v_cQ = (wb / grid.c_f) * (i_cQ - grid.c_f * v_cD)

    d_i_gD = (wb / x_g) * (v_pD - v_gD - r_g * i_gD + x_g * i_gQ)
    d_i_gQ = (wb / x_g) * (v_pQ - v_gQ - r_g * i_gQ - x_g * i_gD)

    dx = np.empty(GFL_N_STATES, dtype=np.float64)
    dx[0] = d_i_fD
    dx[1] = d_i_fQ
    dx[2] = d_v_cD
    dx[3] = d_v_cQ
    dx[4] = d_i_gD
    dx[5] = d_i_gQ
    dx[6:] = d_ctrl

    p_pcc = v_pD * i_gD + v_pQ * i_gQ
    q_pcc = v_pQ * i_gD - v_pD * i_gQ
    aux.update({
        "p_pcc": p_pcc,
        "q_pcc": q_pcc,
        "v_pD": v_pD,
        "v_pQ": v_pQ,
        "i_gD": i_gD,
        "i_gQ": i_gQ,
        "i_g_mag": math.hypot(i_gD, i_gQ),
        "v_gD": v_gD,
        "v_gQ": v_gQ,
        "theta_g": theta_g,
        "delta_rel_rad": x[6] - theta_g,
        "df_g_hz": df_g,
        "scr_eff": scr_eff,
    })
    return dx, aux


def gfm_control_step(
    x: np.ndarray,
    grid: GridParams,
    p: GFMParams,
    v_pD: float,
    v_pQ: float,
    i_fD: float,
    i_fQ: float,
    i_gD: float,
    i_gQ: float,
    dp_ref: float = 0.0,
) -> Tuple[float, float, np.ndarray, Dict[str, float]]:
    """
    Evaluate Dynamic Virtual Admittance GFM/VSG controller algebraics & derivatives.
    Models an authentic virtual synchronous stator impedance (R_v + (s/wb + j) X_v)
    behind internal EMF E e^{j delta_vsg}, driving the fast inner dq current loop
    with circular hardware current protection and adaptive fault virtual impedance.
    """
    wb = grid.omega_b
    kp_i, ki_i = _gfm_gains(grid, p)

    delta_vsg = x[6]
    dw_vsg = x[7]
    p_filt = x[8]
    q_filt = x[9]
    i_vd = x[10]
    i_vq = x[11]
    x_id = x[12]
    x_iq = x[13]

    # Instantaneous PCC powers
    p_inst = v_pD * i_gD + v_pQ * i_gQ
    q_inst = v_pQ * i_gD - v_pD * i_gQ

    d_p_filt = (p_inst - p_filt) / max(p.tau_p, 1e-4)
    d_q_filt = (q_inst - q_filt) / max(p.tau_q, 1e-4)

    # Park transform into VSG rotor d-q frame
    v_pd, v_pq = dq_from_DQ(v_pD, v_pQ, delta_vsg)
    i_fd, i_fq = dq_from_DQ(i_fD, i_fQ, delta_vsg)
    v_p_mag = math.hypot(v_pD, v_pQ)
    i_g_mag = math.hypot(i_gD, i_gQ)
    i_v_mag = math.hypot(i_vd, i_vq)

    # Adaptive Virtual Impedance for LVRT fault current limiting
    vi_active = False
    r_v_tot = max(p.r_v, 0.005)
    x_v_tot = max(p.x_v, 0.02)
    if p.vi_lvrt_enabled and i_v_mag > p.i_th_vi:
        vi_active = True
        di = i_v_mag - p.i_th_vi
        z_add = p.k_vi * di
        r_add = z_add / math.sqrt(1.0 + p.vi_xr * p.vi_xr)
        x_add = r_add * p.vi_xr
        r_v_tot += r_add
        x_v_tot += x_add

    # Swing equation (Virtual Inertia J = 2H, Virtual Damping D)
    p_set = p.p_ref + dp_ref
    if p.p_freeze_lvrt and v_p_mag < 0.75:
        p_set = min(p_set, max(0.10, p_set * (v_p_mag / 0.75)))

    j_eff = max(p.j_virt, 0.1)
    d_dw_vsg = (p_set - p_filt - p.d_virt * dw_vsg) / j_eff
    d_delta_vsg = wb * dw_vsg

    # Q-V droop internal EMF
    e_emf = max(0.6, min(1.25, p.v_ref + p.k_q * (p.q_ref - q_filt)))

    # Dynamic Virtual Admittance stator ODE:
    #   (X_v / wb) d i_vd / dt = E - v_pd - R_v i_vd + w_pu X_v i_vq
    #   (X_v / wb) d i_vq / dt = 0 - v_pq - R_v i_vq - w_pu X_v i_vd
    w_pu = 1.0 + dw_vsg
    d_i_vd = (wb / x_v_tot) * (e_emf - v_pd - r_v_tot * i_vd + w_pu * x_v_tot * i_vq)
    d_i_vq = (wb / x_v_tot) * (0.0 - v_pq - r_v_tot * i_vq - w_pu * x_v_tot * i_vd)

    # Circular hardware current limiter directly on virtual stator current reference
    i_fd_ref, i_fq_ref, i_sat = saturate_vector(i_vd, i_vq, p.i_max)

    # Inner current loop -> inverter bridge voltage with modulation saturation
    err_id = i_fd_ref - i_fd
    err_iq = i_fq_ref - i_fq
    v_id_raw = -w_pu * grid.l_f * i_fq + kp_i * err_id + x_id
    v_iq_raw = +w_pu * grid.l_f * i_fd + kp_i * err_iq + x_iq
    v_id, v_iq, v_sat = saturate_vector(v_id_raw, v_iq_raw, p.v_max)

    aw_i = 1.0 / max(kp_i, 1e-3)
    d_x_id = ki_i * err_id + aw_i * (v_id - v_id_raw) * 20.0
    d_x_iq = ki_i * err_iq + aw_i * (v_iq - v_iq_raw) * 20.0

    v_iD, v_iQ = DQ_from_dq(v_id, v_iq, delta_vsg)
    e_D, e_Q = DQ_from_dq(e_emf, 0.0, delta_vsg)

    d_ctrl = np.array([
        d_delta_vsg, d_dw_vsg,
        d_p_filt, d_q_filt,
        d_i_vd, d_i_vq,
        d_x_id, d_x_iq,
    ], dtype=np.float64)

    aux = {
        "dw_pu": dw_vsg,
        "freq_hz": grid.f_nom * (1.0 + dw_vsg),
        "delta_rad": delta_vsg,
        "e_emf": e_emf,
        "e_D": e_D,
        "e_Q": e_Q,
        "v_p_mag": v_p_mag,
        "i_g_mag": i_g_mag,
        "i_sat": float(i_sat),
        "v_sat": float(v_sat),
        "vi_active": float(vi_active),
        "x_v_tot": x_v_tot,
        "v_iD": v_iD,
        "v_iQ": v_iQ,
    }
    return v_iD, v_iQ, d_ctrl, aux


def gfm_droop_control_step(
    x: np.ndarray,
    grid: GridParams,
    p: GFMParams,
    v_pD: float,
    v_pQ: float,
    i_fD: float,
    i_fQ: float,
    i_gD: float,
    i_gQ: float,
    dp_ref: float = 0.0,
) -> Tuple[float, float, np.ndarray, Dict[str, float]]:
    """
    Variant B: Classic P-f / Q-V Droop Direct-Voltage-Controlled (DVC) GFM.
    11 states total (5 controller states: delta_dvc, p_filt, q_filt, i_fd_lpf, i_fq_lpf).
    No inner current PI loop: directly modulates bridge voltage behind physical L_f +
    Threshold Virtual Impedance (TVI) fault current limiter + transient active damping.
    """
    wb = grid.omega_b
    delta_dvc = x[6]
    p_filt = x[7]
    q_filt = x[8]
    i_fd_lpf = x[9]
    i_fq_lpf = x[10]

    p_inst = v_pD * i_gD + v_pQ * i_gQ
    q_inst = v_pQ * i_gD - v_pD * i_gQ

    d_p_filt = (p_inst - p_filt) / max(p.tau_p_droop, 2e-3)
    d_q_filt = (q_inst - q_filt) / max(p.tau_q, 2e-3)

    i_fd, i_fq = dq_from_DQ(i_fD, i_fQ, delta_dvc)
    v_p_mag = math.hypot(v_pD, v_pQ)
    i_g_mag = math.hypot(i_gD, i_gQ)
    i_f_mag = math.hypot(i_fD, i_fQ)

    # Active-power frequency droop (m_p = 1 / D)
    p_set = p.p_ref + dp_ref
    if p.p_freeze_lvrt and v_p_mag < 0.75:
        p_set = min(p_set, max(0.10, p_set * (v_p_mag / 0.75)))

    dw_dvc = max(-0.25, min(0.25, (p_set - p_filt) / max(p.d_virt, 0.5)))
    d_delta_dvc = wb * dw_dvc

    # Reactive-power voltage droop
    e_emf = max(0.6, min(1.25, p.v_ref + p.k_q * (p.q_ref - q_filt)))

    # Base virtual impedance beyond physical filter (R_f, L_f) + Threshold Virtual Impedance (TVI)
    r_v_add = max(0.0, p.r_v - grid.r_f)
    x_v_add = max(0.0, p.x_v - grid.l_f)
    vi_active = False
    if p.vi_lvrt_enabled and i_f_mag > p.i_th_vi:
        vi_active = True
        di = i_f_mag - p.i_th_vi
        # Strong TVI slope to hold sustained fault current near I_max without inner current loop
        z_tvi = (p.k_vi * 2.2) * di
        r_tvi = z_tvi / math.sqrt(1.0 + p.vi_xr * p.vi_xr)
        x_tvi = r_tvi * p.vi_xr
        r_v_add += r_tvi
        x_v_add += x_tvi

    # Transient active damping high-pass filter (zero steady-state voltage drop)
    d_i_fd_lpf = (i_fd - i_fd_lpf) / max(p.tau_ad, 1e-3)
    d_i_fq_lpf = (i_fq - i_fq_lpf) / max(p.tau_ad, 1e-3)
    v_ad_d = p.r_ad * (i_fd - i_fd_lpf)
    v_ad_q = p.r_ad * (i_fq - i_fq_lpf)

    # Direct bridge voltage reference in droop d-q frame
    v_id_raw = e_emf - r_v_add * i_fd + x_v_add * i_fq - v_ad_d
    v_iq_raw = 0.0 - r_v_add * i_fq - x_v_add * i_fd - v_ad_q
    v_id, v_iq, v_sat = saturate_vector(v_id_raw, v_iq_raw, p.v_max)

    v_iD, v_iQ = DQ_from_dq(v_id, v_iq, delta_dvc)
    e_D, e_Q = DQ_from_dq(e_emf, 0.0, delta_dvc)

    d_ctrl = np.array([
        d_delta_dvc, d_p_filt, d_q_filt, d_i_fd_lpf, d_i_fq_lpf,
    ], dtype=np.float64)

    aux = {
        "dw_pu": dw_dvc,
        "freq_hz": grid.f_nom * (1.0 + dw_dvc),
        "delta_rad": delta_dvc,
        "e_emf": e_emf,
        "e_D": e_D,
        "e_Q": e_Q,
        "v_p_mag": v_p_mag,
        "i_g_mag": i_g_mag,
        "i_sat": float(vi_active),
        "v_sat": float(v_sat),
        "vi_active": float(vi_active),
        "x_v_tot": grid.l_f + x_v_add,
        "v_iD": v_iD,
        "v_iQ": v_iQ,
    }
    return v_iD, v_iQ, d_ctrl, aux


def gfm_rhs(
    t: float,
    x: np.ndarray,
    grid: GridParams,
    p: GFMParams,
    event: Optional[DisturbanceEvent] = None,
) -> Tuple[np.ndarray, Dict[str, float]]:
    """Full closed-loop ODE right-hand side for GFM (supports 'vsg_va' and 'droop_dvc')."""
    v_gD, v_gQ, v_g_mag, theta_g, df_g, scr_eff, dp_ref = grid_inputs_at_time(t, grid, event)
    wb = grid.omega_b

    z_g = 1.0 / max(scr_eff, 0.2)
    r_g = z_g / math.sqrt(1.0 + grid.xr_ratio * grid.xr_ratio)
    x_g = r_g * grid.xr_ratio

    i_fD, i_fQ = x[0], x[1]
    v_cD, v_cQ = x[2], x[3]
    i_gD, i_gQ = x[4], x[5]

    i_cD = i_fD - i_gD
    i_cQ = i_fQ - i_gQ
    v_pD = v_cD + grid.r_d * i_cD
    v_pQ = v_cQ + grid.r_d * i_cQ

    if p.variant == "droop_dvc":
        v_iD, v_iQ, d_ctrl, aux = gfm_droop_control_step(
            x, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, dp_ref
        )
    else:
        v_iD, v_iQ, d_ctrl, aux = gfm_control_step(
            x, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, dp_ref
        )

    d_i_fD = (wb / grid.l_f) * (v_iD - v_pD - grid.r_f * i_fD + grid.l_f * i_fQ)
    d_i_fQ = (wb / grid.l_f) * (v_iQ - v_pQ - grid.r_f * i_fQ - grid.l_f * i_fD)

    d_v_cD = (wb / grid.c_f) * (i_cD + grid.c_f * v_cQ)
    d_v_cQ = (wb / grid.c_f) * (i_cQ - grid.c_f * v_cD)

    d_i_gD = (wb / x_g) * (v_pD - v_gD - r_g * i_gD + x_g * i_gQ)
    d_i_gQ = (wb / x_g) * (v_pQ - v_gQ - r_g * i_gQ - x_g * i_gD)

    dx = np.empty(len(x), dtype=np.float64)
    dx[0] = d_i_fD
    dx[1] = d_i_fQ
    dx[2] = d_v_cD
    dx[3] = d_v_cQ
    dx[4] = d_i_gD
    dx[5] = d_i_gQ
    dx[6:] = d_ctrl

    p_pcc = v_pD * i_gD + v_pQ * i_gQ
    q_pcc = v_pQ * i_gD - v_pD * i_gQ
    aux.update({
        "p_pcc": p_pcc,
        "q_pcc": q_pcc,
        "v_pD": v_pD,
        "v_pQ": v_pQ,
        "i_gD": i_gD,
        "i_gQ": i_gQ,
        "v_gD": v_gD,
        "v_gQ": v_gQ,
        "theta_g": theta_g,
        "delta_rel_rad": x[6] - theta_g,
        "df_g_hz": df_g,
        "scr_eff": scr_eff,
    })
    return dx, aux


# ---------------------------------------------------------------------------
# Analytical Steady-State Power Flow & Exact Equilibrium Solvers
# ---------------------------------------------------------------------------

def solve_pcc_power_flow(
    grid: GridParams,
    p_ref: float,
    q_ref: float,
    k_qv: float = 0.0,
) -> Tuple[complex, complex, bool]:
    """
    Solve steady-state PCC phasor V_p and line current I_g delivering
    (P_ref, Q_ref + k_qv * (V_g - |V_p|)) into infinite bus V_g through Z_g.
    """
    v_g = complex(grid.v_g, 0.0)
    z_g = complex(grid.r_g, grid.x_g)

    v_p = complex(grid.v_g, min(0.5, p_ref * grid.x_g / max(grid.v_g, 0.5)))

    for _ in range(50):
        def resid(vc: complex) -> Tuple[float, float, complex]:
            ig = (vc - v_g) / z_g
            sc = vc * ig.conjugate()
            q_tgt = q_ref + k_qv * (grid.v_g - abs(vc))
            return sc.real - p_ref, sc.imag - q_tgt, ig

        f1, f2, i_g = resid(v_p)
        if math.hypot(f1, f2) < 1e-11:
            return v_p, i_g, True

        eps = 1e-7
        f1d, f2d, _ = resid(v_p + eps)
        f1q, f2q, _ = resid(v_p + 1j * eps)
        j11 = (f1d - f1) / eps
        j21 = (f2d - f2) / eps
        j12 = (f1q - f1) / eps
        j22 = (f2q - f2) / eps
        det = j11 * j22 - j12 * j21
        if abs(det) < 1e-12:
            break
        dvD = -(j22 * f1 - j12 * f2) / det
        dvQ = -(-j21 * f1 + j11 * f2) / det
        step = min(1.0, 0.25 / max(math.hypot(dvD, dvQ), 1e-9))
        v_p = complex(v_p.real + step * dvD, v_p.imag + step * dvQ)

    i_g = (v_p - v_g) / z_g
    return v_p, i_g, False


def gfl_equilibrium(grid: GridParams, p: GFLParams) -> Tuple[np.ndarray, bool]:
    """Compute exact steady-state equilibrium vector for GFL."""
    v_p, i_g, ok = solve_pcc_power_flow(grid, p.p_ref, p.q_ref, p.k_qv)
    v_c = v_p / complex(1.0, grid.r_d * grid.c_f)
    i_c = complex(0.0, grid.c_f) * v_c
    i_f = i_g + i_c

    delta_pll = math.atan2(v_p.imag, v_p.real)
    v_p_mag = abs(v_p)
    v_pd, v_pq = dq_from_DQ(v_p.real, v_p.imag, delta_pll)
    i_fd, i_fq = dq_from_DQ(i_f.real, i_f.imag, delta_pll)

    v_i = v_p + complex(grid.r_f, grid.l_f) * i_f
    v_id, v_iq = dq_from_DQ(v_i.real, v_i.imag, delta_pll)

    x_id = v_id - p.k_ff * v_pd + grid.l_f * i_fq
    x_iq = v_iq - p.k_ff * v_pq - grid.l_f * i_fd

    x0 = np.array([
        i_f.real, i_f.imag,
        v_c.real, v_c.imag,
        i_g.real, i_g.imag,
        delta_pll, 0.0,
        v_p_mag,
        i_fd, i_fq,
        x_id, x_iq,
        v_pd, v_pq,
    ], dtype=np.float64)

    x0, ok_n = _polish_equilibrium(
        x0, lambda xv: gfl_rhs(0.0, xv, grid, p, None)[0]
    )
    return x0, ok and ok_n


def gfm_equilibrium(grid: GridParams, p: GFMParams) -> Tuple[np.ndarray, bool]:
    """
    Compute exact steady-state equilibrium for Dynamic Virtual Admittance GFM/VSG:
    In steady state: dw_vsg = 0, P = P_ref, V_p + Z_v I_v = E e^{j delta_vsg},
    I_v = I_g (since capacitor current is compensated), E = V_ref + k_q (Q_ref - Q).
    """
    z_g = complex(grid.r_g, grid.x_g)
    z_v = complex(p.r_v, p.x_v)
    z_tot = z_g + z_v
    v_g = complex(grid.v_g, 0.0)

    delta = min(0.7, p.p_ref * abs(z_tot) / max(grid.v_g * p.v_ref, 0.4))
    e_mag = p.v_ref

    ok = False
    for _ in range(50):
        def resid(d_val: float, e_val: float) -> Tuple[float, float, complex, complex, float, float]:
            e_vec = complex(e_val * math.cos(d_val), e_val * math.sin(d_val))
            i_g_c = (e_vec - v_g) / z_tot
            v_p_c = v_g + z_g * i_g_c
            s_c = v_p_c * i_g_c.conjugate()
            f1 = s_c.real - p.p_ref
            f2 = e_val - (p.v_ref + p.k_q * (p.q_ref - s_c.imag))
            return f1, f2, v_p_c, i_g_c, s_c.real, s_c.imag

        f1, f2, v_p, i_g, p_val, q_val = resid(delta, e_mag)
        if math.hypot(f1, f2) < 1e-11:
            ok = True
            break
        eps = 1e-7
        f1_d, f2_d, *_ = resid(delta + eps, e_mag)
        f1_e, f2_e, *_ = resid(delta, e_mag + eps)
        j11 = (f1_d - f1) / eps
        j21 = (f2_d - f2) / eps
        j12 = (f1_e - f1) / eps
        j22 = (f2_e - f2) / eps
        det = j11 * j22 - j12 * j21
        if abs(det) < 1e-12:
            break
        dd = -(j22 * f1 - j12 * f2) / det
        de = -(-j21 * f1 + j11 * f2) / det
        step = min(1.0, 0.25 / max(math.hypot(dd, de), 1e-9))
        delta += step * dd
        e_mag = max(0.6, min(1.25, e_mag + step * de))

    e_vec = complex(e_mag * math.cos(delta), e_mag * math.sin(delta))
    i_g = (e_vec - v_g) / z_tot
    v_p = v_g + z_g * i_g
    s_pcc = v_p * i_g.conjugate()

    v_c = v_p / complex(1.0, grid.r_d * grid.c_f)
    i_c = complex(0.0, grid.c_f) * v_c
    i_f = i_g + i_c

    v_pd, v_pq = dq_from_DQ(v_p.real, v_p.imag, delta)
    i_fd, i_fq = dq_from_DQ(i_f.real, i_f.imag, delta)
    i_gd, i_gq = dq_from_DQ(i_g.real, i_g.imag, delta)

    if p.variant == "droop_dvc":
        x0 = np.array([
            i_f.real, i_f.imag,
            v_c.real, v_c.imag,
            i_g.real, i_g.imag,
            delta,
            s_pcc.real, s_pcc.imag,
            i_fd, i_fq,
        ], dtype=np.float64)
    else:
        # Virtual stator current drives inverter inductor current I_f = I_g + I_c
        i_vd, i_vq = i_fd, i_fq

        v_i = v_p + complex(grid.r_f, grid.l_f) * i_f
        v_id, v_iq = dq_from_DQ(v_i.real, v_i.imag, delta)
        x_id = v_id + grid.l_f * i_fq
        x_iq = v_iq - grid.l_f * i_fd

        x0 = np.array([
            i_f.real, i_f.imag,
            v_c.real, v_c.imag,
            i_g.real, i_g.imag,
            delta, 0.0,
            s_pcc.real, s_pcc.imag,
            i_vd, i_vq,
            x_id, x_iq,
        ], dtype=np.float64)

    x0, ok_n = _polish_equilibrium(
        x0, lambda xv: gfm_rhs(0.0, xv, grid, p, None)[0]
    )
    return x0, ok and ok_n


def _polish_equilibrium(
    x0: np.ndarray,
    f_fn,
    max_iter: int = 20,
    tol: float = 1e-10,
) -> Tuple[np.ndarray, bool]:
    """Damped Newton solver to polish steady-state equilibrium to machine precision."""
    x = x0.copy()
    n = len(x)
    eps = 1e-7
    for _ in range(max_iter):
        fx = f_fn(x)
        norm = float(np.linalg.norm(fx, ord=np.inf))
        if norm < tol:
            return x, True
        J = np.empty((n, n), dtype=np.float64)
        for j in range(n):
            xp = x.copy()
            xp[j] += eps
            J[:, j] = (f_fn(xp) - fx) / eps
        try:
            dx = np.linalg.solve(J, -fx)
        except np.linalg.LinAlgError:
            return x, False
        # Backtracking line search
        alpha = 1.0
        for _ in range(8):
            xn = x + alpha * dx
            if float(np.linalg.norm(f_fn(xn), ord=np.inf)) < norm:
                x = xn
                break
            alpha *= 0.5
        else:
            x = x + alpha * dx
    return x, float(np.linalg.norm(f_fn(x), ord=np.inf)) < 1e-6


def rk4_step(
    rhs_fn,
    t: float,
    x: np.ndarray,
    dt: float,
) -> Tuple[np.ndarray, Dict[str, float]]:
    """Single 4th-order Runge-Kutta step."""
    k1, aux = rhs_fn(t, x)
    k2, _ = rhs_fn(t + 0.5 * dt, x + 0.5 * dt * k1)
    k3, _ = rhs_fn(t + 0.5 * dt, x + 0.5 * dt * k2)
    k4, _ = rhs_fn(t + dt, x + dt * k3)
    x_next = x + (dt / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4)
    return x_next, aux


def simulate_inverter(
    mode: str,
    grid: GridParams,
    params,
    event: Optional[DisturbanceEvent] = None,
    t_end: float = 2.0,
    dt: float = 1e-4,
    downsample: int = 10,
) -> Dict[str, np.ndarray]:
    """
    Run a time-domain simulation for 'gfl' or 'gfm'.
    Returns dictionary of sampled time series arrays.
    """
    if mode == "gfl":
        x, _ = gfl_equilibrium(grid, params)
        rhs = lambda t, xv: gfl_rhs(t, xv, grid, params, event)
    elif mode == "gfm":
        x, _ = gfm_equilibrium(grid, params)
        rhs = lambda t, xv: gfm_rhs(t, xv, grid, params, event)
    else:
        raise ValueError(f"Unknown mode: {mode}")

    n_steps = int(round(t_end / dt))
    n_out = n_steps // downsample + 1
    out_t = np.empty(n_out, dtype=np.float64)
    out_freq = np.empty(n_out, dtype=np.float64)
    out_delta_deg = np.empty(n_out, dtype=np.float64)
    out_p = np.empty(n_out, dtype=np.float64)
    out_q = np.empty(n_out, dtype=np.float64)
    out_vp = np.empty(n_out, dtype=np.float64)
    out_ig = np.empty(n_out, dtype=np.float64)

    idx = 0
    t = 0.0
    for step in range(n_steps + 1):
        if step % downsample == 0 and idx < n_out:
            _, aux = rhs(t, x)
            out_t[idx] = t
            out_freq[idx] = aux["freq_hz"]
            out_delta_deg[idx] = math.degrees(aux["delta_rel_rad"])
            out_p[idx] = aux["p_pcc"]
            out_q[idx] = aux["q_pcc"]
            out_vp[idx] = aux["v_p_mag"]
            out_ig[idx] = aux["i_g_mag"]
            idx += 1
        if step < n_steps:
            x, _ = rk4_step(rhs, t, x, dt)
            t += dt
            if not np.all(np.isfinite(x)) or np.max(np.abs(x)) > 1e4:
                # Truncate cleanly on numerical/physical divergence
                out_t[idx:] = np.nan
                out_freq[idx:] = np.nan
                out_delta_deg[idx:] = np.nan
                out_p[idx:] = np.nan
                out_q[idx:] = np.nan
                out_vp[idx:] = np.nan
                out_ig[idx:] = np.nan
                break

    return {
        "t": out_t[:idx],
        "freq_hz": out_freq[:idx],
        "delta_deg": out_delta_deg[:idx],
        "p_pcc": out_p[:idx],
        "q_pcc": out_q[:idx],
        "v_p_mag": out_vp[:idx],
        "i_g_mag": out_ig[:idx],
        "final_state": x,
    }
