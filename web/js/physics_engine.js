/**
 * Weak Grid & GFM/VSG Interactive Instability Lab — High-Frequency Physics Engine
 * Exact 1:1 mirror of python/weak_grid_lab (models.py + solver.py + analysis.py).
 *
 * Uses Float64Array RK4 integration at dt = 100 us (10 kHz) running GFL (15 states)
 * and Dynamic Virtual Admittance GFM/VSG (14 states) simultaneously in real time.
 */

(function (global) {
  "use strict";

  const LA = global.LabLinAlg;
  const TWO_PI = 2.0 * Math.PI;
  const RAD2DEG = 180.0 / Math.PI;
  const DEG2RAD = Math.PI / 180.0;

  function defaultGrid() {
    return {
      f_nom: 50.0,
      scr: 4.0,
      xr_ratio: 7.0,
      v_g: 1.0,
      l_f: 0.08,
      r_f: 0.01,
      c_f: 0.05,
      r_d: 0.08,
    };
  }

  function defaultGFL() {
    return {
      p_ref: 0.8,
      q_ref: 0.0,
      f_pll: 15.0,
      zeta_pll: 0.707,
      f_ci: 200.0,
      tau_v: 0.025,
      tau_p: 0.030,
      k_qv: 1.2,
      i_max: 1.2,
      v_max: 1.35,
      lvrt_enabled: true,
      k_q_lvrt: 2.0,
      v_lvrt_th: 0.90,
      k_ff: 0.20,
      tau_ff: 0.004,
    };
  }

  function defaultGFM() {
    return {
      variant: "vsg_va",     // "vsg_va" | "droop_dvc"
      p_ref: 0.8,
      q_ref: 0.0,
      v_ref: 1.0,
      j_virt: 6.0,
      d_virt: 20.0,
      k_q: 0.08,
      tau_p: 0.005,
      tau_p_droop: 0.040,
      tau_q: 0.020,
      r_v: 0.04,
      x_v: 0.15,
      f_ci: 250.0,
      r_ad: 0.12,
      tau_ad: 0.008,
      i_max: 1.2,
      i_th_vi: 1.05,
      k_vi: 1.6,
      vi_xr: 3.5,
      v_max: 1.35,
      vi_lvrt_enabled: true,
      p_freeze_lvrt: true,
    };
  }

  const GFL_STATE_NAMES = [
    "i_fD", "i_fQ", "v_cD", "v_cQ", "i_gD", "i_gQ",
    "delta_pll", "x_pll", "v_p_filt", "i_d_ref", "i_q_ref",
    "x_id", "x_iq", "v_pd_ff", "v_pq_ff",
  ];
  const GFM_VSG_STATE_NAMES = [
    "i_fD", "i_fQ", "v_cD", "v_cQ", "i_gD", "i_gQ",
    "delta_vsg", "dw_vsg", "p_filt", "q_filt",
    "i_vd", "i_vq", "x_id", "x_iq",
  ];
  const GFM_DROOP_STATE_NAMES = [
    "i_fD", "i_fQ", "v_cD", "v_cQ", "i_gD", "i_gQ",
    "delta_dvc", "p_filt", "q_filt", "i_fd_lpf", "i_fq_lpf",
  ];

  const STATE_LABELS = {
    i_fD:      { zh: "滤波电流 i_fD", en: "Filter i_fD" },
    i_fQ:      { zh: "滤波电流 i_fQ", en: "Filter i_fQ" },
    v_cD:      { zh: "电容电压 v_cD", en: "Cap v_cD" },
    v_cQ:      { zh: "电容电压 v_cQ", en: "Cap v_cQ" },
    i_gD:      { zh: "电网电流 i_gD", en: "Grid i_gD" },
    i_gQ:      { zh: "电网电流 i_gQ", en: "Grid i_gQ" },
    delta_pll: { zh: "PLL 相角 δ_pll", en: "PLL Angle δ_pll" },
    x_pll:     { zh: "PLL 积分器 x_pll", en: "PLL Integrator" },
    v_p_filt:  { zh: "电压幅值滤波 Vp", en: "Voltage LPF Vp" },
    i_d_ref:   { zh: "有功电流环 id*", en: "Active Loop id*" },
    i_q_ref:   { zh: "无功电流环 iq*", en: "Reactive Loop iq*" },
    x_id:      { zh: "d轴电流积分 x_id", en: "Current PI x_id" },
    x_iq:      { zh: "q轴电流积分 x_iq", en: "Current PI x_iq" },
    v_pd_ff:   { zh: "前馈滤波 v_pd", en: "FF Filter v_pd" },
    v_pq_ff:   { zh: "前馈滤波 v_pq", en: "FF Filter v_pq" },
    delta_vsg: { zh: "VSG 功角 δ_vsg", en: "VSG Angle δ_vsg" },
    dw_vsg:    { zh: "VSG 虚拟转速 Δω", en: "VSG Speed Δω" },
    delta_dvc: { zh: "下垂相角 δ_dvc", en: "Droop Angle δ" },
    p_filt:    { zh: "有功功率滤波 P_f", en: "Power LPF P_f" },
    q_filt:    { zh: "无功功率滤波 Q_f", en: "Reactive LPF Q_f" },
    i_vd:      { zh: "虚拟定子 i_vd", en: "Virt Stator i_vd" },
    i_vq:      { zh: "虚拟定子 i_vq", en: "Virt Stator i_vq" },
    i_fd_lpf:  { zh: "主动阻尼 i_fd", en: "Act Damp i_fd" },
    i_fq_lpf:  { zh: "主动阻尼 i_fq", en: "Act Damp i_fq" },
  };

  function stateNamesFor(mode, p) {
    if (mode === "gfl") return GFL_STATE_NAMES;
    return (p && p.variant === "droop_dvc") ? GFM_DROOP_STATE_NAMES : GFM_VSG_STATE_NAMES;
  }

  function gridDerived(grid, scrOverride) {
    const scr = Math.max(scrOverride != null ? scrOverride : grid.scr, 0.2);
    const z_g = 1.0 / scr;
    const r_g = z_g / Math.sqrt(1.0 + grid.xr_ratio * grid.xr_ratio);
    const x_g = r_g * grid.xr_ratio;
    const wb = TWO_PI * grid.f_nom;
    return { wb, z_g, r_g, x_g, scr };
  }

  function saturateVector(x, y, limit) {
    const mag = Math.hypot(x, y);
    if (mag > limit && mag > 1e-12) {
      const s = limit / mag;
      return [x * s, y * s, true];
    }
    return [x, y, false];
  }

  function gridInputsAtTime(t, grid, ev) {
    let v_g = grid.v_g;
    let theta_g = 0.0;
    let df_g = 0.0;
    let scr_eff = grid.scr;
    let dp_ref = 0.0;
    let active = false;

    if (ev && ev.kind !== "none" && t >= ev.t_start) {
      const dt = t - ev.t_start;
      if (ev.kind === "sag") {
        const dur = ev.duration != null ? ev.duration : 0.25;
        const vs = ev.v_sag != null ? ev.v_sag : 0.25;
        if (dt <= dur) {
          v_g = vs;
          active = true;
        } else if (dt <= dur + 0.05) {
          const rec = (dt - dur) / 0.05;
          v_g = vs + (grid.v_g - vs) * rec;
          active = true;
        }
      } else if (ev.kind === "phase_jump") {
        theta_g = (ev.phase_deg != null ? ev.phase_deg : -30.0) * DEG2RAD;
        active = dt < 0.6;
      } else if (ev.kind === "freq_drop") {
        const df_tgt = ev.df_hz != null ? ev.df_hz : -0.5;
        const rocof = ev.rocof_hz_s != null ? ev.rocof_hz_s : -1.5;
        const t_ramp = Math.abs(rocof) > 1e-6 ? Math.abs(df_tgt / rocof) : 0.0;
        const sgn = df_tgt >= 0 ? 1.0 : -1.0;
        const rate = sgn * Math.abs(rocof);
        if (t_ramp > 1e-6 && dt < t_ramp) {
          df_g = rate * dt;
          theta_g = Math.PI * rate * dt * dt;
        } else {
          df_g = df_tgt;
          const th_ramp = Math.PI * rate * t_ramp * t_ramp;
          theta_g = th_ramp + TWO_PI * df_tgt * (dt - t_ramp);
        }
        active = dt < 1.2;
      } else if (ev.kind === "p_step") {
        dp_ref = ev.dp_step != null ? ev.dp_step : 0.30;
        active = dt < 0.5;
      } else if (ev.kind === "scr_drop") {
        scr_eff = ev.scr_post != null ? ev.scr_post : 1.5;
        active = dt < 0.8;
      }
    }

    const v_gD = v_g * Math.cos(theta_g);
    const v_gQ = v_g * Math.sin(theta_g);
    return { v_gD, v_gQ, v_g, theta_g, df_g, scr_eff, dp_ref, active };
  }

  // -------------------------------------------------------------------------
  // GFL Controller & ODE (15 states)
  // -------------------------------------------------------------------------
  function gflControlStep(x, grid, p, v_pD, v_pQ, i_fD, i_fQ, dp_ref, outCtrl) {
    const wb = TWO_PI * grid.f_nom;
    const wn_pll = TWO_PI * p.f_pll;
    const kp_pll = 2.0 * p.zeta_pll * wn_pll;
    const ki_pll = wn_pll * wn_pll;

    const w_ci = TWO_PI * p.f_ci;
    const kp_i = (w_ci * grid.l_f) / wb;
    const ki_i = w_ci * grid.r_f + (w_ci * kp_i) / 5.0;

    const delta_pll = x[6];
    const x_pll = x[7];
    const v_p_filt = Math.max(x[8], 0.05);
    const i_d_ref_f = x[9];
    const i_q_ref_f = x[10];
    const x_id = x[11];
    const x_iq = x[12];
    const v_pd_ff = x[13];
    const v_pq_ff = x[14];

    const c = Math.cos(delta_pll);
    const s = Math.sin(delta_pll);
    const v_pd = v_pD * c + v_pQ * s;
    const v_pq = -v_pD * s + v_pQ * c;
    const i_fd = i_fD * c + i_fQ * s;
    const i_fq = -i_fD * s + i_fQ * c;
    const v_p_mag = Math.hypot(v_pD, v_pQ);

    const dw_pll_rad = kp_pll * v_pq + x_pll;
    let dw_pll_pu = dw_pll_rad / wb;
    if (dw_pll_pu > 0.5) dw_pll_pu = 0.5;
    else if (dw_pll_pu < -0.5) dw_pll_pu = -0.5;

    const d_delta_pll = wb * dw_pll_pu;
    let d_x_pll = ki_pll * v_pq;
    if ((dw_pll_rad / wb > 0.5 && v_pq > 0) || (dw_pll_rad / wb < -0.5 && v_pq < 0)) {
      d_x_pll = 0.0;
    }

    const d_v_p_filt = (v_p_mag - x[8]) / Math.max(p.tau_v, 1e-4);

    const p_target = p.p_ref + dp_ref;
    const q_target = p.q_ref + p.k_qv * (grid.v_g - v_p_filt);
    const v_eff = Math.max(v_p_filt, 0.18);

    const lvrt_active = p.lvrt_enabled && v_p_filt < p.v_lvrt_th;
    let i_d_cmd, i_q_cmd;
    if (lvrt_active) {
      i_q_cmd = -Math.min(p.i_max, p.k_q_lvrt * (p.v_lvrt_th - v_p_filt) + Math.max(0.0, q_target / v_eff));
      const i_d_avail = Math.sqrt(Math.max(0.0, p.i_max * p.i_max - i_q_cmd * i_q_cmd));
      i_d_cmd = Math.max(-i_d_avail, Math.min(i_d_avail, p_target / v_eff));
    } else {
      const sat = saturateVector(p_target / v_eff, -q_target / v_eff, p.i_max);
      i_d_cmd = sat[0];
      i_q_cmd = sat[1];
    }

    const d_i_d_ref_f = (i_d_cmd - i_d_ref_f) / Math.max(p.tau_p, 1e-4);
    const d_i_q_ref_f = (i_q_cmd - i_q_ref_f) / Math.max(p.tau_p, 1e-4);

    const d_v_pd_ff = (v_pd - v_pd_ff) / Math.max(p.tau_ff, 1e-4);
    const d_v_pq_ff = (v_pq - v_pq_ff) / Math.max(p.tau_ff, 1e-4);

    const err_id = i_d_ref_f - i_fd;
    const err_iq = i_q_ref_f - i_fq;
    const w_pu = 1.0 + dw_pll_pu;

    const v_id_raw = p.k_ff * v_pd_ff - w_pu * grid.l_f * i_fq + kp_i * err_id + x_id;
    const v_iq_raw = p.k_ff * v_pq_ff + w_pu * grid.l_f * i_fd + kp_i * err_iq + x_iq;
    const vs = saturateVector(v_id_raw, v_iq_raw, p.v_max);
    const v_id = vs[0], v_iq = vs[1], v_sat = vs[2];

    const aw_gain = 1.0 / Math.max(kp_i, 1e-3);
    const d_x_id = ki_i * err_id + aw_gain * (v_id - v_id_raw) * 20.0;
    const d_x_iq = ki_i * err_iq + aw_gain * (v_iq - v_iq_raw) * 20.0;

    const v_iD = v_id * c - v_iq * s;
    const v_iQ = v_id * s + v_iq * c;

    outCtrl[0] = d_delta_pll;
    outCtrl[1] = d_x_pll;
    outCtrl[2] = d_v_p_filt;
    outCtrl[3] = d_i_d_ref_f;
    outCtrl[4] = d_i_q_ref_f;
    outCtrl[5] = d_x_id;
    outCtrl[6] = d_x_iq;
    outCtrl[7] = d_v_pd_ff;
    outCtrl[8] = d_v_pq_ff;

    return {
      v_iD,
      v_iQ,
      dw_pu: dw_pll_pu,
      freq_hz: grid.f_nom * (1.0 + dw_pll_pu),
      delta_rad: delta_pll,
      v_p_mag,
      v_sat,
      lvrt_active,
    };
  }

  const _tmpCtrlGFL = new Float64Array(9);
  function gflRHS(t, x, grid, p, ev, dxOut) {
    const gi = gridInputsAtTime(t, grid, ev);
    const gd = gridDerived(grid, gi.scr_eff);
    const wb = gd.wb;

    const i_fD = x[0], i_fQ = x[1];
    const v_cD = x[2], v_cQ = x[3];
    const i_gD = x[4], i_gQ = x[5];

    const i_cD = i_fD - i_gD;
    const i_cQ = i_fQ - i_gQ;
    const v_pD = v_cD + grid.r_d * i_cD;
    const v_pQ = v_cQ + grid.r_d * i_cQ;

    const aux = gflControlStep(x, grid, p, v_pD, v_pQ, i_fD, i_fQ, gi.dp_ref, _tmpCtrlGFL);

    dxOut[0] = (wb / grid.l_f) * (aux.v_iD - v_pD - grid.r_f * i_fD + grid.l_f * i_fQ);
    dxOut[1] = (wb / grid.l_f) * (aux.v_iQ - v_pQ - grid.r_f * i_fQ - grid.l_f * i_fD);
    dxOut[2] = (wb / grid.c_f) * (i_cD + grid.c_f * v_cQ);
    dxOut[3] = (wb / grid.c_f) * (i_cQ - grid.c_f * v_cD);
    dxOut[4] = (wb / gd.x_g) * (v_pD - gi.v_gD - gd.r_g * i_gD + gd.x_g * i_gQ);
    dxOut[5] = (wb / gd.x_g) * (v_pQ - gi.v_gQ - gd.r_g * i_gQ - gd.x_g * i_gD);
    for (let k = 0; k < 9; k++) dxOut[6 + k] = _tmpCtrlGFL[k];

    aux.p_pcc = v_pD * i_gD + v_pQ * i_gQ;
    aux.q_pcc = v_pQ * i_gD - v_pD * i_gQ;
    aux.v_pD = v_pD;
    aux.v_pQ = v_pQ;
    aux.i_gD = i_gD;
    aux.i_gQ = i_gQ;
    aux.i_g_mag = Math.hypot(i_gD, i_gQ);
    aux.v_gD = gi.v_gD;
    aux.v_gQ = gi.v_gQ;
    aux.theta_g = gi.theta_g;
    aux.delta_rel_rad = x[6] - gi.theta_g;
    aux.df_g_hz = gi.df_g;
    aux.scr_eff = gi.scr_eff;
    aux.event_active = gi.active;
    return aux;
  }

  // -------------------------------------------------------------------------
  // GFM / VSG Controller & ODE (14 states — Dynamic Virtual Admittance)
  // -------------------------------------------------------------------------
  function gfmControlStep(x, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, dp_ref, outCtrl) {
    const wb = TWO_PI * grid.f_nom;
    const w_ci = TWO_PI * p.f_ci;
    const kp_i = (w_ci * grid.l_f) / wb;
    const ki_i = w_ci * grid.r_f + (w_ci * kp_i) / 5.0;

    const delta_vsg = x[6];
    const dw_vsg = x[7];
    const p_filt = x[8];
    const q_filt = x[9];
    const i_vd = x[10];
    const i_vq = x[11];
    const x_id = x[12];
    const x_iq = x[13];

    const p_inst = v_pD * i_gD + v_pQ * i_gQ;
    const q_inst = v_pQ * i_gD - v_pD * i_gQ;

    const d_p_filt = (p_inst - p_filt) / Math.max(p.tau_p, 1e-4);
    const d_q_filt = (q_inst - q_filt) / Math.max(p.tau_q, 1e-4);

    const c = Math.cos(delta_vsg);
    const s = Math.sin(delta_vsg);
    const v_pd = v_pD * c + v_pQ * s;
    const v_pq = -v_pD * s + v_pQ * c;
    const i_fd = i_fD * c + i_fQ * s;
    const i_fq = -i_fD * s + i_fQ * c;

    const v_p_mag = Math.hypot(v_pD, v_pQ);
    const i_g_mag = Math.hypot(i_gD, i_gQ);
    const i_v_mag = Math.hypot(i_vd, i_vq);

    let vi_active = false;
    let r_v_tot = Math.max(p.r_v, 0.005);
    let x_v_tot = Math.max(p.x_v, 0.02);
    if (p.vi_lvrt_enabled && i_v_mag > p.i_th_vi) {
      vi_active = true;
      const di = i_v_mag - p.i_th_vi;
      const z_add = p.k_vi * di;
      const r_add = z_add / Math.sqrt(1.0 + p.vi_xr * p.vi_xr);
      const x_add = r_add * p.vi_xr;
      r_v_tot += r_add;
      x_v_tot += x_add;
    }

    let p_set = p.p_ref + dp_ref;
    if (p.p_freeze_lvrt && v_p_mag < 0.75) {
      p_set = Math.min(p_set, Math.max(0.10, p_set * (v_p_mag / 0.75)));
    }

    const j_eff = Math.max(p.j_virt, 0.1);
    const d_dw_vsg = (p_set - p_filt - p.d_virt * dw_vsg) / j_eff;
    const d_delta_vsg = wb * dw_vsg;

    let e_emf = p.v_ref + p.k_q * (p.q_ref - q_filt);
    if (e_emf < 0.6) e_emf = 0.6;
    else if (e_emf > 1.25) e_emf = 1.25;

    const w_pu = 1.0 + dw_vsg;
    const d_i_vd = (wb / x_v_tot) * (e_emf - v_pd - r_v_tot * i_vd + w_pu * x_v_tot * i_vq);
    const d_i_vq = (wb / x_v_tot) * (-v_pq - r_v_tot * i_vq - w_pu * x_v_tot * i_vd);

    const isat = saturateVector(i_vd, i_vq, p.i_max);
    const i_fd_ref = isat[0], i_fq_ref = isat[1], i_sat = isat[2];

    const err_id = i_fd_ref - i_fd;
    const err_iq = i_fq_ref - i_fq;
    const v_id_raw = -w_pu * grid.l_f * i_fq + kp_i * err_id + x_id;
    const v_iq_raw = w_pu * grid.l_f * i_fd + kp_i * err_iq + x_iq;
    const vs = saturateVector(v_id_raw, v_iq_raw, p.v_max);
    const v_id = vs[0], v_iq = vs[1], v_sat = vs[2];

    const aw_i = 1.0 / Math.max(kp_i, 1e-3);
    const d_x_id = ki_i * err_id + aw_i * (v_id - v_id_raw) * 20.0;
    const d_x_iq = ki_i * err_iq + aw_i * (v_iq - v_iq_raw) * 20.0;

    const v_iD = v_id * c - v_iq * s;
    const v_iQ = v_id * s + v_iq * c;
    const e_D = e_emf * c;
    const e_Q = e_emf * s;

    outCtrl[0] = d_delta_vsg;
    outCtrl[1] = d_dw_vsg;
    outCtrl[2] = d_p_filt;
    outCtrl[3] = d_q_filt;
    outCtrl[4] = d_i_vd;
    outCtrl[5] = d_i_vq;
    outCtrl[6] = d_x_id;
    outCtrl[7] = d_x_iq;

    return {
      v_iD,
      v_iQ,
      dw_pu: dw_vsg,
      freq_hz: grid.f_nom * (1.0 + dw_vsg),
      delta_rad: delta_vsg,
      e_emf,
      e_D,
      e_Q,
      v_p_mag,
      i_g_mag,
      i_sat,
      v_sat,
      vi_active,
      x_v_tot,
    };
  }

  // Variant B: P-f / Q-V Droop Direct-Voltage-Controlled (DVC) GFM (11 states)
  function gfmDroopControlStep(x, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, dp_ref, outCtrl) {
    const wb = TWO_PI * grid.f_nom;
    const delta_dvc = x[6];
    const p_filt = x[7];
    const q_filt = x[8];
    const i_fd_lpf = x[9];
    const i_fq_lpf = x[10];

    const p_inst = v_pD * i_gD + v_pQ * i_gQ;
    const q_inst = v_pQ * i_gD - v_pD * i_gQ;

    const d_p_filt = (p_inst - p_filt) / Math.max(p.tau_p_droop || 0.04, 2e-3);
    const d_q_filt = (q_inst - q_filt) / Math.max(p.tau_q, 2e-3);

    const c = Math.cos(delta_dvc);
    const s = Math.sin(delta_dvc);
    const i_fd = i_fD * c + i_fQ * s;
    const i_fq = -i_fD * s + i_fQ * c;

    const v_p_mag = Math.hypot(v_pD, v_pQ);
    const i_g_mag = Math.hypot(i_gD, i_gQ);
    const i_f_mag = Math.hypot(i_fD, i_fQ);

    let p_set = p.p_ref + dp_ref;
    if (p.p_freeze_lvrt && v_p_mag < 0.75) {
      p_set = Math.min(p_set, Math.max(0.10, p_set * (v_p_mag / 0.75)));
    }

    let dw_dvc = (p_set - p_filt) / Math.max(p.d_virt, 0.5);
    if (dw_dvc > 0.25) dw_dvc = 0.25;
    else if (dw_dvc < -0.25) dw_dvc = -0.25;
    const d_delta_dvc = wb * dw_dvc;

    let e_emf = p.v_ref + p.k_q * (p.q_ref - q_filt);
    if (e_emf < 0.6) e_emf = 0.6;
    else if (e_emf > 1.25) e_emf = 1.25;

    let r_v_add = Math.max(0.0, p.r_v - grid.r_f);
    let x_v_add = Math.max(0.0, p.x_v - grid.l_f);
    let vi_active = false;
    if (p.vi_lvrt_enabled && i_f_mag > p.i_th_vi) {
      vi_active = true;
      const di = i_f_mag - p.i_th_vi;
      const z_tvi = p.k_vi * 2.2 * di;
      const r_tvi = z_tvi / Math.sqrt(1.0 + p.vi_xr * p.vi_xr);
      const x_tvi = r_tvi * p.vi_xr;
      r_v_add += r_tvi;
      x_v_add += x_tvi;
    }

    const tau_ad = Math.max(p.tau_ad || 0.008, 1e-3);
    const r_ad = p.r_ad != null ? p.r_ad : 0.12;
    const d_i_fd_lpf = (i_fd - i_fd_lpf) / tau_ad;
    const d_i_fq_lpf = (i_fq - i_fq_lpf) / tau_ad;
    const v_ad_d = r_ad * (i_fd - i_fd_lpf);
    const v_ad_q = r_ad * (i_fq - i_fq_lpf);

    const v_id_raw = e_emf - r_v_add * i_fd + x_v_add * i_fq - v_ad_d;
    const v_iq_raw = -r_v_add * i_fq - x_v_add * i_fd - v_ad_q;
    const vs = saturateVector(v_id_raw, v_iq_raw, p.v_max);
    const v_id = vs[0], v_iq = vs[1], v_sat = vs[2];

    const v_iD = v_id * c - v_iq * s;
    const v_iQ = v_id * s + v_iq * c;
    const e_D = e_emf * c;
    const e_Q = e_emf * s;

    outCtrl[0] = d_delta_dvc;
    outCtrl[1] = d_p_filt;
    outCtrl[2] = d_q_filt;
    outCtrl[3] = d_i_fd_lpf;
    outCtrl[4] = d_i_fq_lpf;

    return {
      v_iD,
      v_iQ,
      dw_pu: dw_dvc,
      freq_hz: grid.f_nom * (1.0 + dw_dvc),
      delta_rad: delta_dvc,
      e_emf,
      e_D,
      e_Q,
      v_p_mag,
      i_g_mag,
      i_sat: vi_active,
      v_sat,
      vi_active,
      x_v_tot: grid.l_f + x_v_add,
    };
  }

  const _tmpCtrlGFM = new Float64Array(8);
  const _tmpCtrlDroop = new Float64Array(5);
  function gfmRHS(t, x, grid, p, ev, dxOut) {
    const gi = gridInputsAtTime(t, grid, ev);
    const gd = gridDerived(grid, gi.scr_eff);
    const wb = gd.wb;

    const i_fD = x[0], i_fQ = x[1];
    const v_cD = x[2], v_cQ = x[3];
    const i_gD = x[4], i_gQ = x[5];

    const i_cD = i_fD - i_gD;
    const i_cQ = i_fQ - i_gQ;
    const v_pD = v_cD + grid.r_d * i_cD;
    const v_pQ = v_cQ + grid.r_d * i_cQ;

    let aux;
    if (p.variant === "droop_dvc") {
      aux = gfmDroopControlStep(x, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, gi.dp_ref, _tmpCtrlDroop);
      for (let k = 0; k < 5; k++) dxOut[6 + k] = _tmpCtrlDroop[k];
    } else {
      aux = gfmControlStep(x, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, gi.dp_ref, _tmpCtrlGFM);
      for (let k = 0; k < 8; k++) dxOut[6 + k] = _tmpCtrlGFM[k];
    }

    dxOut[0] = (wb / grid.l_f) * (aux.v_iD - v_pD - grid.r_f * i_fD + grid.l_f * i_fQ);
    dxOut[1] = (wb / grid.l_f) * (aux.v_iQ - v_pQ - grid.r_f * i_fQ - grid.l_f * i_fD);
    dxOut[2] = (wb / grid.c_f) * (i_cD + grid.c_f * v_cQ);
    dxOut[3] = (wb / grid.c_f) * (i_cQ - grid.c_f * v_cD);
    dxOut[4] = (wb / gd.x_g) * (v_pD - gi.v_gD - gd.r_g * i_gD + gd.x_g * i_gQ);
    dxOut[5] = (wb / gd.x_g) * (v_pQ - gi.v_gQ - gd.r_g * i_gQ - gd.x_g * i_gD);

    aux.p_pcc = v_pD * i_gD + v_pQ * i_gQ;
    aux.q_pcc = v_pQ * i_gD - v_pD * i_gQ;
    aux.v_pD = v_pD;
    aux.v_pQ = v_pQ;
    aux.i_gD = i_gD;
    aux.i_gQ = i_gQ;
    aux.v_gD = gi.v_gD;
    aux.v_gQ = gi.v_gQ;
    aux.theta_g = gi.theta_g;
    aux.delta_rel_rad = x[6] - gi.theta_g;
    aux.df_g_hz = gi.df_g;
    aux.scr_eff = gi.scr_eff;
    aux.event_active = gi.active;
    return aux;
  }

  // -------------------------------------------------------------------------
  // Steady-State Equilibrium Finders
  // -------------------------------------------------------------------------
  function polishEquilibrium(x0, rhsFn) {
    const n = x0.length;
    const x = new Float64Array(x0);
    const fx = new Float64Array(n);
    const fxp = new Float64Array(n);
    const xp = new Float64Array(n);
    const xn = new Float64Array(n);
    const J = new Float64Array(n * n);
    const negFx = new Float64Array(n);
    const eps = 1e-7;

    const infNorm = (arr) => {
      let m = 0.0;
      for (let i = 0; i < arr.length; i++) {
        const v = Math.abs(arr[i]);
        if (v > m) m = v;
      }
      return m;
    };

    for (let iter = 0; iter < 20; iter++) {
      rhsFn(x, fx);
      const norm = infNorm(fx);
      if (norm < 1e-10) return { x, ok: true };
      for (let j = 0; j < n; j++) {
        xp.set(x);
        xp[j] += eps;
        rhsFn(xp, fxp);
        for (let i = 0; i < n; i++) {
          J[i * n + j] = (fxp[i] - fx[i]) / eps;
        }
      }
      for (let i = 0; i < n; i++) negFx[i] = -fx[i];
      const dx = LA.solveReal(J, negFx, n);
      if (!dx) return { x, ok: false };

      let alpha = 1.0;
      let accepted = false;
      for (let ls = 0; ls < 8; ls++) {
        for (let i = 0; i < n; i++) xn[i] = x[i] + alpha * dx[i];
        rhsFn(xn, fxp);
        if (infNorm(fxp) < norm) {
          x.set(xn);
          accepted = true;
          break;
        }
        alpha *= 0.5;
      }
      if (!accepted) {
        for (let i = 0; i < n; i++) x[i] += alpha * dx[i];
      }
    }
    rhsFn(x, fx);
    return { x, ok: infNorm(fx) < 1e-6 };
  }

  function cDiv(ar, ai, br, bi) {
    const d = br * br + bi * bi + 1e-30;
    return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d];
  }

  function solvePccPowerFlow(grid, p_ref, q_ref, k_qv) {
    const gd = gridDerived(grid);
    let vpD = grid.v_g;
    let vpQ = Math.min(0.5, (p_ref * gd.x_g) / Math.max(grid.v_g, 0.5));
    let ok = false;

    const evalRes = (d, q) => {
      const ig = cDiv(d - grid.v_g, q, gd.r_g, gd.x_g);
      const P = d * ig[0] + q * ig[1];
      const Q = q * ig[0] - d * ig[1];
      const q_tgt = q_ref + k_qv * (grid.v_g - Math.hypot(d, q));
      return [P - p_ref, Q - q_tgt, ig[0], ig[1]];
    };

    for (let it = 0; it < 50; it++) {
      const r0 = evalRes(vpD, vpQ);
      if (Math.hypot(r0[0], r0[1]) < 1e-11) {
        ok = true;
        break;
      }
      const eps = 1e-7;
      const rd = evalRes(vpD + eps, vpQ);
      const rq = evalRes(vpD, vpQ + eps);
      const j11 = (rd[0] - r0[0]) / eps, j21 = (rd[1] - r0[1]) / eps;
      const j12 = (rq[0] - r0[0]) / eps, j22 = (rq[1] - r0[1]) / eps;
      const det = j11 * j22 - j12 * j21;
      if (Math.abs(det) < 1e-12) break;
      const dD = -(j22 * r0[0] - j12 * r0[1]) / det;
      const dQ = -(-j21 * r0[0] + j11 * r0[1]) / det;
      const step = Math.min(1.0, 0.25 / Math.max(Math.hypot(dD, dQ), 1e-9));
      vpD += step * dD;
      vpQ += step * dQ;
    }
    const ig = cDiv(vpD - grid.v_g, vpQ, gd.r_g, gd.x_g);
    return { vpD, vpQ, igD: ig[0], igQ: ig[1], ok };
  }

  function gflEquilibrium(grid, p) {
    const pf = solvePccPowerFlow(grid, p.p_ref, p.q_ref, p.k_qv);
    const vc = cDiv(pf.vpD, pf.vpQ, 1.0, grid.r_d * grid.c_f);
    const icD = -grid.c_f * vc[1];
    const icQ = grid.c_f * vc[0];
    const ifD = pf.igD + icD;
    const ifQ = pf.igQ + icQ;

    const delta = Math.atan2(pf.vpQ, pf.vpD);
    const c = Math.cos(delta), s = Math.sin(delta);
    const vpd = pf.vpD * c + pf.vpQ * s;
    const vpq = -pf.vpD * s + pf.vpQ * c;
    const ifd = ifD * c + ifQ * s;
    const ifq = -ifD * s + ifQ * c;

    const viD = pf.vpD + grid.r_f * ifD - grid.l_f * ifQ;
    const viQ = pf.vpQ + grid.r_f * ifQ + grid.l_f * ifD;
    const vid = viD * c + viQ * s;
    const viq = -viD * s + viQ * c;

    const x_id = vid - p.k_ff * vpd + grid.l_f * ifq;
    const x_iq = viq - p.k_ff * vpq - grid.l_f * ifd;

    const xInit = new Float64Array([
      ifD, ifQ, vc[0], vc[1], pf.igD, pf.igQ,
      delta, 0.0, Math.hypot(pf.vpD, pf.vpQ),
      ifd, ifq, x_id, x_iq, vpd, vpq,
    ]);
    const res = polishEquilibrium(xInit, (xv, dx) => gflRHS(0.0, xv, grid, p, null, dx));
    return { x: res.x, ok: pf.ok && res.ok };
  }

  function gfmEquilibrium(grid, p) {
    const gd = gridDerived(grid);
    const rTot = gd.r_g + p.r_v;
    const xTot = gd.x_g + p.x_v;
    let delta = Math.min(0.7, (p.p_ref * Math.hypot(rTot, xTot)) / Math.max(grid.v_g * p.v_ref, 0.4));
    let eMag = p.v_ref;
    let ok = false;

    const evalRes = (dVal, eVal) => {
      const eD = eVal * Math.cos(dVal);
      const eQ = eVal * Math.sin(dVal);
      const ig = cDiv(eD - grid.v_g, eQ, rTot, xTot);
      const vpD = grid.v_g + gd.r_g * ig[0] - gd.x_g * ig[1];
      const vpQ = gd.r_g * ig[1] + gd.x_g * ig[0];
      const P = vpD * ig[0] + vpQ * ig[1];
      const Q = vpQ * ig[0] - vpD * ig[1];
      return [P - p.p_ref, eVal - (p.v_ref + p.k_q * (p.q_ref - Q)), vpD, vpQ, ig[0], ig[1], P, Q];
    };

    for (let it = 0; it < 50; it++) {
      const r0 = evalRes(delta, eMag);
      if (Math.hypot(r0[0], r0[1]) < 1e-11) {
        ok = true;
        break;
      }
      const eps = 1e-7;
      const rd = evalRes(delta + eps, eMag);
      const re = evalRes(delta, eMag + eps);
      const j11 = (rd[0] - r0[0]) / eps, j21 = (rd[1] - r0[1]) / eps;
      const j12 = (re[0] - r0[0]) / eps, j22 = (re[1] - r0[1]) / eps;
      const det = j11 * j22 - j12 * j21;
      if (Math.abs(det) < 1e-12) break;
      const dd = -(j22 * r0[0] - j12 * r0[1]) / det;
      const de = -(-j21 * r0[0] + j11 * r0[1]) / det;
      const step = Math.min(1.0, 0.25 / Math.max(Math.hypot(dd, de), 1e-9));
      delta += step * dd;
      eMag = Math.max(0.6, Math.min(1.25, eMag + step * de));
    }

    const rF = evalRes(delta, eMag);
    const vpD = rF[2], vpQ = rF[3], igD = rF[4], igQ = rF[5], pVal = rF[6], qVal = rF[7];
    const vc = cDiv(vpD, vpQ, 1.0, grid.r_d * grid.c_f);
    const ifD = igD - grid.c_f * vc[1];
    const ifQ = igQ + grid.c_f * vc[0];

    const c = Math.cos(delta), s = Math.sin(delta);
    const ifd = ifD * c + ifQ * s;
    const ifq = -ifD * s + ifQ * c;

    let xInit;
    if (p.variant === "droop_dvc") {
      xInit = new Float64Array([
        ifD, ifQ, vc[0], vc[1], igD, igQ,
        delta, pVal, qVal, ifd, ifq,
      ]);
    } else {
      const viD = vpD + grid.r_f * ifD - grid.l_f * ifQ;
      const viQ = vpQ + grid.r_f * ifQ + grid.l_f * ifD;
      const vid = viD * c + viQ * s;
      const viq = -viD * s + viQ * c;

      const x_id = vid + grid.l_f * ifq;
      const x_iq = viq - grid.l_f * ifd;

      xInit = new Float64Array([
        ifD, ifQ, vc[0], vc[1], igD, igQ,
        delta, 0.0, pVal, qVal,
        ifd, ifq, x_id, x_iq,
      ]);
    }
    const res = polishEquilibrium(xInit, (xv, dx) => gfmRHS(0.0, xv, grid, p, null, dx));
    return { x: res.x, ok: ok && res.ok };
  }

  // -------------------------------------------------------------------------
  // Exact Small-Signal Impedance, GNC Nyquist, Bode, Eigenvalues & Participation
  // -------------------------------------------------------------------------
  function openPccSubsystem(mode, xSub, v_pD, v_pQ, grid, p, dxOut) {
    const wb = TWO_PI * grid.f_nom;
    const i_fD = xSub[0], i_fQ = xSub[1];
    const v_cD = xSub[2], v_cQ = xSub[3];

    const i_cD = (v_pD - v_cD) / grid.r_d;
    const i_cQ = (v_pQ - v_cQ) / grid.r_d;
    const i_gD = i_fD - i_cD;
    const i_gQ = i_fQ - i_cQ;

    let aux;
    if (mode === "gfl") {
      const xf = new Float64Array(15);
      for (let i = 0; i < 4; i++) xf[i] = xSub[i];
      xf[4] = i_gD; xf[5] = i_gQ;
      for (let i = 0; i < 9; i++) xf[6 + i] = xSub[4 + i];
      aux = gflControlStep(xf, grid, p, v_pD, v_pQ, i_fD, i_fQ, 0.0, _tmpCtrlGFL);
      for (let i = 0; i < 9; i++) dxOut[4 + i] = _tmpCtrlGFL[i];
    } else if (p.variant === "droop_dvc") {
      const xf = new Float64Array(11);
      for (let i = 0; i < 4; i++) xf[i] = xSub[i];
      xf[4] = i_gD; xf[5] = i_gQ;
      for (let i = 0; i < 5; i++) xf[6 + i] = xSub[4 + i];
      aux = gfmDroopControlStep(xf, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, 0.0, _tmpCtrlDroop);
      for (let i = 0; i < 5; i++) dxOut[4 + i] = _tmpCtrlDroop[i];
    } else {
      const xf = new Float64Array(14);
      for (let i = 0; i < 4; i++) xf[i] = xSub[i];
      xf[4] = i_gD; xf[5] = i_gQ;
      for (let i = 0; i < 8; i++) xf[6 + i] = xSub[4 + i];
      aux = gfmControlStep(xf, grid, p, v_pD, v_pQ, i_fD, i_fQ, i_gD, i_gQ, 0.0, _tmpCtrlGFM);
      for (let i = 0; i < 8; i++) dxOut[4 + i] = _tmpCtrlGFM[i];
    }

    dxOut[0] = (wb / grid.l_f) * (aux.v_iD - v_pD - grid.r_f * i_fD + grid.l_f * i_fQ);
    dxOut[1] = (wb / grid.l_f) * (aux.v_iQ - v_pQ - grid.r_f * i_fQ - grid.l_f * i_fD);
    dxOut[2] = (wb / grid.c_f) * (i_cD + grid.c_f * v_cQ);
    dxOut[3] = (wb / grid.c_f) * (i_cQ - grid.c_f * v_cD);
    return [i_gD, i_gQ];
  }

  function analyzeSmallSignal(mode, grid, p, nFreqs, eigenvaluesOnly) {
    const N_F = nFreqs || 140;
    const eq = mode === "gfl" ? gflEquilibrium(grid, p) : gfmEquilibrium(grid, p);
    const x0 = eq.x;
    const n = x0.length;
    const names = stateNamesFor(mode, p);

    // 1. Closed-loop Jacobian & eigenvalues
    const Acl = new Float64Array(n * n);
    const xp = new Float64Array(n);
    const xm = new Float64Array(n);
    const fp = new Float64Array(n);
    const fm = new Float64Array(n);
    const eps = 1e-6;
    const rhsFn = mode === "gfl"
      ? (xv, out) => gflRHS(0.0, xv, grid, p, null, out)
      : (xv, out) => gfmRHS(0.0, xv, grid, p, null, out);

    for (let j = 0; j < n; j++) {
      xp.set(x0); xm.set(x0);
      xp[j] += eps; xm[j] -= eps;
      rhsFn(xp, fp); rhsFn(xm, fm);
      for (let i = 0; i < n; i++) {
        Acl[i * n + j] = (fp[i] - fm[i]) / (2.0 * eps);
      }
    }
    const eigs = LA.eigvalsReal(Acl, n);
    const maxReal = eigs.length ? eigs[0].re : 0.0;
    const domEig = eigs[0] || { re: 0, im: 0 };
    const domFreqHz = Math.abs(domEig.im) / TWO_PI;
    const domMag = Math.hypot(domEig.re, domEig.im);
    const domZeta = domMag > 1e-9 ? -domEig.re / domMag : 1.0;

    // Dominant oscillatory mode closest to the imaginary axis in the sub-synchronous/control band (0.2 - 120 Hz)
    let oscEigs = eigs.filter((e) => e.im > 1.2 && e.im < TWO_PI * 120.0);
    if (!oscEigs.length) oscEigs = eigs.filter((e) => e.im > 1.0);
    let leastDamped = domEig;
    if (oscEigs.length) {
      leastDamped = oscEigs.reduce((best, cur) => (cur.re > best.re ? cur : best));
    }
    const ldFreqHz = Math.abs(leastDamped.im) / TWO_PI;
    const ldMag = Math.hypot(leastDamped.re, leastDamped.im);
    const ldZeta = ldMag > 1e-9 ? -leastDamped.re / ldMag : 1.0;

    if (eigenvaluesOnly) {
      const status = !eq.ok || maxReal > 0.05
        ? "UNSTABLE"
        : (maxReal > -1.0 || (domZeta < 0.08 && domFreqHz > 0.3) ? "MARGINAL" : "STABLE");
      return {
        mode,
        eq_ok: eq.ok,
        status,
        eigs,
        max_real: maxReal,
        dom_freq_hz: domFreqHz,
        dom_zeta: domZeta,
        least_damped_freq_hz: ldFreqHz,
        least_damped_zeta: ldZeta,
      };
    }

    // Modal participation factors for dominant oscillatory mode
    const pfVec = LA.participationForEigenvalue(Acl, n, leastDamped);
    const dominantParticipation = [];
    for (let i = 0; i < n; i++) {
      dominantParticipation.push({ state: names[i], factor: pfVec[i] });
    }
    dominantParticipation.sort((a, b) => b.factor - a.factor);

    // 2. Open-PCC subsystem linearization for exact Y_inv(jw) & Z_inv(jw)
    const i_cD0 = x0[0] - x0[4];
    const i_cQ0 = x0[1] - x0[5];
    const vpD0 = x0[2] + grid.r_d * i_cD0;
    const vpQ0 = x0[3] + grid.r_d * i_cQ0;
    const thetaP0 = Math.atan2(vpQ0, vpD0);

    const ns = n - 2;
    const xSub0 = new Float64Array(ns);
    for (let i = 0; i < 4; i++) xSub0[i] = x0[i];
    for (let i = 4; i < ns; i++) xSub0[i] = x0[i + 2];

    const As = new Float64Array(ns * ns);
    const Bs = new Float64Array(ns * 2);
    const Cs = new Float64Array(2 * ns);
    const Ds = new Float64Array(4);
    const xsp = new Float64Array(ns);
    const xsm = new Float64Array(ns);
    const fsp = new Float64Array(ns);
    const fsm = new Float64Array(ns);

    for (let j = 0; j < ns; j++) {
      xsp.set(xSub0); xsm.set(xSub0);
      xsp[j] += eps; xsm[j] -= eps;
      const yp = openPccSubsystem(mode, xsp, vpD0, vpQ0, grid, p, fsp);
      const ym = openPccSubsystem(mode, xsm, vpD0, vpQ0, grid, p, fsm);
      for (let i = 0; i < ns; i++) As[i * ns + j] = (fsp[i] - fsm[i]) / (2.0 * eps);
      Cs[0 * ns + j] = (yp[0] - ym[0]) / (2.0 * eps);
      Cs[1 * ns + j] = (yp[1] - ym[1]) / (2.0 * eps);
    }
    for (let k = 0; k < 2; k++) {
      const vpDp = vpD0 + (k === 0 ? eps : 0), vpQp = vpQ0 + (k === 1 ? eps : 0);
      const vpDm = vpD0 - (k === 0 ? eps : 0), vpQm = vpQ0 - (k === 1 ? eps : 0);
      const yp = openPccSubsystem(mode, xSub0, vpDp, vpQp, grid, p, fsp);
      const ym = openPccSubsystem(mode, xSub0, vpDm, vpQm, grid, p, fsm);
      for (let i = 0; i < ns; i++) Bs[i * 2 + k] = (fsp[i] - fsm[i]) / (2.0 * eps);
      Ds[0 * 2 + k] = (yp[0] - ym[0]) / (2.0 * eps);
      Ds[1 * 2 + k] = (yp[1] - ym[1]) / (2.0 * eps);
    }

    // 3. Frequency sweep (0.5 Hz to 400 Hz log-spaced)
    const freqs = new Float64Array(N_F);
    const logMin = Math.log10(0.5);
    const logMax = Math.log10(400.0);
    for (let k = 0; k < N_F; k++) {
      freqs[k] = Math.pow(10.0, logMin + ((logMax - logMin) * k) / (N_F - 1));
    }

    const gd = gridDerived(grid);
    const c0 = Math.cos(thetaP0), s0 = Math.sin(thetaP0);
    const Rpcc = [{ re: c0, im: 0 }, { re: s0, im: 0 }, { re: -s0, im: 0 }, { re: c0, im: 0 }];
    const RpccT = [{ re: c0, im: 0 }, { re: -s0, im: 0 }, { re: s0, im: 0 }, { re: c0, im: 0 }];

    const Mre = new Float64Array(ns * ns);
    const Mim = new Float64Array(ns * ns);
    const Bim = new Float64Array(ns * 2); // all zeros

    const lam1 = new Array(N_F);
    const lam2 = new Array(N_F);
    const zdd = new Array(N_F);
    const zqq = new Array(N_F);
    const zgdd = new Array(N_F);

    let prev1 = null, prev2 = null;
    let vectorMargin = 1e9;

    for (let k = 0; k < N_F; k++) {
      const w = TWO_PI * freqs[k];
      for (let i = 0; i < ns * ns; i++) {
        Mre[i] = -As[i];
        Mim[i] = 0.0;
      }
      for (let i = 0; i < ns; i++) Mim[i * ns + i] = w;

      const sol = LA.solveComplexMulti(Mre, Mim, Bs, Bim, ns, 2);
      if (!sol) {
        lam1[k] = { re: 0, im: 0 };
        lam2[k] = { re: 0, im: 0 };
        zdd[k] = { re: 1, im: 0 };
        zqq[k] = { re: 1, im: 0 };
        zgdd[k] = { re: gd.r_g, im: 0 };
        continue;
      }

      // Y_inv = -(C * sol + D)
      const Yinv = new Array(4);
      for (let r = 0; r < 2; r++) {
        for (let col = 0; col < 2; col++) {
          let sr = Ds[r * 2 + col];
          let si = 0.0;
          for (let j = 0; j < ns; j++) {
            const cval = Cs[r * ns + j];
            sr += cval * sol.re[j * 2 + col];
            si += cval * sol.im[j * 2 + col];
          }
          Yinv[r * 2 + col] = { re: -sr, im: -si };
        }
      }

      const Zinv = LA.inv2x2Complex(Yinv);
      const Zg = [
        { re: gd.r_g, im: (w * gd.x_g) / gd.wb },
        { re: -gd.x_g, im: 0.0 },
        { re: gd.x_g, im: 0.0 },
        { re: gd.r_g, im: (w * gd.x_g) / gd.wb },
      ];

      const ZinvPcc = LA.mul2x2Complex(LA.mul2x2Complex(Rpcc, Zinv), RpccT);
      const ZgPcc = LA.mul2x2Complex(LA.mul2x2Complex(Rpcc, Zg), RpccT);
      zdd[k] = ZinvPcc[0];
      zqq[k] = ZinvPcc[3];
      zgdd[k] = ZgPcc[0];

      const L = mode === "gfl"
        ? LA.mul2x2Complex(Zg, Yinv)
        : LA.mul2x2Complex(LA.inv2x2Complex(Zg), Zinv);

      // 2x2 complex eigenvalues
      const trRe = L[0].re + L[3].re;
      const trIm = L[0].im + L[3].im;
      const detRe = (L[0].re * L[3].re - L[0].im * L[3].im) - (L[1].re * L[2].re - L[1].im * L[2].im);
      const detIm = (L[0].re * L[3].im + L[0].im * L[3].re) - (L[1].re * L[2].im + L[1].im * L[2].re);
      const discRe = (trRe * trRe - trIm * trIm) - 4.0 * detRe;
      const discIm = 2.0 * trRe * trIm - 4.0 * detIm;
      const sq = LA.csqrt(discRe, discIm);

      let e1 = { re: 0.5 * (trRe + sq.re), im: 0.5 * (trIm + sq.im) };
      let e2 = { re: 0.5 * (trRe - sq.re), im: 0.5 * (trIm - sq.im) };

      if (prev1) {
        const dSame = Math.hypot(e1.re - prev1.re, e1.im - prev1.im) + Math.hypot(e2.re - prev2.re, e2.im - prev2.im);
        const dSwap = Math.hypot(e2.re - prev1.re, e2.im - prev1.im) + Math.hypot(e1.re - prev2.re, e1.im - prev2.im);
        if (dSwap < dSame) {
          const tmp = e1; e1 = e2; e2 = tmp;
        }
      }
      lam1[k] = e1;
      lam2[k] = e2;
      prev1 = e1; prev2 = e2;

      const d1 = Math.hypot(e1.re + 1.0, e1.im);
      const d2 = Math.hypot(e2.re + 1.0, e2.im);
      if (d1 < vectorMargin) vectorMargin = d1;
      if (d2 < vectorMargin) vectorMargin = d2;
    }

    // Phase margin near unit circle crossing
    let pmDeg = 180.0;
    let pmFreqHz = 0.0;
    for (const branch of [lam1, lam2]) {
      for (let k = 0; k < N_F - 1; k++) {
        const m0 = Math.hypot(branch[k].re, branch[k].im);
        const m1 = Math.hypot(branch[k + 1].re, branch[k + 1].im);
        if ((m0 - 1.0) * (m1 - 1.0) <= 0.0) {
          const den = Math.abs(m1 - m0);
          const frac = den > 1e-12 ? Math.abs(1.0 - m0) / den : 0.5;
          const re = branch[k].re + frac * (branch[k + 1].re - branch[k].re);
          const im = branch[k].im + frac * (branch[k + 1].im - branch[k].im);
          const ang = Math.atan2(im, re) * RAD2DEG;
          const pm = 180.0 - Math.abs(ang);
          if (pm < pmDeg) {
            pmDeg = pm;
            pmFreqHz = freqs[k] + frac * (freqs[k + 1] - freqs[k]);
          }
        }
      }
    }

    let status, pmSigned;
    if (!eq.ok || maxReal > 0.05) {
      status = "UNSTABLE";
      pmSigned = pmDeg < 45.0 ? -Math.abs(pmDeg) : pmDeg;
    } else if (maxReal > -1.0 || (domZeta < 0.08 && domFreqHz > 0.3)) {
      status = "MARGINAL";
      pmSigned = pmDeg;
    } else {
      status = "STABLE";
      pmSigned = pmDeg;
    }

    return {
      mode,
      eq_ok: eq.ok,
      status,
      x0,
      eigs,
      max_real: maxReal,
      dom_freq_hz: domFreqHz,
      dom_zeta: domZeta,
      least_damped_freq_hz: ldFreqHz,
      least_damped_zeta: ldZeta,
      dominant_eig: leastDamped,
      dominant_participation: dominantParticipation,
      state_names: names,
      vector_margin: vectorMargin,
      phase_margin_deg: pmSigned,
      pm_freq_hz: pmFreqHz,
      freqs_hz: freqs,
      lam1,
      lam2,
      z_dd: zdd,
      z_qq: zqq,
      z_g_dd: zgdd,
    };
  }

  // -------------------------------------------------------------------------
  // Real-Time Twin-Inverter Simulation Session (GFL + GFM simultaneously)
  // -------------------------------------------------------------------------
  class TwinLabSimulator {
    constructor(grid, gfl, gfm) {
      this.grid = Object.assign(defaultGrid(), grid || {});
      this.gfl = Object.assign(defaultGFL(), gfl || {});
      this.gfm = Object.assign(defaultGFM(), gfm || {});
      this.dt = 1e-4; // 100 us = 10 kHz RK4 integration
      this.event = null;
      this.t = 0.0;
      this.maxSamples = 1800; // 3.6 s window at 500 Hz display sampling
      this.sampleStride = 20; // record every 2 ms (500 Hz)
      this._stepCounter = 0;

      // Scratch buffers sized for max state count (15 for GFL, 14 for GFM)
      this._k1_l = new Float64Array(15); this._k2_l = new Float64Array(15);
      this._k3_l = new Float64Array(15); this._k4_l = new Float64Array(15);
      this._xt_l = new Float64Array(15);
      this._k1_m = new Float64Array(14); this._k2_m = new Float64Array(14);
      this._k3_m = new Float64Array(14); this._k4_m = new Float64Array(14);
      this._xt_m = new Float64Array(14);

      this.reset();
    }

    reset() {
      const eqL = gflEquilibrium(this.grid, this.gfl);
      const eqM = gfmEquilibrium(this.grid, this.gfm);
      this.xGFL = new Float64Array(eqL.x);
      this.xGFM = new Float64Array(eqM.x);
      this.nGFM = this.xGFM.length;
      this.t = 0.0;
      this.event = null;
      this._stepCounter = 0;
      this.gflDiverged = false;
      this.gfmDiverged = false;
      this.eventMarkers = [];

      // Ring buffer arrays (history)
      this.history = {
        t: [],
        f_gfl: [], f_gfm: [], f_grid: [],
        p_gfl: [], p_gfm: [],
        q_gfl: [], q_gfm: [],
        vp_gfl: [], vp_gfm: [],
        ig_gfl: [], ig_gfm: [],
        delta_gfl: [], delta_gfm: [],
        df_gfl: [], df_gfm: [],
        va_gfl: [], vb_gfl: [], vc_gfl: [],
        va_gfm: [], vb_gfm: [], vc_gfm: [],
        ia_gfl: [], ib_gfl: [], ic_gfl: [],
        ia_gfm: [], ib_gfm: [], ic_gfm: [],
      };

      this.latestGFL = gflRHS(0.0, this.xGFL, this.grid, this.gfl, null, this._k1_l);
      this.latestGFM = gfmRHS(0.0, this.xGFM, this.grid, this.gfm, null, this._k1_m);
      this._recordSample();
    }

    injectEvent(ev) {
      this.event = Object.assign({ t_start: this.t + 0.002 }, ev);
      this.eventMarkers.push({ t: this.event.t_start, kind: this.event.kind });
      if (this.eventMarkers.length > 12) this.eventMarkers.shift();
    }

    exportCaseJSON(meta) {
      const ev = this.event ? Object.assign({}, this.event) : { kind: "none" };
      return {
        schema: "weak-grid-lab/case/v1",
        metadata: {
          exported_at: new Date().toISOString(),
          preset: (meta && meta.preset) || "custom",
          notes: (meta && meta.notes) || "",
        },
        solver: {
          dt: this.dt,
          viewMode: (meta && meta.viewMode) || "twin",
          gfmVariant: this.gfm.variant || "vsg_va",
        },
        grid: Object.assign({}, this.grid),
        gfl: Object.assign({}, this.gfl),
        gfm: Object.assign({}, this.gfm),
        event: ev,
      };
    }

    importCaseJSON(payload) {
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid case JSON");
      if (payload.schema && payload.schema !== "weak-grid-lab/case/v1") {
        throw new Error("Unsupported case schema: " + payload.schema);
      }
      for (const key of ["grid", "gfl", "gfm", "event", "solver", "metadata"]) {
        if (key in payload && (!payload[key] || typeof payload[key] !== "object" || Array.isArray(payload[key]))) {
          throw new Error("Expected an object for " + key);
        }
      }
      const { dt = 1e-4 } = payload.solver || {};
      if (!Number.isFinite(dt) || dt < 2e-5 || dt > 5e-4) throw new Error("Invalid solver.dt");
      if (payload.event?.t_start !== undefined && !Number.isFinite(payload.event.t_start)) {
        throw new Error("Invalid event.t_start");
      }
      Object.assign(this.grid, defaultGrid(), payload.grid);
      Object.assign(this.gfl, defaultGFL(), payload.gfl);
      Object.assign(this.gfm, defaultGFM(), payload.gfm);
      if (payload.solver && payload.solver.gfmVariant && (!payload.gfm || !payload.gfm.variant)) {
        this.gfm.variant = payload.solver.gfmVariant;
      }
      this.dt = dt;
      this.reset();
      // Schedule before any UI warm-up so early disturbances are replayed too.
      if (payload.event?.kind && payload.event.kind !== "none") {
        this.injectEvent({ ...payload.event, t_start: payload.event.t_start ?? 0.2 });
      }
      return {
        viewMode: (payload.solver && payload.solver.viewMode) || "twin",
        preset: (payload.metadata && payload.metadata.preset) || "custom",
        event: payload.event || null,
      };
    }

    _rk4StepOne(x, n, rhsFn, k1, k2, k3, k4, xt) {
      const dt = this.dt;
      const t = this.t;
      const aux = rhsFn(t, x, k1);
      for (let i = 0; i < n; i++) xt[i] = x[i] + 0.5 * dt * k1[i];
      rhsFn(t + 0.5 * dt, xt, k2);
      for (let i = 0; i < n; i++) xt[i] = x[i] + 0.5 * dt * k2[i];
      rhsFn(t + 0.5 * dt, xt, k3);
      for (let i = 0; i < n; i++) xt[i] = x[i] + dt * k3[i];
      rhsFn(t + dt, xt, k4);
      const dt6 = dt / 6.0;
      for (let i = 0; i < n; i++) {
        x[i] += dt6 * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]);
      }
      return aux;
    }

    stepDuration(simSeconds) {
      const nSteps = Math.max(1, Math.round(simSeconds / this.dt));
      const rhsL = (tt, xv, out) => gflRHS(tt, xv, this.grid, this.gfl, this.event, out);
      const rhsM = (tt, xv, out) => gfmRHS(tt, xv, this.grid, this.gfm, this.event, out);

      for (let s = 0; s < nSteps; s++) {
        if (!this.gflDiverged) {
          this.latestGFL = this._rk4StepOne(
            this.xGFL, 15, rhsL, this._k1_l, this._k2_l, this._k3_l, this._k4_l, this._xt_l
          );
          for (let i = 0; i < 15; i++) {
            if (!Number.isFinite(this.xGFL[i]) || Math.abs(this.xGFL[i]) > 120.0) {
              this.gflDiverged = true;
              break;
            }
          }
        }
        if (!this.gfmDiverged) {
          this.latestGFM = this._rk4StepOne(
            this.xGFM, this.nGFM, rhsM, this._k1_m, this._k2_m, this._k3_m, this._k4_m, this._xt_m
          );
          for (let i = 0; i < this.nGFM; i++) {
            if (!Number.isFinite(this.xGFM[i]) || Math.abs(this.xGFM[i]) > 120.0) {
              this.gfmDiverged = true;
              break;
            }
          }
        }
        this.t += this.dt;
        this._stepCounter++;
        if (this._stepCounter >= this.sampleStride) {
          this._stepCounter = 0;
          this._recordSample();
        }
      }
    }

    _abcFromDQ(d, q, wt) {
      const a = d * Math.cos(wt) - q * Math.sin(wt);
      const b = d * Math.cos(wt - TWO_PI / 3.0) - q * Math.sin(wt - TWO_PI / 3.0);
      const c = d * Math.cos(wt + TWO_PI / 3.0) - q * Math.sin(wt + TWO_PI / 3.0);
      return [a, b, c];
    }

    _recordSample() {
      const h = this.history;
      const L = this.latestGFL;
      const M = this.latestGFM;
      const wt = TWO_PI * this.grid.f_nom * this.t;

      h.t.push(this.t);
      h.f_gfl.push(this.gflDiverged ? NaN : L.freq_hz);
      h.f_gfm.push(this.gfmDiverged ? NaN : M.freq_hz);
      h.f_grid.push(this.grid.f_nom + (M.df_g_hz || 0.0));

      h.p_gfl.push(this.gflDiverged ? NaN : L.p_pcc);
      h.p_gfm.push(this.gfmDiverged ? NaN : M.p_pcc);
      h.q_gfl.push(this.gflDiverged ? NaN : L.q_pcc);
      h.q_gfm.push(this.gfmDiverged ? NaN : M.q_pcc);

      h.vp_gfl.push(this.gflDiverged ? NaN : L.v_p_mag);
      h.vp_gfm.push(this.gfmDiverged ? NaN : M.v_p_mag);
      h.ig_gfl.push(this.gflDiverged ? NaN : L.i_g_mag);
      h.ig_gfm.push(this.gfmDiverged ? NaN : M.i_g_mag);

      // Wrap relative angle into [-180, 180] for clean display when oscillating
      const wrapDeg = (rad) => {
        let d = rad * RAD2DEG;
        while (d > 180) d -= 360;
        while (d < -180) d += 360;
        return d;
      };
      h.delta_gfl.push(this.gflDiverged ? NaN : wrapDeg(L.delta_rel_rad));
      h.delta_gfm.push(this.gfmDiverged ? NaN : wrapDeg(M.delta_rel_rad));
      h.df_gfl.push(this.gflDiverged ? NaN : L.freq_hz - this.grid.f_nom - (L.df_g_hz || 0.0));
      h.df_gfm.push(this.gfmDiverged ? NaN : M.freq_hz - this.grid.f_nom - (M.df_g_hz || 0.0));

      const vL = this.gflDiverged ? [NaN, NaN, NaN] : this._abcFromDQ(L.v_pD, L.v_pQ, wt);
      const vM = this.gfmDiverged ? [NaN, NaN, NaN] : this._abcFromDQ(M.v_pD, M.v_pQ, wt);
      const iL = this.gflDiverged ? [NaN, NaN, NaN] : this._abcFromDQ(L.i_gD, L.i_gQ, wt);
      const iM = this.gfmDiverged ? [NaN, NaN, NaN] : this._abcFromDQ(M.i_gD, M.i_gQ, wt);

      h.va_gfl.push(vL[0]); h.vb_gfl.push(vL[1]); h.vc_gfl.push(vL[2]);
      h.va_gfm.push(vM[0]); h.vb_gfm.push(vM[1]); h.vc_gfm.push(vM[2]);
      h.ia_gfl.push(iL[0]); h.ib_gfl.push(iL[1]); h.ic_gfl.push(iL[2]);
      h.ia_gfm.push(iM[0]); h.ib_gfm.push(iM[1]); h.ic_gfm.push(iM[2]);

      if (h.t.length > this.maxSamples) {
        for (const k in h) h[k].shift();
      }
    }

    _formatCsvNumber(val, digits) {
      return Number.isFinite(val) ? val.toFixed(digits) : "";
    }

    _activeTriggerTime() {
      const h = this.history;
      if (h.t.length < 2 || !this.eventMarkers.length) return null;
      const tMin = h.t[0];
      const tMax = h.t[h.t.length - 1];
      for (let i = this.eventMarkers.length - 1; i >= 0; i--) {
        const tm = this.eventMarkers[i].t;
        if (tm > tMin + 1e-9 && tm <= tMax + 1e-9) return tm;
      }
      return null;
    }

    hasExportTriggerEdge() {
      return this._activeTriggerTime() !== null;
    }

    /**
     * Export a clean single-inverter time-domain CSV ("gfl" or "gfm") with
     * identical column names and a 0->1 trigger_event marker so GFM (baseline)
     * and GFL (candidate) files can be dropped directly into TraceLab CSV.
     */
    exportInverterCSV(mode) {
      if (mode !== "gfl" && mode !== "gfm") {
        throw new Error(`Unsupported CSV export mode: ${mode}`);
      }
      const h = this.history;
      const sfx = mode === "gfl" ? "gfl" : "gfm";
      const trigT = this._activeTriggerTime();
      const lines = [
        "time_s,freq_Hz,P_pu,Q_pu,Vp_pu,Ig_pu,delta_deg,trigger_event,va_pu,vb_pu,vc_pu,ia_pu,ib_pu,ic_pu",
      ];
      for (let i = 0; i < h.t.length; i++) {
        const f = h[`f_${sfx}`][i];
        const p = h[`p_${sfx}`][i];
        const q = h[`q_${sfx}`][i];
        const vp = h[`vp_${sfx}`][i];
        const ig = h[`ig_${sfx}`][i];
        const delta = h[`delta_${sfx}`][i];
        if (!Number.isFinite(f) || !Number.isFinite(p) || !Number.isFinite(vp) || !Number.isFinite(ig)) {
          continue;
        }
        const trig = trigT !== null && h.t[i] >= trigT - 1e-9 ? "1" : "0";
        lines.push([
          h.t[i].toFixed(4),
          f.toFixed(4),
          p.toFixed(4),
          this._formatCsvNumber(q, 4),
          vp.toFixed(4),
          ig.toFixed(4),
          this._formatCsvNumber(delta, 3),
          trig,
          this._formatCsvNumber(h[`va_${sfx}`][i], 4),
          this._formatCsvNumber(h[`vb_${sfx}`][i], 4),
          this._formatCsvNumber(h[`vc_${sfx}`][i], 4),
          this._formatCsvNumber(h[`ia_${sfx}`][i], 4),
          this._formatCsvNumber(h[`ib_${sfx}`][i], 4),
          this._formatCsvNumber(h[`ic_${sfx}`][i], 4),
        ].join(","));
      }
      return lines.join("\n") + "\n";
    }

    exportCSV(mode) {
      if (mode === "gfl" || mode === "gfm") {
        return this.exportInverterCSV(mode);
      }
      const h = this.history;
      const lines = [
        "t_s,f_gfl_Hz,f_gfm_Hz,P_gfl_pu,P_gfm_pu,Q_gfl_pu,Q_gfm_pu,Vp_gfl_pu,Vp_gfm_pu,Ig_gfl_pu,Ig_gfm_pu,delta_gfl_deg,delta_gfm_deg",
      ];
      for (let i = 0; i < h.t.length; i++) {
        lines.push([
          h.t[i].toFixed(4),
          this._formatCsvNumber(h.f_gfl[i], 4), this._formatCsvNumber(h.f_gfm[i], 4),
          this._formatCsvNumber(h.p_gfl[i], 4), this._formatCsvNumber(h.p_gfm[i], 4),
          this._formatCsvNumber(h.q_gfl[i], 4), this._formatCsvNumber(h.q_gfm[i], 4),
          this._formatCsvNumber(h.vp_gfl[i], 4), this._formatCsvNumber(h.vp_gfm[i], 4),
          this._formatCsvNumber(h.ig_gfl[i], 4), this._formatCsvNumber(h.ig_gfm[i], 4),
          this._formatCsvNumber(h.delta_gfl[i], 3), this._formatCsvNumber(h.delta_gfm[i], 3),
        ].join(","));
      }
      return lines.join("\n") + "\n";
    }
  }

  // Scenario Presets (matching python/weak_grid_lab/presets.py)
  const PRESETS = {
    strong_baseline: {
      name_zh: "1. 强电网基准 (SCR=8)",
      name_en: "1. Strong Grid (SCR=8)",
      desc_zh: "高短路比基准工况：GFL 与 GFM 相位裕度均较充裕，功率阶跃后收敛平稳。",
      desc_en: "Stiff-grid baseline: both GFL and GFM have positive phase margin and damped step response.",
      grid: { scr: 8.0, xr_ratio: 8.0 },
      gfl: { p_ref: 0.8, f_pll: 12.0, zeta_pll: 0.707, k_ff: 0.20, lvrt_enabled: true },
      gfm: { p_ref: 0.8, j_virt: 6.0, d_virt: 25.0, x_v: 0.15, vi_lvrt_enabled: true, p_freeze_lvrt: true },
      event: { kind: "p_step", dp_step: 0.20 },
    },
    weak_pll_instability: {
      name_zh: "2. 弱电网 PLL 失稳 (SCR=1.35)",
      name_en: "2. Weak Grid PLL SSO (SCR=1.35)",
      desc_zh: "低短路比与高 PLL 带宽组合导致 GFL 出现约 18.4 Hz 次同步振荡失稳；同工况下 GFM 保持小信号稳定。",
      desc_en: "Low SCR combined with a 35 Hz PLL bandwidth drives GFL into ~18.4 Hz SSO, while GFM remains small-signal stable.",
      grid: { scr: 1.35, xr_ratio: 8.0 },
      gfl: { p_ref: 0.85, f_pll: 35.0, zeta_pll: 0.65, k_ff: 0.20, lvrt_enabled: true },
      gfm: { p_ref: 0.85, j_virt: 6.0, d_virt: 25.0, x_v: 0.15, vi_lvrt_enabled: true, p_freeze_lvrt: true },
      event: { kind: "p_step", dp_step: 0.05 },
    },
    gfm_low_damping: {
      name_zh: "3. 强电网低阻尼 VSG 摇摆",
      name_en: "3. Stiff Grid VSG Swing",
      desc_zh: "对偶失稳工况：强电网下阻尼 D 偏小且惯量 J 偏大时，VSG 出现约 1.7 Hz 欠阻尼功角摇摆，GFL 维持稳定。",
      desc_en: "Dual instability case: on a stiff grid with small D and large J, VSG develops a ~1.7 Hz poorly damped swing while GFL stays stable.",
      grid: { scr: 8.0, xr_ratio: 10.0 },
      gfl: { p_ref: 0.8, f_pll: 12.0, zeta_pll: 0.707, k_ff: 0.20, lvrt_enabled: true },
      gfm: { p_ref: 0.8, j_virt: 14.0, d_virt: 1.5, x_v: 0.06, vi_lvrt_enabled: true, p_freeze_lvrt: true },
      event: { kind: "p_step", dp_step: 0.15 },
    },
    lvrt_fault: {
      name_zh: "4. 深度短路 LVRT (Vg→0.2pu)",
      name_en: "4. Deep Fault LVRT (0.2pu)",
      desc_zh: "250 ms 对称电压跌落至 0.2 pu：对比 GFL 无功电流优先穿越与 GFM 自适应虚拟阻抗限流及功角恢复。",
      desc_en: "250 ms symmetrical sag to 0.2 pu: compares GFL reactive-current priority against GFM virtual-impedance current limiting.",
      grid: { scr: 3.0, xr_ratio: 7.0 },
      gfl: { p_ref: 0.8, f_pll: 10.0, zeta_pll: 0.707, k_ff: 0.20, lvrt_enabled: true },
      gfm: { p_ref: 0.8, j_virt: 6.0, d_virt: 25.0, x_v: 0.15, vi_lvrt_enabled: true, p_freeze_lvrt: true },
      event: { kind: "sag", duration: 0.25, v_sag: 0.20 },
    },
    freq_inertia: {
      name_zh: "5. 频率跌落与虚拟惯量 (-0.5Hz)",
      name_en: "5. Freq Drop & Inertia (-0.5Hz)",
      desc_zh: "电网频率按 -1.5 Hz/s 跌落：GFM 输出虚拟惯量与一次调频有功增量，GFL 维持设定有功被动跟随。",
      desc_en: "Grid frequency drops at -1.5 Hz/s: GFM supplies inertial and droop active-power support while GFL holds its setpoint.",
      grid: { scr: 3.0, xr_ratio: 7.0 },
      gfl: { p_ref: 0.7, f_pll: 14.0, zeta_pll: 0.707, k_ff: 0.20, lvrt_enabled: true },
      gfm: { p_ref: 0.7, j_virt: 8.0, d_virt: 25.0, x_v: 0.15, vi_lvrt_enabled: true, p_freeze_lvrt: true },
      event: { kind: "freq_drop", df_hz: -0.5, rocof_hz_s: -1.5 },
    },
    phase_jump: {
      name_zh: "6. 弱电网相位跳变 (-35°)",
      name_en: "6. Weak Grid Phase Jump (-35°)",
      desc_zh: "线路跳闸导致 -35° 电网相角阶跃：对比弱电网下 GFL 锁相环暂态冲击与 GFM 虚拟转子惯性过渡。",
      desc_en: "-35 deg grid phase jump on a weak grid: compares GFL PLL synchronization transient against GFM inertial angle response.",
      grid: { scr: 2.0, xr_ratio: 7.0 },
      gfl: { p_ref: 0.75, f_pll: 18.0, zeta_pll: 0.707, k_ff: 0.20, lvrt_enabled: true },
      gfm: { p_ref: 0.75, j_virt: 6.0, d_virt: 25.0, x_v: 0.15, vi_lvrt_enabled: true, p_freeze_lvrt: true },
      event: { kind: "phase_jump", phase_deg: -35.0 },
    },
  };

  // -------------------------------------------------------------------------
  // Interactive 2D Stability Boundary Heatmap (Click-to-Jump Phase Diagram)
  // -------------------------------------------------------------------------
  function computeStabilityHeatmap(mapKind, gridBase, gflBase, gfmBase) {
    const nx = 16;
    const ny = 14;
    const xs = new Float64Array(nx);
    const ys = new Float64Array(ny);
    const vals = new Float64Array(nx * ny); // max Re(lambda)
    const freqs = new Float64Array(nx * ny);

    let xLabel = "", yLabel = "", xMin = 0, xMax = 1, yMin = 0, yMax = 1;
    let mode = "gfl";

    if (mapKind === "gfl_scr_pll") {
      mode = "gfl";
      xMin = 1.15; xMax = 5.5;
      yMin = 4.0; yMax = 48.0;
      xLabel = "SCR"; yLabel = "f_PLL (Hz)";
    } else if (gfmBase.variant === "droop_dvc") {
      mode = "gfm";
      xMin = 1.2; xMax = 10.0;
      yMin = 0.5; yMax = 25.0;
      xLabel = "SCR"; yLabel = "D (pu)";
    } else {
      mode = "gfm";
      xMin = 1.0; xMax = 18.0;
      yMin = 0.5; yMax = 25.0;
      xLabel = "J (s)"; yLabel = "D (pu)";
    }

    for (let i = 0; i < nx; i++) xs[i] = xMin + ((xMax - xMin) * i) / (nx - 1);
    for (let j = 0; j < ny; j++) ys[j] = yMin + ((yMax - yMin) * j) / (ny - 1);

    const gTmp = Object.assign({}, gridBase);
    const lTmp = Object.assign({}, gflBase);
    const mTmp = Object.assign({}, gfmBase);

    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        if (mapKind === "gfl_scr_pll") {
          gTmp.scr = xs[i];
          lTmp.f_pll = ys[j];
        } else if (gfmBase.variant === "droop_dvc") {
          gTmp.scr = xs[i];
          mTmp.d_virt = ys[j];
        } else {
          mTmp.j_virt = xs[i];
          mTmp.d_virt = ys[j];
        }
        const an = analyzeSmallSignal(mode, gTmp, mode === "gfl" ? lTmp : mTmp, 2, true);
        vals[j * nx + i] = an.eq_ok ? an.max_real : 80.0;
        freqs[j * nx + i] = an.least_damped_freq_hz;
      }
    }

    return {
      mapKind,
      mode,
      variant: gfmBase.variant,
      nx, ny, xs, ys, vals, freqs,
      xMin, xMax, yMin, yMax,
      xLabel, yLabel,
    };
  }

  global.LabPhysics = {
    defaultGrid,
    defaultGFL,
    defaultGFM,
    STATE_LABELS,
    stateNamesFor,
    gridDerived,
    gflRHS,
    gfmRHS,
    gflEquilibrium,
    gfmEquilibrium,
    analyzeSmallSignal,
    computeStabilityHeatmap,
    TwinLabSimulator,
    PRESETS,
  };
})(typeof window !== "undefined" ? window : globalThis);
