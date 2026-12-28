/**
 * WeakGrid-GFM Lab — Interactive Application Controller
 * Drives 60 FPS real-time RK4 simulation, live small-signal impedance/eigenvalue
 * recomputation, numeric controls, canvas readouts, presets, fault injection,
 * bilingual i18n, and CSV / Case JSON export.
 */

(function () {
  "use strict";

  const P = window.LabPhysics;
  const C = window.LabCharts;

  // Internationalization dictionary
  const I18N = {
    zh: {
      page_title: "WeakGrid-GFM Lab — 弱电网与构网型逆变器失稳实验室",
      title: "WeakGrid-GFM Lab",
      mode_twin: "双机对比",
      pause: "暂停",
      play: "运行",
      reset: "重置",
      data_menu: "数据 / 导出",
      export_csv_pair: "导出 GFM + GFL 配对 CSV (TraceLab)",
      export_csv_gfm: "导出 GFM 时域 CSV",
      export_csv_gfl: "导出 GFL 时域 CSV",
      export_csv_twin: "导出合并双机 CSV",
      open_tracelab: "打开 TraceLab CSV 对比 ↗",
      export_no_trigger_hint: "当前窗口无扰动事件：在 TraceLab 中可选「首个采样点」对齐，或先注入一次扰动再导出。",
      export_pair_done: "已触发 GFM + GFL 配对 CSV 下载；如浏览器提示多文件下载请选择允许，或分项单独导出。",
      export_json: "导出工况 JSON",
      import_json: "导入工况 JSON",
      theory_btn: "模型说明",
      sec_presets: "典型场景",
      sec_core: "核心参数",
      sec_disturb: "扰动注入",
      sec_advanced: "进阶参数与限流选项",
      sec_grid: "交流电网与功率指令",
      sec_gfm: "GFM 阻抗与穿越限流",
      sec_gfl: "GFL (SRF-PLL) 参数",
      ev_sag: "深度短路 LVRT",
      ev_phase: "相位跳变 -35°",
      ev_freq: "频率跌落 -0.5Hz",
      ev_pstep: "功率阶跃 +0.2",
      ev_scr: "N-1 线路跳闸 (SCR → 1.4)",
      lbl_scr: "短路比 SCR",
      lbl_xr: "电网阻抗比 X/R",
      lbl_pref: "有功指令 P_ref",
      lbl_qref: "无功指令 Q_ref",
      var_vsg: "VSG 虚拟导纳",
      var_droop: "P-f 下垂直控",
      lbl_j: "虚拟惯量 J = 2H",
      hint_j_na: "(下垂不适用)",
      lbl_d: "虚拟阻尼 D",
      lbl_xv: "虚拟电抗 X_v",
      lbl_kq: "Q-V 下垂 k_q",
      lbl_vilvrt: "自适应虚拟阻抗 LVRT 限流",
      lbl_pfreeze: "故障期有功降载防功角失步",
      lbl_fpll: "锁相环带宽 f_PLL",
      lbl_zpll: "PLL 阻尼比 ζ_PLL",
      lbl_kff: "电压前馈 k_ff",
      lbl_gfllvrt: "LVRT 无功电流优先支撑",
      kpi_mode: "主导模态",
      status_idle: "10 kHz RK4 · 小信号线性化模型有效",
      status_large_sig: "大信号限幅/LVRT 生效：小信号阻抗判据 (GNC / Bode / 极点) 暂不适用，请以时域波形与相轨迹为准",
      status_trip_gfl: "GFL 已失步发散跳闸 (TRIP) — 可点击「重置」或调高 SCR / 降低 f_PLL 重新测试",
      status_trip_gfm: "GFM 已失步发散跳闸 (TRIP) — 可点击「重置」或增大阻尼 D / 调整参数重新测试",
      status_trip_both: "GFL 与 GFM 均已失步发散跳闸 (TRIP) — 可点击「重置」并调整电网或控制器参数",
      inst_scope: "数字示波器 (10 kHz RK4)",
      tab_dq: "dq 波形",
      tab_abc: "三相 abc",
      inst_stab: "小信号稳定性",
      tab_nyq: "奈奎斯特",
      tab_bode: "波特图",
      tab_poles: "极点/参与",
      tab_heatmap: "稳定域相图",
      hm_gfm: "GFM 相图",
      hm_hint: "点击跳转工况 · 白线 Re(λ)=0",
      inst_phase: "功角轨迹与静态极限",
      tab_portrait: "相轨迹 δ-Δf",
      tab_pdelta: "功角曲线 P-δ",
      inst_phasor: "同步旋转相量图 (D-Q)",
      modal_title: "电气内核数学模型与适用域",
    },
    en: {
      page_title: "WeakGrid-GFM Lab — Weak Grid & GFM/VSG Instability Lab",
      title: "WeakGrid-GFM Lab",
      mode_twin: "Twin",
      pause: "Pause",
      play: "Run",
      reset: "Reset",
      data_menu: "Data / Export",
      export_csv_pair: "Export GFM + GFL Pair CSV (TraceLab)",
      export_csv_gfm: "Export GFM Time-Domain CSV",
      export_csv_gfl: "Export GFL Time-Domain CSV",
      export_csv_twin: "Export Combined Twin CSV",
      open_tracelab: "Open TraceLab CSV ↗",
      export_no_trigger_hint: "No disturbance edge in window — choose \"First sample\" in TraceLab CSV, or inject a disturbance first.",
      export_pair_done: "Triggered GFM + GFL pair download; allow multiple downloads if prompted, or export each file separately.",
      export_json: "Export Case JSON",
      import_json: "Import Case JSON",
      theory_btn: "Model",
      sec_presets: "Scenario",
      sec_core: "Core Parameters",
      sec_disturb: "Disturbance Injection",
      sec_advanced: "Advanced Parameters & Limits",
      sec_grid: "AC Grid & Power Setpoints",
      sec_gfm: "GFM Impedance & LVRT",
      sec_gfl: "GFL (SRF-PLL) Parameters",
      ev_sag: "LVRT Sag 0.2pu",
      ev_phase: "Phase -35°",
      ev_freq: "Freq -0.5Hz",
      ev_pstep: "Power +0.2pu",
      ev_scr: "N-1 Line Trip (SCR → 1.4)",
      lbl_scr: "Short-Circuit Ratio (SCR)",
      lbl_xr: "Grid X/R Ratio",
      lbl_pref: "Active Power P_ref",
      lbl_qref: "Reactive Power Q_ref",
      var_vsg: "VSG Virtual Adm",
      var_droop: "P-f Droop DVC",
      lbl_j: "Virtual Inertia J = 2H",
      hint_j_na: "(N/A)",
      lbl_d: "Virtual Damping D",
      lbl_xv: "Virtual Reactance X_v",
      lbl_kq: "Q-V Droop k_q",
      lbl_vilvrt: "Adaptive Virtual-Z LVRT Limiter",
      lbl_pfreeze: "Fault Active-Power Freeze",
      lbl_fpll: "PLL Bandwidth f_PLL",
      lbl_zpll: "PLL Damping ζ_PLL",
      lbl_kff: "Voltage Feedforward k_ff",
      lbl_gfllvrt: "LVRT Reactive Priority",
      kpi_mode: "Dominant Mode",
      status_idle: "10 kHz RK4 · Small-signal linearized model valid",
      status_large_sig: "Large-signal limiter / LVRT active — small-signal GNC, Bode, and s-plane poles do not apply during saturation",
      status_trip_gfl: "GFL tripped (loss of synchronism) — click Reset or raise SCR / lower f_PLL to retest",
      status_trip_gfm: "GFM tripped (loss of synchronism) — click Reset or raise damping D to retest",
      status_trip_both: "Both GFL and GFM tripped (loss of synchronism) — click Reset and adjust grid/controller parameters",
      inst_scope: "Oscilloscope (10 kHz RK4)",
      tab_dq: "dq Traces",
      tab_abc: "3-Ph abc",
      inst_stab: "Stability",
      tab_nyq: "Nyquist",
      tab_bode: "Bode",
      tab_poles: "Poles & PF",
      tab_heatmap: "Phase Map",
      hm_gfm: "GFM Map",
      hm_hint: "Click to jump · White: Re(λ)=0",
      inst_phase: "Power-Angle Trajectory",
      tab_portrait: "Phase δ-Δf",
      tab_pdelta: "Curve P-δ",
      inst_phasor: "Synchronous Phasors (D-Q)",
      modal_title: "Electrical Kernel, Benchmarks & Scope of Validity",
    },
  };

  // App state
  const state = {
    lang: "zh",
    running: true,
    speed: 0.5,
    viewMode: "twin",          // twin | gfl | gfm
    scopeMode: "dq",           // dq | abc
    abcSource: "gfm",          // gfm | gfl (used in twin + abc mode)
    showQ: true,
    showIg: true,
    scopeHoverX: null,
    stabTab: "nyquist",        // nyquist | bode | poles | heatmap
    stabHover: null,           // { px, py } for Nyquist/Bode/Poles readout
    heatmapKind: "gfl_scr_pll", // gfl_scr_pll | gfm_map
    heatmap: null,
    heatmapStale: false,
    heatmapHover: null,
    portraitMode: "phase",     // phase | pdelta
    currentPreset: "weak_pll_instability",
    preTripScr: null,
    noticeKey: null,
    largeSigHoldUntil: 0,
    lastLargeSigTags: [],
    anGFL: null,
    anGFM: null,
  };

  const LARGE_SIG_HOLD_MS = 500;

  const sim = new P.TwinLabSimulator();

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const cvScope = $("cvScope");
  const cvStability = $("cvStability");
  const cvPortrait = $("cvPortrait");
  const cvPhasor = $("cvPhasor");

  function syncScopeToolbar() {
    const isAbc = state.scopeMode === "abc";
    const chWrap = $("scopeChannelToggles");
    if (chWrap) chWrap.style.display = isAbc ? "none" : "inline-flex";
    const abcSeg = $("abcSourceSeg");
    if (abcSeg) {
      abcSeg.style.display = isAbc && state.viewMode === "twin" ? "inline-flex" : "none";
      abcSeg.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-val") === state.abcSource);
      });
    }
  }

  function applyI18n() {
    const dict = I18N[state.lang];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (dict[k]) el.textContent = dict[k];
    });
    $("btnLang").textContent = state.lang === "zh" ? "EN" : "中文";
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
    if (dict.page_title) document.title = dict.page_title;
    const zhBody = $("theoryBodyZh");
    const enBody = $("theoryBodyEn");
    if (zhBody && enBody) {
      zhBody.hidden = state.lang !== "zh";
      enBody.hidden = state.lang === "zh";
    }
    updatePlayPauseButton();
    updateStatusStrip();
    populatePresets(true);
  }

  function updatePlayPauseButton() {
    const dict = I18N[state.lang];
    $("btnPlayPause").textContent = state.running ? dict.pause : dict.play;
  }

  function populatePresets(keepSelected) {
    const sel = $("presetSelect");
    const cur = keepSelected ? state.currentPreset : "weak_pll_instability";
    sel.innerHTML = "";
    for (const key of Object.keys(P.PRESETS)) {
      const pr = P.PRESETS[key];
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = state.lang === "zh" ? pr.name_zh : pr.name_en;
      if (key === cur) opt.selected = true;
      sel.appendChild(opt);
    }
    if (!Object.hasOwn(P.PRESETS, cur)) {
      sel.add(new Option(state.lang === "zh" ? "导入工况" : "Imported case", cur, true, true));
      $("presetDesc").textContent = "";
      return;
    }
    const pr = P.PRESETS[cur];
    if (pr) $("presetDesc").textContent = state.lang === "zh" ? pr.desc_zh : pr.desc_en;
  }

  function setControlValue(slId, numId, val, decimals) {
    const sl = $(slId);
    const num = $(numId);
    if (sl) sl.value = String(val);
    if (num) num.value = Number(val).toFixed(decimals);
  }

  function syncSlidersFromSim() {
    const g = sim.grid;
    const l = sim.gfl;
    const m = sim.gfm;
    setControlValue("sl_scr", "num_scr", g.scr, 2);
    setControlValue("sl_xr", "num_xr", g.xr_ratio, 1);
    setControlValue("sl_pref", "num_pref", m.p_ref, 2);
    setControlValue("sl_qref", "num_qref", m.q_ref, 2);

    setControlValue("sl_j", "num_j", m.j_virt, 1);
    setControlValue("sl_d", "num_d", m.d_virt, 1);
    setControlValue("sl_xv", "num_xv", m.x_v, 2);
    setControlValue("sl_kq", "num_kq", m.k_q, 2);
    $("chk_vilvrt").checked = Boolean(m.vi_lvrt_enabled);
    $("chk_pfreeze").checked = Boolean(m.p_freeze_lvrt);

    setControlValue("sl_fpll", "num_fpll", l.f_pll, 1);
    setControlValue("sl_zpll", "num_zpll", l.zeta_pll, 2);
    setControlValue("sl_kff", "num_kff", l.k_ff, 2);
    $("chk_gfllvrt").checked = Boolean(l.lvrt_enabled);

    const v = m.variant || "vsg_va";
    const isDroop = v === "droop_dvc";
    $("gfmVariantSeg").querySelectorAll("button").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-val") === v);
    });
    $("sl_j").disabled = isDroop;
    $("num_j").disabled = isDroop;
    $("row_j").style.opacity = isDroop ? "0.48" : "1";
    const jHint = $("hint_j_na");
    if (jHint) jHint.style.display = isDroop ? "inline" : "none";
    $("kpiGFMTitle").textContent = isDroop ? "GFM / Droop-DVC" : "GFM / VSG";
  }

  function activeLargeSignalReasons() {
    const L = sim.latestGFL;
    const M = sim.latestGFM;
    const tags = [];
    if (state.viewMode !== "gfm" && L && !sim.gflDiverged) {
      if (L.lvrt_active) tags.push("GFL-LVRT");
      if (L.v_sat) tags.push("GFL-V_max");
    }
    if (state.viewMode !== "gfl" && M && !sim.gfmDiverged) {
      if (M.vi_active) tags.push(state.lang === "zh" ? "GFM-VI限流" : "GFM-VI Limit");
      if (M.i_sat && !M.vi_active) tags.push("GFM-I_max");
      if (M.v_sat) tags.push("GFM-V_max");
    }
    return tags;
  }

  function clearLargeSigHold() {
    state.largeSigHoldUntil = 0;
    state.lastLargeSigTags = [];
  }

  function isLargeSignalActive() {
    if (activeLargeSignalReasons().length > 0) return true;
    return state.lastLargeSigTags.length > 0 && performance.now() < state.largeSigHoldUntil;
  }

  function updateStatusStrip() {
    const strip = $("statusStrip");
    const txt = $("statusText");
    const tagsEl = $("largeSignalTags");
    const closeBtn = $("btnCloseNotice");
    if (!strip || !txt) return;

    const dict = I18N[state.lang];

    // Priority 1: Diverged / TRIP state (never fall back to "model valid" after loss of synchronism)
    const gflTripped = state.viewMode !== "gfm" && sim.gflDiverged;
    const gfmTripped = state.viewMode !== "gfl" && sim.gfmDiverged;
    if (gflTripped || gfmTripped) {
      const tripTags = [];
      if (gflTripped) tripTags.push("GFL-TRIP");
      if (gfmTripped) tripTags.push("GFM-TRIP");
      strip.className = "status-strip state-danger";
      txt.textContent = gflTripped && gfmTripped
        ? dict.status_trip_both
        : (gflTripped ? dict.status_trip_gfl : dict.status_trip_gfm);
      if (tagsEl) {
        tagsEl.textContent = tripTags.join(" · ");
        tagsEl.hidden = false;
      }
      if (closeBtn) closeBtn.hidden = true;
      return;
    }

    // Priority 2: Active or 500 ms latched large-signal / LVRT limiter state (prevents 20+ Hz flicker)
    const now = performance.now();
    const activeTags = activeLargeSignalReasons();
    if (activeTags.length > 0) {
      state.lastLargeSigTags = activeTags;
      state.largeSigHoldUntil = now + LARGE_SIG_HOLD_MS;
    }
    const latched = state.lastLargeSigTags.length > 0 && now < state.largeSigHoldUntil;
    if (activeTags.length > 0 || latched) {
      const displayTags = activeTags.length > 0 ? activeTags : state.lastLargeSigTags;
      strip.className = "status-strip state-warn";
      txt.textContent = dict.status_large_sig;
      if (tagsEl) {
        tagsEl.textContent = displayTags.join(" · ");
        tagsEl.hidden = false;
      }
      if (closeBtn) closeBtn.hidden = true;
      return;
    }
    state.lastLargeSigTags = [];

    // Priority 3: Dismissible info/export notice
    if (state.noticeKey && dict[state.noticeKey]) {
      strip.className = "status-strip state-info";
      txt.textContent = dict[state.noticeKey];
      if (tagsEl) tagsEl.hidden = true;
      if (closeBtn) closeBtn.hidden = false;
      return;
    }

    // Priority 4: Idle small-signal valid state
    strip.className = "status-strip";
    txt.textContent = dict.status_idle;
    if (tagsEl) tagsEl.hidden = true;
    if (closeBtn) closeBtn.hidden = true;
  }

  let noticeTimer = null;
  function showStatusNotice(key, durationMs) {
    state.noticeKey = key;
    updateStatusStrip();
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      noticeTimer = null;
      state.noticeKey = null;
      updateStatusStrip();
    }, durationMs || 8500);
  }

  function drawScopeNow() {
    C.drawOscilloscope(cvScope, sim, state.viewMode, state.scopeMode, state.lang, {
      abcSource: state.abcSource,
      showQ: state.showQ,
      showIg: state.showIg,
      hoverX: state.scopeHoverX,
    });
  }

  function drawStabilityNow() {
    C.drawStabilityAnalyzer(
      cvStability, state.anGFL, state.anGFM, state.viewMode, state.stabTab, state.lang,
      {
        heatmap: state.heatmap,
        heatmapStale: state.heatmapStale,
        sim,
        hoverPt: state.heatmapHover,
        stabHover: state.stabHover,
        largeSignalActive: isLargeSignalActive(),
      }
    );
  }

  let heatmapTimer = null;
  function recomputeHeatmapIfVisible() {
    if (heatmapTimer) {
      clearTimeout(heatmapTimer);
      heatmapTimer = null;
    }
    if (state.stabTab === "heatmap") {
      state.heatmap = P.computeStabilityHeatmap(state.heatmapKind, sim.grid, sim.gfl, sim.gfm);
      state.heatmapStale = false;
      drawStabilityNow();
    } else {
      state.heatmap = null;
      state.heatmapStale = false;
    }
  }

  function markHeatmapStale() {
    if (state.stabTab !== "heatmap") {
      state.heatmap = null;
      state.heatmapStale = false;
      return;
    }
    state.heatmapStale = true;
    drawStabilityNow();
    if (heatmapTimer) clearTimeout(heatmapTimer);
    heatmapTimer = setTimeout(() => {
      heatmapTimer = null;
      recomputeHeatmapIfVisible();
    }, 150);
  }

  let analysisTimer = null;
  function scheduleSmallSignalAnalysis(immediate, refreshMap) {
    const run = () => {
      state.anGFL = P.analyzeSmallSignal("gfl", sim.grid, sim.gfl);
      state.anGFM = P.analyzeSmallSignal("gfm", sim.grid, sim.gfm);
      updateStabilityKPIs();
      if (refreshMap && state.stabTab === "heatmap") {
        recomputeHeatmapIfVisible();
      } else {
        drawStabilityNow();
      }
    };
    if (analysisTimer) clearTimeout(analysisTimer);
    if (immediate) run();
    else analysisTimer = setTimeout(run, 45);
  }

  function loadPreset(key, autoInject) {
    const pr = P.PRESETS[key];
    if (!pr) return;
    state.currentPreset = key;
    state.preTripScr = null;
    clearLargeSigHold();
    sim.dt = 1e-4;
    const keepVariant = sim.gfm.variant || "vsg_va";
    Object.assign(sim.grid, P.defaultGrid(), pr.grid);
    Object.assign(sim.gfl, P.defaultGFL(), pr.gfl);
    Object.assign(sim.gfm, P.defaultGFM(), pr.gfm, { variant: keepVariant });
    syncSlidersFromSim();
    populatePresets(true);
    $("presetDesc").textContent = state.lang === "zh" ? pr.desc_zh : pr.desc_en;

    sim.reset();
    sim.stepDuration(0.12);
    if (autoInject && pr.event && pr.event.kind !== "none") {
      sim.injectEvent(Object.assign({}, pr.event, { t_start: sim.t + 0.08 }));
    }
    scheduleSmallSignalAnalysis(true, true);
    renderAll();
  }

  function updateStabilityKPIs() {
    const applyBadge = (el, status, diverged) => {
      const st = diverged ? "UNSTABLE" : (status || "STABLE");
      el.textContent = st;
      el.className = "badge " + (st === "STABLE" ? "badge-stable" : st === "MARGINAL" ? "badge-marginal" : "badge-unstable");
    };

    if (state.anGFM) {
      const a = state.anGFM;
      applyBadge($("badgeGFM"), a.status, sim.gfmDiverged);
      $("m_gfm_pm").textContent = (a.phase_margin_deg >= 0 ? "+" : "") + a.phase_margin_deg.toFixed(1) + "°";
      $("m_gfm_pm").style.color = a.status === "UNSTABLE" ? "#fb7185" : (a.status === "MARGINAL" ? "#fde047" : "#34d399");
      $("m_gfm_mode").textContent = `${a.least_damped_freq_hz.toFixed(1)}Hz ζ=${a.least_damped_zeta.toFixed(2)}`;
    }
    if (state.anGFL) {
      const a = state.anGFL;
      applyBadge($("badgeGFL"), a.status, sim.gflDiverged);
      $("m_gfl_pm").textContent = (a.phase_margin_deg >= 0 ? "+" : "") + a.phase_margin_deg.toFixed(1) + "°";
      $("m_gfl_pm").style.color = a.status === "UNSTABLE" ? "#fb7185" : (a.status === "MARGINAL" ? "#fde047" : "#34d399");
      $("m_gfl_mode").textContent = `${a.least_damped_freq_hz.toFixed(1)}Hz ζ=${a.least_damped_zeta.toFixed(2)}`;
    }
  }

  function updateLiveTelemetry() {
    $("simClock").textContent = "t = " + sim.t.toFixed(2) + " s";
    const M = sim.latestGFM;
    const L = sim.latestGFL;
    const wrap = (rad) => {
      let d = (rad * 180) / Math.PI;
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      return d;
    };

    if (M && !sim.gfmDiverged) {
      $("m_gfm_f").textContent = M.freq_hz.toFixed(2);
      $("m_gfm_d").textContent = wrap(M.delta_rel_rad).toFixed(1) + "°";
      $("m_gfm_pv").textContent = `${M.p_pcc.toFixed(2)} / ${M.v_p_mag.toFixed(2)}`;
    } else {
      $("m_gfm_f").textContent = "TRIP";
      $("m_gfm_d").textContent = "--";
      $("m_gfm_pv").textContent = "TRIP";
    }

    if (L && !sim.gflDiverged) {
      $("m_gfl_f").textContent = L.freq_hz.toFixed(2);
      $("m_gfl_d").textContent = wrap(L.delta_rel_rad).toFixed(1) + "°";
      $("m_gfl_pv").textContent = `${L.p_pcc.toFixed(2)} / ${L.v_p_mag.toFixed(2)}`;
    } else {
      $("m_gfl_f").textContent = "TRIP";
      $("m_gfl_d").textContent = "--";
      $("m_gfl_pv").textContent = "TRIP";
    }

    $("kpiCardGFM").style.opacity = state.viewMode === "gfl" ? "0.38" : "1";
    $("kpiCardGFL").style.opacity = state.viewMode === "gfm" ? "0.38" : "1";
    updateStatusStrip();
  }

  function renderAll() {
    updateLiveTelemetry();
    drawScopeNow();
    C.drawPhasePortrait(cvPortrait, sim, state.viewMode, state.portraitMode, state.lang);
    C.drawPhasorDiagram(cvPhasor, sim, state.viewMode, state.lang);
    drawStabilityNow();
  }

  function bindSegmented(containerId, onChange) {
    const el = $(containerId);
    el.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        el.querySelectorAll("button").forEach((b) => {
          b.classList.remove("active");
        });
        btn.classList.add("active");
        onChange(btn.getAttribute("data-val"));
      });
    });
  }

  function bindParamControl(slId, numId, decimals, onVal) {
    const sl = $(slId);
    const num = $(numId);
    const minVal = Number.parseFloat(sl.min);
    const maxVal = Number.parseFloat(sl.max);

    sl.addEventListener("input", () => {
      const v = Number.parseFloat(sl.value);
      if (!Number.isFinite(v)) return;
      if (num) num.value = v.toFixed(decimals);
      onVal(v);
      scheduleSmallSignalAnalysis(false, false);
    });

    if (num) {
      const commitNumeric = () => {
        const raw = Number.parseFloat(num.value);
        if (!Number.isFinite(raw)) {
          num.value = Number.parseFloat(sl.value).toFixed(decimals);
          return;
        }
        const clamped = Math.min(maxVal, Math.max(minVal, raw));
        sl.value = String(clamped);
        num.value = clamped.toFixed(decimals);
        onVal(clamped);
        scheduleSmallSignalAnalysis(true, false);
      };
      num.addEventListener("change", commitNumeric);
      num.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          commitNumeric();
          num.blur();
        }
      });
    }
  }

  // Wire segmented controls
  bindSegmented("viewModeSeg", (v) => {
    state.viewMode = v;
    syncScopeToolbar();
    renderAll();
  });
  bindSegmented("speedSeg", (v) => { state.speed = Number.parseFloat(v); });
  bindSegmented("scopeModeSeg", (v) => {
    state.scopeMode = v;
    syncScopeToolbar();
    drawScopeNow();
  });
  bindSegmented("abcSourceSeg", (v) => {
    state.abcSource = v;
    drawScopeNow();
  });
  bindSegmented("stabTabSeg", (v) => {
    state.stabTab = v;
    state.stabHover = null;
    state.heatmapHover = null;
    $("heatmapSubbar").classList.toggle("active", v === "heatmap");
    cvStability.style.cursor = v === "heatmap" ? "crosshair" : "default";
    if (v === "heatmap" && (!state.heatmap || state.heatmapStale)) {
      recomputeHeatmapIfVisible();
    }
    renderAll();
  });
  bindSegmented("heatmapKindSeg", (v) => {
    state.heatmapKind = v;
    recomputeHeatmapIfVisible();
  });
  bindSegmented("gfmVariantSeg", (v) => {
    sim.gfm.variant = v;
    clearLargeSigHold();
    syncSlidersFromSim();
    sim.reset();
    sim.stepDuration(0.10);
    scheduleSmallSignalAnalysis(true, true);
    renderAll();
  });
  bindSegmented("portraitSeg", (v) => { state.portraitMode = v; renderAll(); });

  // Scope dashed channel visibility toggles
  $("btnToggleQ").addEventListener("click", () => {
    state.showQ = !state.showQ;
    $("btnToggleQ").classList.toggle("active", state.showQ);
    drawScopeNow();
  });
  $("btnToggleIg").addEventListener("click", () => {
    state.showIg = !state.showIg;
    $("btnToggleIg").classList.toggle("active", state.showIg);
    drawScopeNow();
  });

  // Wire slider + numeric input pairs
  bindParamControl("sl_scr", "num_scr", 2, (v) => {
    sim.grid.scr = v;
    state.preTripScr = null;
    if (state.heatmapKind === "gfm_map" && sim.gfm.variant !== "droop_dvc") markHeatmapStale();
  });
  bindParamControl("sl_xr", "num_xr", 1, (v) => { sim.grid.xr_ratio = v; markHeatmapStale(); });
  bindParamControl("sl_pref", "num_pref", 2, (v) => { sim.gfl.p_ref = v; sim.gfm.p_ref = v; markHeatmapStale(); });
  bindParamControl("sl_qref", "num_qref", 2, (v) => { sim.gfl.q_ref = v; sim.gfm.q_ref = v; markHeatmapStale(); });

  bindParamControl("sl_j", "num_j", 1, (v) => { sim.gfm.j_virt = v; });
  bindParamControl("sl_d", "num_d", 1, (v) => { sim.gfm.d_virt = v; });
  bindParamControl("sl_xv", "num_xv", 2, (v) => { sim.gfm.x_v = v; markHeatmapStale(); });
  bindParamControl("sl_kq", "num_kq", 2, (v) => { sim.gfm.k_q = v; markHeatmapStale(); });

  bindParamControl("sl_fpll", "num_fpll", 1, (v) => { sim.gfl.f_pll = v; });
  bindParamControl("sl_zpll", "num_zpll", 2, (v) => { sim.gfl.zeta_pll = v; markHeatmapStale(); });
  bindParamControl("sl_kff", "num_kff", 2, (v) => { sim.gfl.k_ff = v; markHeatmapStale(); });

  // Oscilloscope hover crosshair readout
  cvScope.addEventListener("mousemove", (e) => {
    const rect = cvScope.getBoundingClientRect();
    state.scopeHoverX = e.clientX - rect.left;
    drawScopeNow();
  });
  cvScope.addEventListener("mouseleave", () => {
    if (state.scopeHoverX !== null) {
      state.scopeHoverX = null;
      drawScopeNow();
    }
  });

  // Stability analyzer hover & click-to-jump
  function heatmapCoordsFromEvent(e) {
    const meta = cvStability._heatmapRect;
    if (!meta || state.stabTab !== "heatmap") return null;
    const rect = cvStability.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px < meta.x0 || px > meta.x0 + meta.pw || py < meta.y0 || py > meta.y0 + meta.ph) return null;
    const fx = (px - meta.x0) / meta.pw;
    const fy = 1.0 - (py - meta.y0) / meta.ph;
    const hm = meta.hm;
    const xVal = hm.xMin + fx * (hm.xMax - hm.xMin);
    const yVal = hm.yMin + fy * (hm.yMax - hm.yMin);
    const ci = Math.min(hm.nx - 1, Math.max(0, Math.floor(fx * hm.nx)));
    const cj = Math.min(hm.ny - 1, Math.max(0, Math.floor(fy * hm.ny)));
    return { px, py, x: xVal, y: yVal, re: hm.vals[cj * hm.nx + ci], hm };
  }

  cvStability.addEventListener("mousemove", (e) => {
    const rect = cvStability.getBoundingClientRect();
    if (state.stabTab === "heatmap") {
      state.heatmapHover = heatmapCoordsFromEvent(e);
      state.stabHover = null;
    } else {
      state.heatmapHover = null;
      state.stabHover = { px: e.clientX - rect.left, py: e.clientY - rect.top };
    }
    drawStabilityNow();
  });
  cvStability.addEventListener("mouseleave", () => {
    if (state.heatmapHover || state.stabHover) {
      state.heatmapHover = null;
      state.stabHover = null;
      drawStabilityNow();
    }
  });
  cvStability.addEventListener("click", (e) => {
    const pt = heatmapCoordsFromEvent(e);
    if (!pt) return;
    state.preTripScr = null;
    clearLargeSigHold();
    if (pt.hm.mapKind === "gfl_scr_pll") {
      sim.grid.scr = Math.round(pt.x * 20) / 20;
      sim.gfl.f_pll = Math.round(pt.y * 2) / 2;
    } else if (pt.hm.variant === "droop_dvc") {
      sim.grid.scr = Math.round(pt.x * 20) / 20;
      sim.gfm.d_virt = Math.round(pt.y * 2) / 2;
    } else {
      sim.gfm.j_virt = Math.round(pt.x * 2) / 2;
      sim.gfm.d_virt = Math.round(pt.y * 2) / 2;
    }
    syncSlidersFromSim();
    sim.reset();
    sim.stepDuration(0.08);
    sim.injectEvent({ kind: "p_step", dp_step: 0.05, t_start: sim.t + 0.03 });
    scheduleSmallSignalAnalysis(true, false);
    renderAll();
  });

  $("chk_vilvrt").addEventListener("change", (e) => { sim.gfm.vi_lvrt_enabled = e.target.checked; });
  $("chk_pfreeze").addEventListener("change", (e) => { sim.gfm.p_freeze_lvrt = e.target.checked; });
  $("chk_gfllvrt").addEventListener("change", (e) => { sim.gfl.lvrt_enabled = e.target.checked; });

  $("presetSelect").addEventListener("change", (e) => loadPreset(e.target.value, true));

  $("btnPlayPause").addEventListener("click", () => {
    state.running = !state.running;
    updatePlayPauseButton();
  });

  $("btnReset").addEventListener("click", () => {
    if (state.preTripScr !== null) {
      sim.grid.scr = state.preTripScr;
      state.preTripScr = null;
      syncSlidersFromSim();
    }
    clearLargeSigHold();
    sim.reset();
    scheduleSmallSignalAnalysis(true, false);
    renderAll();
  });

  function ensureRunningForDisturbance() {
    if (!state.running) {
      state.running = true;
      updatePlayPauseButton();
    }
  }

  $("btnFaultSag").addEventListener("click", () => {
    ensureRunningForDisturbance();
    sim.injectEvent({ kind: "sag", duration: 0.25, v_sag: 0.20 });
  });
  $("btnFaultPhase").addEventListener("click", () => {
    ensureRunningForDisturbance();
    sim.injectEvent({ kind: "phase_jump", phase_deg: -35.0 });
  });
  $("btnFaultFreq").addEventListener("click", () => {
    ensureRunningForDisturbance();
    sim.injectEvent({ kind: "freq_drop", df_hz: -0.5, rocof_hz_s: -1.5 });
  });
  $("btnFaultPstep").addEventListener("click", () => {
    ensureRunningForDisturbance();
    sim.injectEvent({ kind: "p_step", dp_step: 0.20 });
  });
  $("btnFaultScrDrop").addEventListener("click", () => {
    ensureRunningForDisturbance();
    if (state.preTripScr === null) state.preTripScr = sim.grid.scr;
    sim.grid.scr = 1.40;
    syncSlidersFromSim();
    sim.eventMarkers.push({ t: sim.t, kind: "scr_drop" });
    scheduleSmallSignalAnalysis(true, false);
  });

  // Data / Export dropdown & CSV / Case JSON I/O
  function triggerCsvDownload(csvText, filename) {
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function closeCsvMenu() {
    const menu = $("csvExportMenu");
    if (menu) menu.classList.remove("open");
    const btn = $("btnExportCSV");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function csvTagSuffix() {
    return `SCR${sim.grid.scr.toFixed(2)}_t${sim.t.toFixed(1)}s`;
  }

  if ($("btnCloseNotice")) {
    $("btnCloseNotice").addEventListener("click", () => {
      state.noticeKey = null;
      if (noticeTimer) {
        clearTimeout(noticeTimer);
        noticeTimer = null;
      }
      updateStatusStrip();
    });
  }

  $("btnExportCSV").addEventListener("click", (e) => {
    e.stopPropagation();
    const menu = $("csvExportMenu");
    const nextOpen = !menu.classList.contains("open");
    menu.classList.toggle("open", nextOpen);
    $("btnExportCSV").setAttribute("aria-expanded", nextOpen ? "true" : "false");
  });

  $("btnExportGFMCSV").addEventListener("click", () => {
    if (!sim.hasExportTriggerEdge()) showStatusNotice("export_no_trigger_hint", 9000);
    triggerCsvDownload(
      sim.exportInverterCSV("gfm"),
      `weak_grid_gfm_${sim.gfm.variant}_${csvTagSuffix()}.csv`
    );
    closeCsvMenu();
  });

  $("btnExportGFLCSV").addEventListener("click", () => {
    if (!sim.hasExportTriggerEdge()) showStatusNotice("export_no_trigger_hint", 9000);
    triggerCsvDownload(
      sim.exportInverterCSV("gfl"),
      `weak_grid_gfl_${csvTagSuffix()}.csv`
    );
    closeCsvMenu();
  });

  $("btnExportPairCSV").addEventListener("click", () => {
    const hasEdge = sim.hasExportTriggerEdge();
    const suffix = csvTagSuffix();
    triggerCsvDownload(
      sim.exportInverterCSV("gfm"),
      `weak_grid_gfm_${sim.gfm.variant}_${suffix}.csv`
    );
    setTimeout(() => {
      triggerCsvDownload(
        sim.exportInverterCSV("gfl"),
        `weak_grid_gfl_${suffix}.csv`
      );
    }, 450);
    showStatusNotice(hasEdge ? "export_pair_done" : "export_no_trigger_hint", 9000);
    closeCsvMenu();
  });

  $("btnExportTwinCSV").addEventListener("click", () => {
    triggerCsvDownload(
      sim.exportCSV(),
      `weak_grid_lab_${csvTagSuffix()}.csv`
    );
    closeCsvMenu();
  });

  $("btnExportJSON").addEventListener("click", () => {
    const payload = sim.exportCaseJSON({ preset: state.currentPreset, viewMode: state.viewMode });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `weak_grid_case_SCR${sim.grid.scr.toFixed(2)}_${sim.gfm.variant}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    closeCsvMenu();
  });

  $("btnImportJSON").addEventListener("click", () => {
    closeCsvMenu();
    $("fileImportJSON").click();
  });
  $("fileImportJSON").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const meta = sim.importCaseJSON(parsed);
        state.preTripScr = null;
        clearLargeSigHold();
        state.currentPreset = meta.preset || "custom";
        populatePresets(true);
        state.viewMode = meta.viewMode || "twin";
        $("viewModeSeg").querySelectorAll("button").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-val") === state.viewMode);
        });
        syncScopeToolbar();
        syncSlidersFromSim();
        sim.stepDuration(0.10);
        scheduleSmallSignalAnalysis(true, true);
        renderAll();
      } catch (err) {
        alert((state.lang === "zh" ? "工况 JSON 解析失败: " : "Failed to parse Case JSON: ") + err.message);
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  document.addEventListener("click", (e) => {
    const wrap = $("csvExportDropdown");
    if (wrap && !wrap.contains(e.target)) closeCsvMenu();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeCsvMenu();
      $("theoryModal").classList.remove("open");
    }
  });

  // Model reference modal
  $("btnTheory").addEventListener("click", () => $("theoryModal").classList.add("open"));
  $("btnCloseModal").addEventListener("click", () => $("theoryModal").classList.remove("open"));
  $("theoryModal").addEventListener("click", (e) => {
    if (e.target === $("theoryModal")) $("theoryModal").classList.remove("open");
  });

  // Language toggle
  $("btnLang").addEventListener("click", () => {
    state.lang = state.lang === "zh" ? "en" : "zh";
    applyI18n();
    renderAll();
  });

  window.addEventListener("resize", () => renderAll());

  // 60 FPS animation loop
  let lastFrame = performance.now();
  let prevLargeSig = false;
  function tick(now) {
    const elapsedSec = Math.min(0.04, Math.max(0.0, (now - lastFrame) / 1000.0));
    lastFrame = now;
    if (state.running && elapsedSec > 0) {
      sim.stepDuration(elapsedSec * state.speed);
      updateLiveTelemetry();
      drawScopeNow();
      C.drawPhasePortrait(cvPortrait, sim, state.viewMode, state.portraitMode, state.lang);
      C.drawPhasorDiagram(cvPhasor, sim, state.viewMode, state.lang);
      const curLargeSig = isLargeSignalActive();
      if (curLargeSig !== prevLargeSig) {
        prevLargeSig = curLargeSig;
        drawStabilityNow();
      }
    }
    requestAnimationFrame(tick);
  }

  // Expose handle for automated testing & inspection
  window.__WeakGridLab = { sim, state, loadPreset, renderAll, syncSlidersFromSim, recomputeHeatmapIfVisible };

  // Boot with weak-grid PLL instability vs GFM scenario
  applyI18n();
  syncScopeToolbar();
  loadPreset("weak_pll_instability", true);
  requestAnimationFrame(tick);
})();
