"""
Weak Grid & Grid-Forming (GFM/VSG) vs Grid-Following (GFL) Stability Lab
Core Physics & Control Parameters + Network / Inverter ODE Models (per-unit).

Convention:
- Per-unit system with base angular frequency omega_b = 2 * pi * f_nom.
- Global synchronous reference frame (D-Q) rotates at constant omega_b (1.0 pu).
- Complex space vector x = x_D + j x_Q.
- Active/Reactive power output from inverter into PCC:
      P = v_D * i_D + v_Q * i_Q
      Q = v_Q * i_D - v_D * i_Q
  Under this generator convention, supplying inductive reactive power Q > 0 to
  support PCC voltage corresponds to i_q < 0 (when v_d > 0, v_q = 0).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple
import numpy as np


@dataclass
class GridParams:
    """Weak AC grid & LC output filter parameters (per-unit)."""
    f_nom: float = 50.0          # Nominal frequency (Hz)
    scr: float = 4.0             # Short-Circuit Ratio (1.0 - 20.0)
    xr_ratio: float = 7.0        # Grid X/R ratio (1.0 - 20.0)
    v_g: float = 1.0             # Infinite bus voltage magnitude (pu)
    l_f: float = 0.08            # Inverter filter reactance X_f (pu at f_nom)
    r_f: float = 0.01            # Inverter filter resistance (pu)
    c_f: float = 0.05            # PCC shunt filter susceptance B_c = w_b * C_f (pu)
    r_d: float = 0.08            # Passive damping resistor in series with C_f (pu)

    @property
    def omega_b(self) -> float:
        return 2.0 * math.pi * self.f_nom

    @property
    def z_g(self) -> float:
        return 1.0 / max(self.scr, 0.2)

    @property
    def r_g(self) -> float:
        return self.z_g / math.sqrt(1.0 + self.xr_ratio * self.xr_ratio)

    @property
    def x_g(self) -> float:
        return self.r_g * self.xr_ratio


@dataclass
class GFLParams:
    """Grid-Following (GFL) inverter parameters: SRF-PLL + dq current loop + LVRT."""
    p_ref: float = 0.8           # Active power setpoint (pu)
    q_ref: float = 0.0           # Reactive power setpoint (pu)
    f_pll: float = 15.0          # PLL natural bandwidth (Hz)
    zeta_pll: float = 0.707      # PLL damping ratio
    f_ci: float = 200.0          # Inner current loop bandwidth (Hz)
    tau_v: float = 0.025         # Voltage magnitude LPF time constant (s)
    tau_p: float = 0.030         # Power outer loop time constant (s)
    k_qv: float = 1.2            # Normal-operation Q-V voltage support droop (pu Q / pu V)
    i_max: float = 1.2           # Converter current limit (pu)
    v_max: float = 1.35          # Converter modulation voltage limit (pu)
    lvrt_enabled: bool = True    # Enable reactive current priority during LVRT
    k_q_lvrt: float = 2.0        # LVRT reactive current slope (pu / pu)
    v_lvrt_th: float = 0.90      # LVRT activation voltage threshold (pu)
    k_ff: float = 0.20           # Filtered PCC voltage feedforward factor
    tau_ff: float = 0.004        # Voltage feedforward LPF (s)


@dataclass
class GFMParams:
    """
    Grid-Forming (GFM) inverter parameters supporting two distinct control architectures:
    - variant='vsg_va': Dynamic Virtual Admittance VSG (swing eq J/D + dynamic stator + inner current loop)
    - variant='droop_dvc': P-f/Q-V Droop Direct-Voltage-Controlled GFM (1st-order power filter droop
      + direct bridge EMF forming + algebraic Threshold Virtual Impedance current limiter + transient damping)
    """
    variant: str = "vsg_va"      # 'vsg_va' | 'droop_dvc'
    p_ref: float = 0.8           # Active power setpoint (pu)
    q_ref: float = 0.0           # Reactive power setpoint (pu)
    v_ref: float = 1.0           # Nominal internal voltage reference (pu)
    j_virt: float = 6.0          # Virtual inertia J = 2H (s) [used by vsg_va]
    d_virt: float = 20.0         # Virtual damping D = 1/m_p (pu) [used by both]
    k_q: float = 0.08            # Q-V droop gain (pu voltage / pu Q)
    tau_p: float = 0.005         # Power measurement LPF for VSG (s)
    tau_p_droop: float = 0.040   # Power LPF for P-f Droop GFM (s; effective inertia = tau_p_droop * D)
    tau_q: float = 0.020         # Q-V droop LPF (s)
    r_v: float = 0.04            # Base virtual resistance (pu)
    x_v: float = 0.15            # Base virtual reactance (pu)
    f_ci: float = 250.0          # Inner current loop bandwidth (Hz) [vsg_va]
    r_ad: float = 0.12           # Transient active damping gain for droop_dvc (pu)
    tau_ad: float = 0.008        # Active damping high-pass LPF time constant (s)
    i_max: float = 1.2           # Hard current limit (pu)
    i_th_vi: float = 1.05        # Current threshold for adaptive virtual impedance (pu)
    k_vi: float = 1.6            # Adaptive virtual impedance gain during fault (pu/pu)
    vi_xr: float = 3.5           # X/R ratio of adaptive fault virtual impedance
    v_max: float = 1.35          # Modulation voltage limit (pu)
    vi_lvrt_enabled: bool = True # Enable adaptive virtual impedance LVRT
    p_freeze_lvrt: bool = True   # Reduce active power ref during deep fault to protect angle


@dataclass
class DisturbanceEvent:
    """Time-domain grid disturbance profile."""
    kind: str = "none"           # none | sag | phase_jump | freq_drop | p_step | scr_drop
    t_start: float = 0.2
    duration: float = 0.25       # Used for sag (LVRT)
    v_sag: float = 0.25          # Remaining grid voltage during sag (pu)
    phase_deg: float = -30.0     # Phase angle jump (deg)
    df_hz: float = -0.5          # Grid frequency step/drop (Hz)
    rocof_hz_s: float = -1.5     # Ramp rate for frequency drop (Hz/s)
    dp_step: float = 0.3         # Active power step (pu)
    scr_post: float = 1.5        # Post-fault SCR after N-1 line trip


def grid_inputs_at_time(
    t: float,
    grid: GridParams,
    event: Optional[DisturbanceEvent],
) -> Tuple[float, float, float, float, float, float]:
    """
    Evaluate grid boundary conditions at time t:
    Returns (v_gD, v_gQ, v_g_mag, theta_g, df_g_hz, scr_eff, dp_ref).
    """
    v_g = grid.v_g
    theta_g = 0.0
    df_g = 0.0
    scr_eff = grid.scr
    dp_ref = 0.0

    if event is not None and event.kind != "none" and t >= event.t_start:
        dt_ev = t - event.t_start
        if event.kind == "sag":
            if dt_ev <= event.duration:
                v_g = event.v_sag
            else:
                # 50 ms smooth post-fault voltage recovery ramp
                rec = min(1.0, (dt_ev - event.duration) / 0.05)
                v_g = event.v_sag + (grid.v_g - event.v_sag) * rec
        elif event.kind == "phase_jump":
            theta_g = math.radians(event.phase_deg)
        elif event.kind == "freq_drop":
            t_ramp = abs(event.df_hz / event.rocof_hz_s) if abs(event.rocof_hz_s) > 1e-6 else 0.0
            if t_ramp > 1e-6 and dt_ev < t_ramp:
                df_g = math.copysign(abs(event.rocof_hz_s) * dt_ev, event.df_hz)
                theta_g = math.pi * math.copysign(abs(event.rocof_hz_s), event.df_hz) * (dt_ev ** 2)
            else:
                df_g = event.df_hz
                theta_ramp = math.pi * math.copysign(abs(event.rocof_hz_s), event.df_hz) * (t_ramp ** 2)
                theta_g = theta_ramp + 2.0 * math.pi * event.df_hz * (dt_ev - t_ramp)
        elif event.kind == "p_step":
            dp_ref = event.dp_step
        elif event.kind == "scr_drop":
            scr_eff = event.scr_post

    v_gD = v_g * math.cos(theta_g)
    v_gQ = v_g * math.sin(theta_g)
    return v_gD, v_gQ, v_g, theta_g, df_g, scr_eff, dp_ref


def saturate_vector(x: float, y: float, limit: float) -> Tuple[float, float, bool]:
    """Circular magnitude limiter preserving vector angle."""
    mag = math.hypot(x, y)
    if mag > limit and mag > 1e-12:
        scale = limit / mag
        return x * scale, y * scale, True
    return x, y, False


def dq_from_DQ(xD: float, xQ: float, delta: float) -> Tuple[float, float]:
    """Park transform from global D-Q frame to local d-q frame at angle delta."""
    c = math.cos(delta)
    s = math.sin(delta)
    return xD * c + xQ * s, -xD * s + xQ * c


def DQ_from_dq(xd: float, xq: float, delta: float) -> Tuple[float, float]:
    """Inverse Park transform from local d-q frame at angle delta to global D-Q frame."""
    c = math.cos(delta)
    s = math.sin(delta)
    return xd * c - xq * s, xd * s + xq * c
