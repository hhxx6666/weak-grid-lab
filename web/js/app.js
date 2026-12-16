/**
 * WeakGrid-GFM Lab — Interactive Application Controller
 * Drives 60 FPS real-time RK4 simulation, live small-signal impedance/eigenvalue
 * recomputation, presets, fault injection, bilingual i18n, and CSV export.
 */

(function () {
  "use strict";

  const P = window.LabPhysics;
  const C = window.LabCharts;

  // Internationalization dictionary
  const I18N = {
    zh: {
      title: "弱电网与构网型逆变器（GFM / VSG）交互式失稳实验室",
      mode_twin: "双机对比 GFL vs GFM",
      pause: "暂停",
      play: "运行",
      reset: "重置平衡",
      export_csv: "导出 GFL/GFM CSV",
      export_csv_pair: "导出 GFM + GFL 配对 CSV（TraceLab 对比）",
      export_csv_gfm: "导出 GFM 时域仿真 CSV",
      export_csv_gfl: "导出 GFL 时域仿真 CSV",
      export_csv_twin: "导出合并双机 CSV（全通道）",
      open_tracelab: "在 TraceLab CSV 中定量对比 ↗",
      export_no_trigger_hint: "提示：当前窗口无扰动事件，在 TraceLab 中请选「首个采样点 / First sample」对齐，或先触发一次扰动再导出。",
      export_json: "导出工况",
      import_json: "导入工况",
      theory_btn: "方程与适用域",
      sec_presets: "典型失稳与故障场景",
      sec_disturb: "一键扰动与故障注入",
      ev_sag: "⚡ 深度短路 LVRT",
      ev_phase: "📐 相位跳变 -35°",
      ev_freq: "📉 频率跌落 -0.5Hz",
      ev_pstep: "📈 功率阶跃 +0.2",
      ev_scr: "🔌 N-1 线路跳闸 (SCR 骤降至 1.4)",
      sec_grid: "交流弱电网参数",
      lbl_scr: "短路比 SCR",
      lbl_xr: "电网阻抗比 X/R",
      lbl_pref: "有功功率指令 P_ref (pu)",
      lbl_qref: "无功功率指令 Q_ref (pu)",
      sec_gfm: "构网型 GFM 控制架构",
      var_vsg: "VSG 虚拟导纳",
      var_droop: "P-f 下垂直控",
      lbl_j: "虚拟惯量 J = 2H (s)",
      hint_j_na: "(下垂模式不适用)",
      hm_gfm: "GFM 相图",
      page_title: "WeakGrid-GFM Lab — 弱电网与构网型逆变器失稳实验室",
      lbl_d: "虚拟阻尼系数 D (pu)",
      lbl_xv: "虚拟同步电抗 X_v (pu)",
      lbl_kq: "Q-V 下垂系数 k_q",
      lbl_vilvrt: "自适应虚拟阻抗 LVRT 限流",
      lbl_pfreeze: "故障期有功降载防功角失步",
      sec_gfl: "跟网型 GFL (SRF-PLL) 控制",
      lbl_fpll: "锁相环带宽 f_PLL (Hz)",
      lbl_zpll: "PLL 阻尼比 ζ_PLL",
      lbl_kff: "电压前馈系数 k_ff",
      lbl_gfllvrt: "LVRT 无功电流优先支撑",
      kpi_mode: "主导模态",
      inst_scope: "实时数字示波器 (10 kHz RK4)",
      tab_dq: "dq 频率/功率/电压",
      tab_abc: "三相瞬时 abc EMT",
      inst_stab: "小信号阻抗稳定性分析仪",
      tab_nyq: "奈奎斯特",
      tab_bode: "波特图",
      tab_poles: "极点/参与",
      tab_heatmap: "稳定域相图",
      inst_phase: "功角动态轨迹与静态极限",
      tab_portrait: "相轨迹 δ-Δf",
      tab_pdelta: "功角曲线 P-δ",
      inst_phasor: "同步旋转相量图 (D-Q 帧)",
      modal_title: "电气内核数学模型、文献基准与适用域",
    },
    en: {
      title: "Weak Grid & Grid-Forming (GFM / VSG) Instability Lab",
      mode_twin: "Twin: GFL vs GFM",
      pause: "Pause",
      play: "Run",
      reset: "Reset Eq",
      export_csv: "GFL/GFM CSV",
      export_csv_pair: "Export GFM + GFL Pair CSV (TraceLab)",
      export_csv_gfm: "Export GFM Time-Domain CSV",
      export_csv_gfl: "Export GFL Time-Domain CSV",
      export_csv_twin: "Export Combined Twin CSV",
      open_tracelab: "Compare in TraceLab CSV ↗",
      export_no_trigger_hint: "Note: No disturbance edge in the current window — select \"First sample\" alignment in TraceLab CSV, or inject a disturbance before exporting.",
      export_json: "Export Case",
      import_json: "Import Case",
      theory_btn: "Model & Scope",
      sec_presets: "Curated Instability Scenarios",
      sec_disturb: "One-Click Disturbance Injectors",
      ev_sag: "⚡ Deep Sag LVRT",
      ev_phase: "📐 Phase Jump -35°",
      ev_freq: "📉 Freq Drop -0.5Hz",
      ev_pstep: "📈 Power Step +0.2",
      ev_scr: "🔌 N-1 Line Trip (SCR → 1.4)",
      sec_grid: "Weak AC Grid Parameters",
      lbl_scr: "Short-Circuit Ratio (SCR)",
      lbl_xr: "Grid X/R Ratio",
      lbl_pref: "Active Power P_ref (pu)",
      lbl_qref: "Reactive Power Q_ref (pu)",
      sec_gfm: "Grid-Forming Architecture",
      var_vsg: "VSG Virtual Adm",
      var_droop: "P-f Droop DVC",
      lbl_j: "Virtual Inertia J = 2H (s)",
      hint_j_na: "(N/A in Droop)",
      hm_gfm: "GFM Map",
      page_title: "WeakGrid-GFM Lab — Weak Grid & GFM/VSG Instability Lab",
      lbl_d: "Virtual Damping D (pu)",
      lbl_xv: "Virtual Reactance X_v (pu)",
      lbl_kq: "Q-V Droop Gain k_q",
      lbl_vilvrt: "Adaptive Virtual-Z LVRT Limiter",
      lbl_pfreeze: "Fault Active-Power Freeze",
      sec_gfl: "Grid-Following (GFL / SRF-PLL)",
      lbl_fpll: "PLL Bandwidth f_PLL (Hz)",
      lbl_zpll: "PLL Damping ζ_PLL",
      lbl_kff: "Voltage Feedforward k_ff",
      lbl_gfllvrt: "LVRT Reactive Priority",
      kpi_mode: "Dominant Mode",
      inst_scope: "Real-Time Oscilloscope (10 kHz RK4)",
      tab_dq: "dq Freq / Power / V",
      tab_abc: "3-Phase abc EMT",
      inst_stab: "Small-Signal Impedance Stability",
      tab_nyq: "Nyquist",
      tab_bode: "Bode",
      tab_poles: "Poles & PF",
      tab_heatmap: "Phase Map",
      inst_phase: "Power-Angle Trajectory & Limit",
      tab_portrait: "Phase δ-Δf",
      tab_pdelta: "Curve P-δ",
      inst_phasor: "Synchronous Phasor Diagram (D-Q)",
      modal_title: "Electrical Kernel, External Benchmarks & Scope of Validity",
    },
  };

  // App state
  const state = {
    lang: "zh",
    running: true,
    speed: 0.5,
    viewMode: "twin",      // twin | gfl | gfm
    scopeMode: "dq",       // dq | abc
    stabTab: "nyquist",    // nyquist | bode | poles | heatmap
    heatmapKind: "gfl_scr_pll", // gfl_scr_pll | gfm_map
    heatmap: null,
    heatmapStale: false,
    heatmapHover: null,
    portraitMode: "phase", // phase | pdelta
    currentPreset: "weak_pll_instability",
    preTripScr: null,
    anGFL: null,
    anGFM: null,
  };

  const sim = new P.TwinLabSimulator();

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const cvScope = $("cvScope");
  const cvStability = $("cvStability");
  const cvPortrait = $("cvPortrait");
  const cvPhasor = $("cvPhasor");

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
    const noticeBanner = $("exportNoticeBanner");
    if (noticeBanner && noticeBanner.classList.contains("active")) {
      $("exportNoticeText").textContent = dict.export_no_trigger_hint;
    }
    updatePlayPauseButton();
    populatePresets(true);
  }

  function updatePlayPauseButton() {
    const dict = I18N[state.lang];
    $("btnPlayPause").innerHTML = state.running
      ? `⏸ <span>${dict.pause}</span>`
      : `▶ <span>${dict.play}</span>`;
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
    const pr = P.PRESETS[cur];
    if (pr) $("presetDesc").textContent = state.lang === "zh" ? pr.desc_zh : pr.desc_en;
  }

  function syncSlidersFromSim() {
    const g = sim.grid, l = sim.gfl, m = sim.gfm;
    $("sl_scr").value = g.scr;        $("val_scr").textContent = g.scr.toFixed(2);
    $("sl_xr").value = g.xr_ratio;    $("val_xr").textContent = g.xr_ratio.toFixed(1);
    $("sl_pref").value = m.p_ref;     $("val_pref").textContent = m.p_ref.toFixed(2);
    $("sl_qref").value = m.q_ref;     $("val_qref").textContent = m.q_ref.toFixed(2);

    $("sl_j").value = m.j_virt;       $("val_j").textContent = m.j_virt.toFixed(1) + " s";
    $("sl_d").value = m.d_virt;       $("val_d").textContent = m.d_virt.toFixed(1);
    $("sl_xv").value = m.x_v;         $("val_xv").textContent = m.x_v.toFixed(2);
    $("sl_kq").value = m.k_q;         $("val_kq").textContent = m.k_q.toFixed(2);
    $("chk_vilvrt").checked = !!m.vi_lvrt_enabled;
    $("chk_pfreeze").checked = !!m.p_freeze_lvrt;

    $("sl_fpll").value = l.f_pll;     $("val_fpll").textContent = l.f_pll.toFixed(1) + " Hz";
    $("sl_zpll").value = l.zeta_pll;  $("val_zpll").textContent = l.zeta_pll.toFixed(2);
    $("sl_kff").value = l.k_ff;       $("val_kff").textContent = l.k_ff.toFixed(2);
    $("chk_gfllvrt").checked = !!l.lvrt_enabled;

    // Sync GFM variant segmented button & inertia slider state
    const v = m.variant || "vsg_va";
    const isDroop = v === "droop_dvc";
    $("gfmVariantSeg").querySelectorAll("button").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-val") === v);
    });
    $("sl_j").disabled = isDroop;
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

  function updateLargeSignalBanner() {
    const banner = $("largeSignalBanner");
    if (!banner) return;
    const tags = activeLargeSignalReasons();
    if (tags.length > 0) {
      banner.classList.add("active");
      $("largeSignalText").textContent = state.lang === "zh"
        ? "⚠ 当前处于 LVRT / 饱和限幅大信号暂态：小信号阻抗判据（GNC / Bode）与 s 平面特征值在此期间不成立，请以时域示波器与相轨迹为准。"
        : "⚠ Large-Signal LVRT / Limiter Active: Small-signal criteria (GNC / Bode / s-plane) do NOT apply during saturation — rely on time-domain scope & phase portrait.";
      $("largeSignalTags").textContent = tags.join(" · ");
    } else {
      banner.classList.remove("active");
    }
  }

  function isLargeSignalActive() {
    return activeLargeSignalReasons().length > 0;
  }

  function drawStabilityNow() {
    C.drawStabilityAnalyzer(
      cvStability, state.anGFL, state.anGFM, state.viewMode, state.stabTab, state.lang,
      {
        heatmap: state.heatmap,
        heatmapStale: state.heatmapStale,
        sim,
        hoverPt: state.heatmapHover,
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
    const keepVariant = sim.gfm.variant || "vsg_va";
    Object.assign(sim.grid, P.defaultGrid(), pr.grid);
    Object.assign(sim.gfl, P.defaultGFL(), pr.gfl);
    Object.assign(sim.gfm, P.defaultGFM(), pr.gfm, { variant: keepVariant });
    syncSlidersFromSim();
    $("presetDesc").textContent = state.lang === "zh" ? pr.desc_zh : pr.desc_en;

    sim.reset();
    // Run 120 ms of calm pre-event trace, then schedule preset disturbance cleanly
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
    updateLargeSignalBanner();
  }

  function renderAll() {
    updateLiveTelemetry();
    C.drawOscilloscope(cvScope, sim, state.viewMode, state.scopeMode, state.lang);
    C.drawPhasePortrait(cvPortrait, sim, state.viewMode, state.portraitMode, state.lang);
    C.drawPhasorDiagram(cvPhasor, sim, state.viewMode, state.lang);
    drawStabilityNow();
  }

  // Bind segmented button groups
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

  function bindSlider(id, valId, fmt, onVal) {
    const sl = $(id);
    const vl = $(valId);
    sl.addEventListener("input", () => {
      const v = parseFloat(sl.value);
      vl.textContent = fmt(v);
      onVal(v);
      scheduleSmallSignalAnalysis(false);
    });
  }

  // Wire all controls
  bindSegmented("viewModeSeg", (v) => { state.viewMode = v; renderAll(); });
  bindSegmented("speedSeg", (v) => { state.speed = parseFloat(v); });
  bindSegmented("scopeModeSeg", (v) => { state.scopeMode = v; renderAll(); });
  bindSegmented("stabTabSeg", (v) => {
    state.stabTab = v;
    $("heatmapKindSeg").style.display = v === "heatmap" ? "inline-flex" : "none";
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
    syncSlidersFromSim();
    sim.reset();
    sim.stepDuration(0.10);
    scheduleSmallSignalAnalysis(true, true);
    renderAll();
  });
  bindSegmented("portraitSeg", (v) => { state.portraitMode = v; renderAll(); });

  bindSlider("sl_scr", "val_scr", (v) => v.toFixed(2), (v) => {
    sim.grid.scr = v;
    state.preTripScr = null;
    if (state.heatmapKind === "gfm_map" && sim.gfm.variant !== "droop_dvc") markHeatmapStale();
  });
  bindSlider("sl_xr", "val_xr", (v) => v.toFixed(1), (v) => { sim.grid.xr_ratio = v; markHeatmapStale(); });
  bindSlider("sl_pref", "val_pref", (v) => v.toFixed(2), (v) => { sim.gfl.p_ref = v; sim.gfm.p_ref = v; markHeatmapStale(); });
  bindSlider("sl_qref", "val_qref", (v) => v.toFixed(2), (v) => { sim.gfl.q_ref = v; sim.gfm.q_ref = v; markHeatmapStale(); });

  bindSlider("sl_j", "val_j", (v) => v.toFixed(1) + " s", (v) => { sim.gfm.j_virt = v; });
  bindSlider("sl_d", "val_d", (v) => v.toFixed(1), (v) => { sim.gfm.d_virt = v; });
  bindSlider("sl_xv", "val_xv", (v) => v.toFixed(2), (v) => { sim.gfm.x_v = v; markHeatmapStale(); });
  bindSlider("sl_kq", "val_kq", (v) => v.toFixed(2), (v) => { sim.gfm.k_q = v; markHeatmapStale(); });

  bindSlider("sl_fpll", "val_fpll", (v) => v.toFixed(1) + " Hz", (v) => { sim.gfl.f_pll = v; });
  bindSlider("sl_zpll", "val_zpll", (v) => v.toFixed(2), (v) => { sim.gfl.zeta_pll = v; markHeatmapStale(); });
  bindSlider("sl_kff", "val_kff", (v) => v.toFixed(2), (v) => { sim.gfl.k_ff = v; markHeatmapStale(); });

  // Interactive Hover + Click-to-Jump on Stability Heatmap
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
    if (state.stabTab !== "heatmap") return;
    state.heatmapHover = heatmapCoordsFromEvent(e);
    drawStabilityNow();
  });
  cvStability.addEventListener("mouseleave", () => {
    if (state.heatmapHover) {
      state.heatmapHover = null;
      drawStabilityNow();
    }
  });
  cvStability.addEventListener("click", (e) => {
    const pt = heatmapCoordsFromEvent(e);
    if (!pt) return;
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
    // Inject a gentle 0.05 pu power nudge so unstable modes visibly excite right away!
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

  // One-click disturbance buttons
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

  // CSV Export (GFL / GFM paired for TraceLab CSV, individual, or combined twin)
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

  let noticeTimer = null;
  function showNoTriggerNoticeIfNeeded() {
    const banner = $("exportNoticeBanner");
    if (!banner) return;
    if (sim.hasExportTriggerEdge()) {
      banner.classList.remove("active");
      return;
    }
    $("exportNoticeText").textContent = I18N[state.lang].export_no_trigger_hint;
    banner.classList.add("active");
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => banner.classList.remove("active"), 9000);
  }

  if ($("btnCloseNotice")) {
    $("btnCloseNotice").addEventListener("click", () => {
      $("exportNoticeBanner").classList.remove("active");
      if (noticeTimer) clearTimeout(noticeTimer);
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
    showNoTriggerNoticeIfNeeded();
    triggerCsvDownload(
      sim.exportInverterCSV("gfm"),
      `weak_grid_gfm_${sim.gfm.variant}_${csvTagSuffix()}.csv`
    );
    closeCsvMenu();
  });

  $("btnExportGFLCSV").addEventListener("click", () => {
    showNoTriggerNoticeIfNeeded();
    triggerCsvDownload(
      sim.exportInverterCSV("gfl"),
      `weak_grid_gfl_${csvTagSuffix()}.csv`
    );
    closeCsvMenu();
  });

  $("btnExportPairCSV").addEventListener("click", () => {
    showNoTriggerNoticeIfNeeded();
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
    }, 250);
    closeCsvMenu();
  });

  $("btnExportTwinCSV").addEventListener("click", () => {
    triggerCsvDownload(
      sim.exportCSV(),
      `weak_grid_lab_${csvTagSuffix()}.csv`
    );
    closeCsvMenu();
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

  // Reproducible Case JSON Export / Import (weak-grid-lab/case/v1)
  $("btnExportJSON").addEventListener("click", () => {
    const payload = sim.exportCaseJSON({ preset: state.currentPreset, viewMode: state.viewMode });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `weak_grid_case_SCR${sim.grid.scr.toFixed(2)}_${sim.gfm.variant}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  $("btnImportJSON").addEventListener("click", () => $("fileImportJSON").click());
  $("fileImportJSON").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const meta = sim.importCaseJSON(parsed);
        state.viewMode = meta.viewMode || "twin";
        $("viewModeSeg").querySelectorAll("button").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-val") === state.viewMode);
        });
        syncSlidersFromSim();
        sim.stepDuration(0.10);
        if (meta.event && meta.event.kind && meta.event.kind !== "none") {
          sim.injectEvent(Object.assign({}, meta.event, { t_start: sim.t + 0.08 }));
        }
        scheduleSmallSignalAnalysis(true, true);
        renderAll();
      } catch (err) {
        alert((state.lang === "zh" ? "工况 JSON 解析失败: " : "Failed to parse Case JSON: ") + err.message);
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // Theory modal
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
      C.drawOscilloscope(cvScope, sim, state.viewMode, state.scopeMode, state.lang);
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
  window.__WeakGridLab = { sim, state, loadPreset, renderAll };

  // Boot with the iconic Weak Grid PLL Instability vs GFM stability preset!
  applyI18n();
  loadPreset("weak_pll_instability", true);
  requestAnimationFrame(tick);
})();
