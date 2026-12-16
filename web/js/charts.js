/**
 * High-DPI HTML5 Canvas 2D Precision Scientific Instruments for Weak Grid & GFM/VSG Lab:
 * 1. Multi-Channel Digital Oscilloscope (dq RMS/Power/Freq + 3-phase instantaneous abc EMT)
 * 2. Power-Angle Phase Portrait (delta vs df) & P-delta Static/Transient Curve
 * 3. Synchronous-Frame Real-Time Phasor Diagram
 * 4. Impedance Stability Analyzer (Generalized Nyquist / Impedance Bode / s-Plane Eigenvalues)
 */

(function (global) {
  "use strict";

  const COLORS = {
    bg: "#0e1116",
    bgPanel: "#131820",
    headerBar: "#181e28",
    grid: "rgba(148, 163, 184, 0.11)",
    gridMajor: "rgba(148, 163, 184, 0.22)",
    axis: "rgba(148, 163, 184, 0.45)",
    text: "#d7dfe9",
    textDim: "#7c8aa0",
    gfm: "#38bdf8",
    gfmSoft: "rgba(56, 189, 248, 0.72)",
    gfl: "#f59e0b",
    gflSoft: "rgba(245, 158, 11, 0.74)",
    gridRef: "#34d399",
    danger: "#f43f5e",
    dangerFill: "rgba(244, 63, 94, 0.11)",
    warn: "#eab308",
    phaseA: "#f87171",
    phaseB: "#34d399",
    phaseC: "#60a5fa",
  };

  function prepCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function niceRange(arrs, minSpan, padFrac, clampMin, clampMax) {
    let lo = Infinity, hi = -Infinity;
    for (const a of arrs) {
      if (!a) continue;
      for (let i = 0; i < a.length; i++) {
        const v = a[i];
        if (Number.isFinite(v)) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
    }
    if (!Number.isFinite(lo)) return [-1, 1];
    let span = hi - lo;
    if (span < minSpan) {
      const mid = 0.5 * (lo + hi);
      lo = mid - 0.5 * minSpan;
      hi = mid + 0.5 * minSpan;
      span = minSpan;
    }
    lo -= span * padFrac;
    hi += span * padFrac;
    if (clampMin != null) lo = Math.max(clampMin, lo);
    if (clampMax != null) hi = Math.min(clampMax, hi);
    return [lo, hi];
  }

  function drawLineSeries(ctx, xs, ys, x0, y0, pw, ph, xMin, xMax, yMin, yMax, color, width, dash) {
    if (!xs || xs.length < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, pw, ph);
    ctx.clip();

    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1.8;
    if (dash) ctx.setLineDash(dash);

    ctx.beginPath();
    let started = false;
    const xSpan = Math.max(xMax - xMin, 1e-9);
    const ySpan = Math.max(yMax - yMin, 1e-9);
    for (let i = 0; i < xs.length; i++) {
      const xv = xs[i];
      const yv = ys[i];
      if (!Number.isFinite(yv) || xv < xMin - 0.05) {
        started = false;
        continue;
      }
      const px = x0 + ((xv - xMin) / xSpan) * pw;
      const py = y0 + (1.0 - (yv - yMin) / ySpan) * ph;
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function findNearestIndex(arr, target) {
    let lo = 0;
    let hi = arr.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] < target) lo = mid;
      else hi = mid;
    }
    return Math.abs(arr[lo] - target) <= Math.abs(arr[hi] - target) ? lo : hi;
  }

  function drawTooltipBox(ctx, lines, anchorX, anchorY, minX, maxX, minY, maxY, borderColor) {
    ctx.save();
    ctx.font = "600 10px 'JetBrains Mono', Consolas, monospace";
    let maxW = 0;
    for (const ln of lines) {
      const tw = ctx.measureText(ln.text).width;
      if (tw > maxW) maxW = tw;
    }
    const padX = 7;
    const padY = 5;
    const lineH = 14;
    const bw = maxW + padX * 2;
    const bh = lines.length * lineH + padY * 2 - 2;
    let bx = anchorX + 10;
    if (bx + bw > maxX - 4) bx = anchorX - bw - 10;
    bx = Math.max(minX + 4, Math.min(maxX - bw - 4, bx));
    let by = anchorY - bh * 0.5;
    by = Math.max(minY + 4, Math.min(maxY - bh - 4, by));

    ctx.fillStyle = "rgba(14, 17, 22, 0.94)";
    ctx.strokeStyle = borderColor || "#38bdf8";
    ctx.lineWidth = 1;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx, by, bw, bh);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    lines.forEach((ln, idx) => {
      ctx.fillStyle = ln.color || "#e4e9f1";
      ctx.fillText(ln.text, bx + padX, by + padY + idx * lineH);
    });
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 1. Real-Time Multi-Channel Oscilloscope
  // -------------------------------------------------------------------------
  function drawOscilloscope(canvas, sim, viewMode, scopeMode, lang, opts) {
    const { ctx, w, h } = prepCanvas(canvas);
    const hist = sim.history;
    const n = hist.t.length;
    if (n < 2) return;

    const cfg = opts || {};
    const showGFL = viewMode !== "gfm";
    const showGFM = viewMode !== "gfl";
    const showQ = cfg.showQ !== false;
    const showIg = cfg.showIg !== false;
    const isDroop = sim.gfm && sim.gfm.variant === "droop_dvc";
    const gfmTag = isDroop ? "GFM (Droop)" : "GFM (VSG)";
    const gfmTitleTag = isDroop ? "GFM/Droop" : "GFM/VSG";

    const padL = 52;
    const padR = 14;
    const padT = 8;
    const padB = 20;
    const pw = w - padL - padR;

    const drawScopeCrosshair = (tracksInfo, tMin, tMax) => {
      if (cfg.hoverX === null || cfg.hoverX === undefined) return;
      if (cfg.hoverX < padL || cfg.hoverX > padL + pw) return;
      const tSpan = Math.max(tMax - tMin, 1e-6);
      const tCursor = tMin + ((cfg.hoverX - padL) / pw) * tSpan;
      const idx = findNearestIndex(hist.t, tCursor);
      const tActual = hist.t[idx];
      if (tActual < tMin - 1e-4 || tActual > tMax + 1e-4) return;
      const cx = padL + ((tActual - tMin) / tSpan) * pw;

      ctx.save();
      ctx.strokeStyle = "rgba(226, 232, 240, 0.42)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, h - padB);
      ctx.stroke();
      ctx.setLineDash([]);

      const tipLines = [{ text: `t = ${tActual.toFixed(3)} s`, color: "#e4e9f1" }];
      for (const ti of tracksInfo) {
        const [yMin, yMax] = ti.tr.range;
        const ySpan = Math.max(yMax - yMin, 1e-9);
        for (const s of ti.tr.series) {
          const val = s.y[idx];
          if (!Number.isFinite(val)) continue;
          const py = ti.plotY + (1.0 - (val - yMin) / ySpan) * ti.plotH;
          if (py >= ti.plotY && py <= ti.plotY + ti.plotH) {
            ctx.fillStyle = s.c;
            ctx.beginPath();
            ctx.arc(cx, py, 2.8, 0, Math.PI * 2);
            ctx.fill();
          }
          if (s.label !== "f_grid") {
            tipLines.push({ text: `${s.label}: ${val.toFixed(2)}`, color: s.c });
          }
        }
      }
      ctx.restore();
      drawTooltipBox(ctx, tipLines, cx, padT + (h - padT - padB) * 0.35, padL, padL + pw, padT, h - padB, "#475569");
    };

    if (scopeMode === "abc") {
      const useGfl = viewMode === "gfl" || (viewMode === "twin" && cfg.abcSource === "gfl");
      const tMax = hist.t[n - 1];
      const tMin = Math.max(hist.t[0], tMax - 0.16);
      const tracks = [
        {
          title: lang === "zh"
            ? (useGfl ? "GFL 三相并网点电压 v_abc (pu)" : `${gfmTitleTag} 三相并网点电压 v_abc (pu)`)
            : (useGfl ? "GFL 3-Phase PCC Voltage v_abc (pu)" : `${gfmTitleTag} 3-Phase PCC Voltage v_abc (pu)`),
          series: useGfl
            ? [
                { y: hist.va_gfl, c: COLORS.phaseA, label: "Va" },
                { y: hist.vb_gfl, c: COLORS.phaseB, label: "Vb" },
                { y: hist.vc_gfl, c: COLORS.phaseC, label: "Vc" },
              ]
            : [
                { y: hist.va_gfm, c: COLORS.phaseA, label: "Va" },
                { y: hist.vb_gfm, c: COLORS.phaseB, label: "Vb" },
                { y: hist.vc_gfm, c: COLORS.phaseC, label: "Vc" },
              ],
          range: [-1.45, 1.45],
        },
        {
          title: lang === "zh"
            ? (useGfl ? "GFL 三相入网电流 i_abc (pu)" : `${gfmTitleTag} 三相入网电流 i_abc (pu)`)
            : (useGfl ? "GFL 3-Phase Grid Current i_abc (pu)" : `${gfmTitleTag} 3-Phase Grid Current i_abc (pu)`),
          series: useGfl
            ? [
                { y: hist.ia_gfl, c: COLORS.phaseA, label: "Ia" },
                { y: hist.ib_gfl, c: COLORS.phaseB, label: "Ib" },
                { y: hist.ic_gfl, c: COLORS.phaseC, label: "Ic" },
              ]
            : [
                { y: hist.ia_gfm, c: COLORS.phaseA, label: "Ia" },
                { y: hist.ib_gfm, c: COLORS.phaseB, label: "Ib" },
                { y: hist.ic_gfm, c: COLORS.phaseC, label: "Ic" },
              ],
          range: [-1.6, 1.6],
        },
      ];
      const gap = 10;
      const th = (h - padT - padB - gap) / 2;
      const infos = [];
      tracks.forEach((tr, idx) => {
        const y0 = padT + idx * (th + gap);
        const geo = _drawScopeTrack(ctx, hist.t, tr, padL, y0, pw, th, tMin, tMax, sim.eventMarkers, idx === 1);
        infos.push({ tr, plotY: geo.plotY, plotH: geo.plotH });
      });
      drawScopeCrosshair(infos, tMin, tMax);
      return;
    }

    // Standard dq 3-channel oscilloscope (last 3.5 s)
    const tMax = hist.t[n - 1];
    const tMin = Math.max(0.0, tMax - 3.5);
    const fNom = sim.grid.f_nom;

    const fArrs = [hist.f_grid];
    if (showGFL) fArrs.push(hist.f_gfl);
    if (showGFM) fArrs.push(hist.f_gfm);
    const fRange = niceRange(fArrs, 0.8, 0.14, fNom - 26.0, fNom + 27.0);

    const pArrs = [];
    if (showGFL) {
      pArrs.push(hist.p_gfl);
      if (showQ) pArrs.push(hist.q_gfl);
    }
    if (showGFM) {
      pArrs.push(hist.p_gfm);
      if (showQ) pArrs.push(hist.q_gfm);
    }
    const pRange = niceRange(pArrs, 0.8, 0.14, -1.8, 2.2);

    const vArrs = [];
    if (showGFL) {
      vArrs.push(hist.vp_gfl);
      if (showIg) vArrs.push(hist.ig_gfl);
    }
    if (showGFM) {
      vArrs.push(hist.vp_gfm);
      if (showIg) vArrs.push(hist.ig_gfm);
    }
    const vRange = niceRange(vArrs, 0.7, 0.14, 0.0, 2.5);

    const tracks = [
      {
        title: lang === "zh" ? "CH1  频率 f (Hz)" : "CH1  Frequency f (Hz)",
        range: fRange,
        series: [
          { y: hist.f_grid, c: COLORS.gridRef, label: "f_grid", w: 1.2, dash: [4, 4] },
          ...(showGFL ? [{ y: hist.f_gfl, c: COLORS.gfl, label: "GFL (PLL)", w: 1.8 }] : []),
          ...(showGFM ? [{ y: hist.f_gfm, c: COLORS.gfm, label: gfmTag, w: 2.0 }] : []),
        ],
      },
      {
        title: showQ
          ? (lang === "zh" ? "CH2  有功 P (实) / 无功 Q (虚) (pu)" : "CH2  Active P (solid) / Q (dashed) (pu)")
          : (lang === "zh" ? "CH2  有功功率 P (pu)" : "CH2  Active Power P (pu)"),
        range: pRange,
        series: [
          ...(showQ && showGFL ? [{ y: hist.q_gfl, c: COLORS.gflSoft, label: "Q_gfl", w: 1.3, dash: [4, 3] }] : []),
          ...(showQ && showGFM ? [{ y: hist.q_gfm, c: COLORS.gfmSoft, label: "Q_gfm", w: 1.3, dash: [4, 3] }] : []),
          ...(showGFL ? [{ y: hist.p_gfl, c: COLORS.gfl, label: "P_gfl", w: 1.8 }] : []),
          ...(showGFM ? [{ y: hist.p_gfm, c: COLORS.gfm, label: "P_gfm", w: 2.0 }] : []),
        ],
      },
      {
        title: showIg
          ? (lang === "zh" ? "CH3  电压 V_pcc (实) / 电流 I_g (虚) (pu)" : "CH3  Voltage V_pcc (solid) / I_g (dashed) (pu)")
          : (lang === "zh" ? "CH3  并网点电压 V_pcc (pu)" : "CH3  PCC Voltage V_pcc (pu)"),
        range: vRange,
        refLine: showIg ? { y: sim.gfm.i_max, label: "I_max", color: "rgba(244,63,94,0.62)" } : null,
        series: [
          ...(showIg && showGFL ? [{ y: hist.ig_gfl, c: COLORS.gflSoft, label: "I_gfl", w: 1.3, dash: [4, 3] }] : []),
          ...(showIg && showGFM ? [{ y: hist.ig_gfm, c: COLORS.gfmSoft, label: "I_gfm", w: 1.3, dash: [4, 3] }] : []),
          ...(showGFL ? [{ y: hist.vp_gfl, c: COLORS.gfl, label: "V_gfl", w: 1.8 }] : []),
          ...(showGFM ? [{ y: hist.vp_gfm, c: COLORS.gfm, label: "V_gfm", w: 2.0 }] : []),
        ],
      },
    ];

    const gap = 8;
    const th = (h - padT - padB - 2 * gap) / 3;
    const infos = [];
    tracks.forEach((tr, idx) => {
      const y0 = padT + idx * (th + gap);
      const geo = _drawScopeTrack(ctx, hist.t, tr, padL, y0, pw, th, tMin, tMax, sim.eventMarkers, idx === 2);
      infos.push({ tr, plotY: geo.plotY, plotH: geo.plotH });
    });
    drawScopeCrosshair(infos, tMin, tMax);
  }

  function _drawScopeTrack(ctx, ts, tr, x0, y0, pw, ph, tMin, tMax, markers, showTimeAxis) {
    const [yMin, yMax] = tr.range;
    const hdrH = 17;
    const plotY = y0 + hdrH;
    const plotH = Math.max(24, ph - hdrH);

    // Track header strip (prevents waveform curves from colliding with title or legend)
    ctx.fillStyle = COLORS.headerBar;
    ctx.fillRect(x0, y0, pw, hdrH);
    ctx.fillStyle = COLORS.bgPanel;
    ctx.fillRect(x0, plotY, pw, plotH);

    // Outer border & header separator
    ctx.strokeStyle = COLORS.gridMajor;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y0, pw, ph);
    ctx.strokeStyle = COLORS.grid;
    ctx.beginPath();
    ctx.moveTo(x0, plotY);
    ctx.lineTo(x0 + pw, plotY);
    ctx.stroke();

    // Horizontal grid + y ticks strictly inside [plotY, plotY + plotH]
    ctx.font = "9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const nYTicks = 3;
    for (let i = 0; i <= nYTicks; i++) {
      const frac = i / nYTicks;
      const py = plotY + (1 - frac) * plotH;
      const val = yMin + frac * (yMax - yMin);
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath();
      ctx.moveTo(x0, py);
      ctx.lineTo(x0 + pw, py);
      ctx.stroke();

      ctx.fillStyle = COLORS.textDim;
      ctx.fillText(val.toFixed(Math.abs(yMax - yMin) < 2 ? 2 : 1), x0 - 5, py);
    }

    // Vertical time grid
    const nXTicks = 7;
    for (let i = 0; i <= nXTicks; i++) {
      const frac = i / nXTicks;
      const px = x0 + frac * pw;
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath();
      ctx.moveTo(px, plotY);
      ctx.lineTo(px, plotY + plotH);
      ctx.stroke();
      if (showTimeAxis) {
        const tv = tMin + frac * (tMax - tMin);
        ctx.fillStyle = COLORS.textDim;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(tv.toFixed(2) + "s", px, y0 + ph + 4);
      }
    }

    // Optional reference line (e.g. I_max)
    if (tr.refLine && tr.refLine.y > yMin && tr.refLine.y < yMax) {
      const py = plotY + (1 - (tr.refLine.y - yMin) / (yMax - yMin)) * plotH;
      ctx.save();
      ctx.strokeStyle = tr.refLine.color;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x0, py);
      ctx.lineTo(x0 + pw, py);
      ctx.stroke();
      ctx.fillStyle = tr.refLine.color;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(tr.refLine.label, x0 + 4, py - 2);
      ctx.restore();
    }

    // Event markers
    if (markers && markers.length) {
      ctx.save();
      ctx.strokeStyle = "rgba(244, 63, 94, 0.58)";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      for (const mk of markers) {
        if (mk.t >= tMin && mk.t <= tMax) {
          const px = x0 + ((mk.t - tMin) / Math.max(tMax - tMin, 1e-6)) * pw;
          ctx.beginPath();
          ctx.moveTo(px, plotY);
          ctx.lineTo(px, plotY + plotH);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Traces clipped strictly inside plot area
    for (const s of tr.series) {
      drawLineSeries(ctx, ts, s.y, x0, plotY, pw, plotH, tMin, tMax, yMin, yMax, s.c, s.w || 1.6, s.dash);
    }

    // Title & legend inside dedicated header strip
    ctx.fillStyle = COLORS.text;
    ctx.font = "600 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(tr.title, x0 + 6, y0 + hdrH * 0.52);

    let lx = x0 + pw - 6;
    ctx.font = "600 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "right";
    for (let i = tr.series.length - 1; i >= 0; i--) {
      const s = tr.series[i];
      ctx.fillStyle = s.c;
      ctx.fillText(s.label, lx, y0 + hdrH * 0.52);
      lx -= ctx.measureText(s.label).width + 9;
    }

    return { plotY, plotH };
  }

  // -------------------------------------------------------------------------
  // 2. Power-Angle Phase Portrait (delta vs df) & P-delta Curve
  // -------------------------------------------------------------------------
  function drawPhasePortrait(canvas, sim, viewMode, portraitMode, lang) {
    const { ctx, w, h } = prepCanvas(canvas);
    const padL = 48, padR = 16, padT = 26, padB = 30;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const hist = sim.history;
    const showGFL = viewMode !== "gfm";
    const showGFM = viewMode !== "gfl";

    ctx.fillStyle = COLORS.bgPanel;
    ctx.fillRect(padL, padT, pw, ph);
    ctx.strokeStyle = COLORS.gridMajor;
    ctx.strokeRect(padL, padT, pw, ph);

    if (portraitMode === "pdelta") {
      // Theoretical P-delta curve for GFM/VSG: P(delta) = E * Vg / X_tot * sin(delta)
      const gd = global.LabPhysics.gridDerived(sim.grid);
      const xTot = Math.hypot(gd.r_g + sim.gfm.r_v, gd.x_g + sim.gfm.x_v);
      const eEmf = sim.latestGFM ? (sim.latestGFM.e_emf || 1.0) : 1.0;
      const pMax = (eEmf * sim.grid.v_g) / Math.max(xTot, 0.05);
      const yMax = Math.max(1.5, pMax * 1.18);
      const yMin = -0.35 * yMax;
      const xMin = -30, xMax = 180;

      const mapX = (deg) => padL + ((deg - xMin) / (xMax - xMin)) * pw;
      const mapY = (p) => padT + (1.0 - (p - yMin) / (yMax - yMin)) * ph;

      // Grid lines
      ctx.font = "10px 'JetBrains Mono', Consolas, monospace";
      for (const deg of [0, 45, 90, 135, 180]) {
        const px = mapX(deg);
        ctx.strokeStyle = deg === 90 ? "rgba(250, 204, 21, 0.3)" : COLORS.grid;
        ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke();
        ctx.fillStyle = COLORS.textDim;
        ctx.textAlign = "center"; ctx.textBaseline = "top";
        ctx.fillText(deg + "°", px, padT + ph + 4);
      }
      for (let i = 0; i <= 4; i++) {
        const pv = yMin + (i / 4) * (yMax - yMin);
        const py = mapY(pv);
        ctx.strokeStyle = COLORS.grid;
        ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + pw, py); ctx.stroke();
        ctx.fillStyle = COLORS.textDim;
        ctx.textAlign = "right"; ctx.textBaseline = "middle";
        ctx.fillText(pv.toFixed(2), padL - 5, py);
      }

      // Shade unstable region delta > 90 deg
      const x90 = mapX(90);
      ctx.fillStyle = "rgba(244, 63, 94, 0.06)";
      ctx.fillRect(x90, padT, padL + pw - x90, ph);

      // Sine curve P(delta)
      ctx.save();
      ctx.beginPath(); ctx.rect(padL, padT, pw, ph); ctx.clip();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let deg = xMin; deg <= xMax; deg += 2) {
        const pv = pMax * Math.sin((deg * Math.PI) / 180.0);
        const px = mapX(deg), py = mapY(pv);
        if (deg === xMin) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // P_ref horizontal line
      const pyRef = mapY(sim.gfm.p_ref);
      ctx.strokeStyle = COLORS.gridRef;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(padL, pyRef); ctx.lineTo(padL + pw, pyRef); ctx.stroke();
      ctx.setLineDash([]);

      // SEP & UEP markers if P_ref < P_max
      if (sim.gfm.p_ref <= pMax && sim.gfm.p_ref >= 0) {
        const dSep = (Math.asin(sim.gfm.p_ref / pMax) * 180) / Math.PI;
        const dUep = 180 - dSep;
        ctx.fillStyle = COLORS.gridRef;
        ctx.beginPath(); ctx.arc(mapX(dSep), pyRef, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillText("SEP", mapX(dSep) + 6, pyRef - 8);
        ctx.fillStyle = COLORS.danger;
        ctx.beginPath(); ctx.arc(mapX(dUep), pyRef, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillText("UEP", mapX(dUep) - 24, pyRef - 8);
      }

      // Live trajectory trails
      const tail = Math.min(hist.t.length, 320);
      const start = hist.t.length - tail;
      const drawTrail = (dArr, pArr, col) => {
        for (let i = start + 1; i < hist.t.length; i++) {
          const d0 = dArr[i - 1], p0 = pArr[i - 1], d1 = dArr[i], p1 = pArr[i];
          if (!Number.isFinite(d0) || !Number.isFinite(d1) || Math.abs(d1 - d0) > 90) continue;
          const alpha = 0.12 + 0.88 * ((i - start) / tail);
          ctx.strokeStyle = col;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(mapX(d0), mapY(p0));
          ctx.lineTo(mapX(d1), mapY(p1));
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
        const ld = dArr[hist.t.length - 1], lp = pArr[hist.t.length - 1];
        if (Number.isFinite(ld) && Number.isFinite(lp)) {
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(mapX(ld), mapY(lp), 4.5, 0, Math.PI * 2); ctx.fill();
        }
      };
      if (showGFL) drawTrail(hist.delta_gfl, hist.p_gfl, COLORS.gfl);
      if (showGFM) drawTrail(hist.delta_gfm, hist.p_gfm, COLORS.gfm);
      ctx.restore();

      ctx.fillStyle = COLORS.text;
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(
        (lang === "zh" ? "功角曲线 P-δ  (P_max=" : "Power-Angle P-δ  (P_max=") + pMax.toFixed(2) + " pu)",
        padL, 6
      );
      return;
    }

    // Phase portrait: delta (deg) vs df (Hz)
    const dArrs = [];
    const dfArrs = [];
    if (showGFL) { dArrs.push(hist.delta_gfl); dfArrs.push(hist.df_gfl); }
    if (showGFM) { dArrs.push(hist.delta_gfm); dfArrs.push(hist.df_gfm); }
    const [xMin, xMax] = niceRange(dArrs, 40, 0.18, -180, 180);
    const [yMin, yMax] = niceRange(dfArrs, 1.0, 0.2, -10, 10);

    const mapX = (v) => padL + ((v - xMin) / Math.max(xMax - xMin, 1e-6)) * pw;
    const mapY = (v) => padT + (1.0 - (v - yMin) / Math.max(yMax - yMin, 1e-6)) * ph;

    ctx.font = "10px 'JetBrains Mono', Consolas, monospace";
    for (let i = 0; i <= 4; i++) {
      const xv = xMin + (i / 4) * (xMax - xMin);
      const px = mapX(xv);
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke();
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(xv.toFixed(0) + "°", px, padT + ph + 4);
    }
    for (let i = 0; i <= 4; i++) {
      const yv = yMin + (i / 4) * (yMax - yMin);
      const py = mapY(yv);
      ctx.strokeStyle = Math.abs(yv) < 0.05 ? COLORS.axis : COLORS.grid;
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + pw, py); ctx.stroke();
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(yv.toFixed(2), padL - 5, py);
    }
    // Zero df line
    if (0 > yMin && 0 < yMax) {
      const py0 = mapY(0);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(padL, py0); ctx.lineTo(padL + pw, py0); ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, pw, ph); ctx.clip();
    const tail = Math.min(hist.t.length, 450);
    const start = hist.t.length - tail;
    const drawPhaseTrail = (dArr, fArr, col) => {
      for (let i = start + 1; i < hist.t.length; i++) {
        const d0 = dArr[i - 1], f0 = fArr[i - 1], d1 = dArr[i], f1 = fArr[i];
        if (!Number.isFinite(d0) || !Number.isFinite(d1) || Math.abs(d1 - d0) > 120) continue;
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.08 + 0.92 * ((i - start) / tail);
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(mapX(d0), mapY(f0));
        ctx.lineTo(mapX(d1), mapY(f1));
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
      const ld = dArr[hist.t.length - 1], lf = fArr[hist.t.length - 1];
      if (Number.isFinite(ld) && Number.isFinite(lf)) {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(mapX(ld), mapY(lf), 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.2; ctx.stroke();
      }
    };
    if (showGFL) drawPhaseTrail(hist.delta_gfl, hist.df_gfl, COLORS.gfl);
    if (showGFM) drawPhaseTrail(hist.delta_gfm, hist.df_gfm, COLORS.gfm);
    ctx.restore();

    ctx.fillStyle = COLORS.text;
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(lang === "zh" ? "功角-频差相轨迹  δ (°) vs Δf (Hz)" : "Phase Portrait  δ (deg) vs Δf (Hz)", padL, 6);
  }

  // -------------------------------------------------------------------------
  // 3. Synchronous-Frame Real-Time Phasor Diagram
  // -------------------------------------------------------------------------
  function drawPhasorDiagram(canvas, sim, viewMode, lang) {
    const { ctx, w, h } = prepCanvas(canvas);
    const cx = w * 0.5;
    const cy = h * 0.54;
    const radius = Math.min(w * 0.41, h * 0.39);
    const scale = radius / 1.45; // 1.45 pu fits outer ring

    const showGFL = viewMode !== "gfm";
    const showGFM = viewMode !== "gfl";

    // Concentric rings
    ctx.font = "9.5px 'JetBrains Mono', Consolas, monospace";
    for (const rPu of [0.5, 1.0, 1.4]) {
      ctx.strokeStyle = rPu === 1.0 ? COLORS.gridMajor : COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, rPu * scale, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.fillText(rPu.toFixed(1), cx + 3, cy - rPu * scale - 2);
    }

    // I_max hardware current limit ring & LVRT 0.9 pu ring
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(244, 63, 94, 0.5)";
    ctx.beginPath(); ctx.arc(cx, cy, sim.gfm.i_max * scale, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.35)";
    ctx.beginPath(); ctx.arc(cx, cy, 0.9 * scale, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // D-Q axes
    ctx.strokeStyle = COLORS.axis;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy); ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius); ctx.lineTo(cx, cy + radius);
    ctx.stroke();
    ctx.fillStyle = COLORS.textDim;
    ctx.textAlign = "right"; ctx.textBaseline = "bottom";
    ctx.fillText("+D", cx + radius - 2, cy - 3);
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText("+Q", cx + 4, cy - radius + 2);

    const drawArrow = (dx, dy, color, label, width, dash) => {
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const mag = Math.hypot(dx, dy);
      const clampedMag = Math.min(mag, 1.48);
      const s = mag > 1e-6 ? clampedMag / mag : 0;
      const x2 = cx + dx * s * scale;
      const y2 = cy - dy * s * scale;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width || 2.0;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);

      const ang = Math.atan2(y2 - cy, x2 - cx);
      const head = 7;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - 0.38), y2 - head * Math.sin(ang - 0.38));
      ctx.lineTo(x2 - head * Math.cos(ang + 0.38), y2 - head * Math.sin(ang + 0.38));
      ctx.closePath();
      ctx.fill();

      if (label && mag > 0.08) {
        ctx.font = "600 10px 'JetBrains Mono', Consolas, monospace";
        ctx.textAlign = x2 >= cx ? "left" : "right";
        ctx.textBaseline = y2 <= cy ? "bottom" : "top";
        ctx.fillText(label, x2 + (x2 >= cx ? 5 : -5), y2 + (y2 <= cy ? -3 : 3));
      }
      ctx.restore();
    };

    const M = sim.latestGFM;
    const L = sim.latestGFL;
    // Rotate view relative to grid voltage angle theta_g so V_g always sits cleanly on +D axis!
    const thG = M ? (M.theta_g || 0) : 0;
    const rot = (xD, xQ) => {
      const c = Math.cos(thG), s = Math.sin(thG);
      return [xD * c + xQ * s, -xD * s + xQ * c];
    };

    if (M) {
      const vg = rot(M.v_gD, M.v_gQ);
      drawArrow(vg[0], vg[1], COLORS.gridRef, "Vg", 2.0);
    }
    const gfmEmfLabel = sim.gfm && sim.gfm.variant === "droop_dvc" ? "E_gfm" : "E_vsg";
    if (showGFM && M && !sim.gfmDiverged) {
      const ev = rot(M.e_D, M.e_Q);
      const vp = rot(M.v_pD, M.v_pQ);
      const ig = rot(M.i_gD, M.i_gQ);
      drawArrow(ev[0], ev[1], COLORS.gfm, gfmEmfLabel, 2.4);
      drawArrow(vp[0], vp[1], "rgba(56, 189, 248, 0.72)", "", 1.7);
      drawArrow(ig[0], ig[1], COLORS.gfm, "", 1.5, [4, 3]);
    }
    if (showGFL && L && !sim.gflDiverged) {
      const vp = rot(L.v_pD, L.v_pQ);
      const ig = rot(L.i_gD, L.i_gQ);
      drawArrow(vp[0], vp[1], COLORS.gfl, "", 2.0);
      drawArrow(ig[0], ig[1], COLORS.gfl, "", 1.5, [4, 3]);
    }

    // Clean non-overlapping vector legend (top-left of canvas)
    const legendItems = [
      { c: COLORS.gridRef, txt: "── Vg (Grid)" },
      ...(showGFM ? [
        { c: COLORS.gfm, txt: `── ${gfmEmfLabel} / Vp` },
        { c: COLORS.gfmSoft, txt: "╌╌ I_gfm" },
      ] : []),
      ...(showGFL ? [
        { c: COLORS.gfl, txt: "── Vp_gfl" },
        { c: COLORS.gflSoft, txt: "╌╌ I_gfl" },
      ] : []),
    ];
    ctx.font = "10px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    legendItems.forEach((it, idx) => {
      ctx.fillStyle = it.c;
      ctx.fillText(it.txt, 10, 26 + idx * 14);
    });

    ctx.fillStyle = COLORS.text;
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(lang === "zh" ? "同步旋转相量图 (相对 Vg 坐标系)" : "Synchronous Phasor Diagram (Vg-aligned)", 10, 6);
  }

  // -------------------------------------------------------------------------
  // 4. Impedance Stability Analyzer: Nyquist / Bode / s-Plane + Participation / Heatmap
  // -------------------------------------------------------------------------
  function drawStabilityAnalyzer(canvas, anGFL, anGFM, viewMode, tabMode, lang, extras) {
    const { ctx, w, h } = prepCanvas(canvas);
    const showGFL = viewMode !== "gfm";
    const showGFM = viewMode !== "gfl";
    const opts = extras || {};

    if (tabMode === "bode") {
      _drawImpedanceBode(ctx, w, h, anGFL, anGFM, showGFL, showGFM, lang, opts.stabHover);
    } else if (tabMode === "poles") {
      _drawEigenvaluePlane(ctx, w, h, anGFL, anGFM, showGFL, showGFM, lang, opts.stabHover);
    } else if (tabMode === "heatmap") {
      _drawStabilityHeatmap(canvas, ctx, w, h, opts.heatmap, opts.sim, opts.hoverPt, lang, opts.heatmapStale);
    } else {
      _drawGeneralizedNyquist(ctx, w, h, anGFL, anGFM, showGFL, showGFM, lang, opts.stabHover);
    }
  }

  function _drawGeneralizedNyquist(ctx, w, h, anGFL, anGFM, showGFL, showGFM, lang, stabHover) {
    const padL = 46, padR = 16, padT = 26, padB = 26;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    // Equal aspect ratio centered around (-0.6, 0) covering [-2.2, 1.4]
    const spanRe = 3.6;
    const spanIm = spanRe * (ph / Math.max(pw, 1));
    const reCenter = -0.55;
    const reMin = reCenter - 0.5 * spanRe;
    const reMax = reCenter + 0.5 * spanRe;
    const imMin = -0.5 * spanIm;
    const imMax = 0.5 * spanIm;

    const mapX = (r) => padL + ((r - reMin) / (reMax - reMin)) * pw;
    const mapY = (im) => padT + (1.0 - (im - imMin) / (imMax - imMin)) * ph;

    ctx.fillStyle = COLORS.bgPanel;
    ctx.fillRect(padL, padT, pw, ph);
    ctx.strokeStyle = COLORS.gridMajor;
    ctx.strokeRect(padL, padT, pw, ph);

    ctx.font = "10px 'JetBrains Mono', Consolas, monospace";
    for (let r = -2.0; r <= 1.5; r += 0.5) {
      const px = mapX(r);
      if (px < padL || px > padL + pw) continue;
      ctx.strokeStyle = Math.abs(r) < 1e-6 ? COLORS.axis : COLORS.grid;
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke();
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(r.toFixed(1), px, padT + ph + 4);
    }
    const imStep = spanIm > 3 ? 1.0 : 0.5;
    for (let im = -3.0; im <= 3.0; im += imStep) {
      const py = mapY(im);
      if (py < padT || py > padT + ph) continue;
      ctx.strokeStyle = Math.abs(im) < 1e-6 ? COLORS.axis : COLORS.grid;
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + pw, py); ctx.stroke();
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(im.toFixed(1) + "j", padL - 5, py);
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, pw, ph); ctx.clip();

    // Unit circle |lambda| = 1
    const rPx = (1.0 / (reMax - reMin)) * pw;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(mapX(0), mapY(0), rPx, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // Critical point (-1, j0)
    const cx1 = mapX(-1.0), cy0 = mapY(0.0);
    const anyUnstable = (showGFL && anGFL && anGFL.status === "UNSTABLE") ||
                        (showGFM && anGFM && anGFM.status === "UNSTABLE");
    if (anyUnstable) {
      ctx.fillStyle = "rgba(244, 63, 94, 0.18)";
      ctx.beginPath(); ctx.arc(cx1, cy0, 14, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = COLORS.danger;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx1 - 6, cy0 - 6); ctx.lineTo(cx1 + 6, cy0 + 6);
    ctx.moveTo(cx1 + 6, cy0 - 6); ctx.lineTo(cx1 - 6, cy0 + 6);
    ctx.stroke();
    ctx.fillStyle = COLORS.danger;
    ctx.font = "600 10px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "right"; ctx.textBaseline = "top";
    ctx.fillText("(-1, j0)", cx1 - 6, cy0 + 6);

    // Draw characteristic loci + conjugate mirror (negative frequencies -w)
    const drawBranch = (pts, color, width, dash) => {
      if (!pts || pts.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash || []);
      // Positive frequencies
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!Number.isFinite(p.re) || !Number.isFinite(p.im) || Math.hypot(p.re, p.im) > 25) {
          started = false; continue;
        }
        const px = mapX(p.re), py = mapY(p.im);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
      // Mirror negative frequencies faintly
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      started = false;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!Number.isFinite(p.re) || !Number.isFinite(p.im) || Math.hypot(p.re, p.im) > 25) {
          started = false; continue;
        }
        const px = mapX(p.re), py = mapY(-p.im);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
    };

    if (showGFL && anGFL) {
      drawBranch(anGFL.lam1, COLORS.gfl, 2.0);
      drawBranch(anGFL.lam2, COLORS.gflSoft, 1.4, [4, 3]);
    }
    if (showGFM && anGFM) {
      drawBranch(anGFM.lam1, COLORS.gfm, 2.2);
      drawBranch(anGFM.lam2, COLORS.gfmSoft, 1.4, [4, 3]);
    }
    ctx.restore();

    ctx.fillStyle = COLORS.text;
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(
      lang === "zh"
        ? "广义阻抗奈奎斯特判据 GNC (GFL: Zg·Y_gfl | GFM: Yg·Z_gfm)"
        : "Generalized Nyquist Criterion (GFL: Zg·Ygfl | GFM: Yg·Zgfm)",
      padL, 6
    );

    if (stabHover && stabHover.px >= padL && stabHover.px <= padL + pw && stabHover.py >= padT && stabHover.py <= padT + ph) {
      let best = null;
      const scan = (an, tag, col) => {
        if (!an || !an.lam1 || !an.freqs_hz) return;
        for (let i = 0; i < an.lam1.length; i++) {
          const pt = an.lam1[i];
          if (!Number.isFinite(pt.re) || !Number.isFinite(pt.im)) continue;
          const x = mapX(pt.re);
          const y = mapY(pt.im);
          const d = Math.hypot(x - stabHover.px, y - stabHover.py);
          if (d < 26 && (!best || d < best.d)) {
            best = { d, x, y, f: an.freqs_hz[i], re: pt.re, im: pt.im, tag, col };
          }
        }
      };
      if (showGFL) scan(anGFL, "GFL", COLORS.gfl);
      if (showGFM) scan(anGFM, "GFM", COLORS.gfm);
      if (best) {
        ctx.save();
        ctx.fillStyle = best.col;
        ctx.beginPath();
        ctx.arc(best.x, best.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
        const sign = best.im >= 0 ? "+" : "-";
        drawTooltipBox(
          ctx,
          [
            { text: `${best.tag}  f = ${best.f.toFixed(1)} Hz`, color: best.col },
            { text: `λ = ${best.re.toFixed(3)} ${sign} j${Math.abs(best.im).toFixed(3)}`, color: "#e4e9f1" },
          ],
          best.x, best.y, padL, padL + pw, padT, padT + ph, best.col
        );
      }
    }
  }

  function _drawImpedanceBode(ctx, w, h, anGFL, anGFM, showGFL, showGFM, lang, stabHover) {
    const padL = 48, padR = 16, padT = 24, padB = 24;
    const pw = w - padL - padR;
    const gap = 10;
    const ph = (h - padT - padB - gap) / 2;
    const ref = anGFM || anGFL;
    if (!ref) return;
    const freqs = ref.freqs_hz;
    const logMin = Math.log10(freqs[0]);
    const logMax = Math.log10(freqs[freqs.length - 1]);
    const mapX = (f) => padL + ((Math.log10(f) - logMin) / (logMax - logMin)) * pw;

    // Top: Magnitude (dB) [-35, +35]
    const y0Mag = padT;
    const magMin = -32, magMax = 32;
    const mapYMag = (db) => y0Mag + (1.0 - (db - magMin) / (magMax - magMin)) * ph;

    // Bottom: Phase (deg) [-180, +180]
    const y0Ph = padT + ph + gap;
    const mapYPh = (deg) => y0Ph + (1.0 - (deg + 180) / 360) * ph;

    // Panels & grids
    for (const y0 of [y0Mag, y0Ph]) {
      ctx.fillStyle = COLORS.bgPanel;
      ctx.fillRect(padL, y0, pw, ph);
      ctx.strokeStyle = COLORS.gridMajor;
      ctx.strokeRect(padL, y0, pw, ph);
    }

    // Shade negative-damping (non-passive) phase regions |angle| > 90 deg
    ctx.fillStyle = COLORS.dangerFill;
    ctx.fillRect(padL, y0Ph, pw, mapYPh(90) - y0Ph);
    ctx.fillRect(padL, mapYPh(-90), pw, y0Ph + ph - mapYPh(-90));

    // Vertical log frequency ticks
    ctx.font = "10px 'JetBrains Mono', Consolas, monospace";
    for (const f of [1, 2, 5, 10, 20, 50, 100, 200, 400]) {
      const px = mapX(f);
      if (px < padL || px > padL + pw) continue;
      ctx.strokeStyle = (f === 10 || f === 50 || f === 100) ? COLORS.gridMajor : COLORS.grid;
      ctx.beginPath(); ctx.moveTo(px, y0Mag); ctx.lineTo(px, y0Mag + ph); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px, y0Ph); ctx.lineTo(px, y0Ph + ph); ctx.stroke();
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(f >= 100 ? String(f) : f + "Hz", px, y0Ph + ph + 4);
    }

    // Horizontal ticks
    for (const db of [-20, 0, 20]) {
      const py = mapYMag(db);
      ctx.strokeStyle = db === 0 ? COLORS.axis : COLORS.grid;
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + pw, py); ctx.stroke();
      ctx.fillStyle = COLORS.textDim; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(db + "dB", padL - 5, py);
    }
    for (const deg of [-180, -90, 0, 90, 180]) {
      const py = mapYPh(deg);
      ctx.strokeStyle = Math.abs(deg) === 90 ? "rgba(244,63,94,0.45)" : (deg === 0 ? COLORS.axis : COLORS.grid);
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + pw, py); ctx.stroke();
      ctx.fillStyle = COLORS.textDim; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(deg + "°", padL - 5, py);
    }

    const plotZ = (zArr, color, width, dash) => {
      if (!zArr) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(padL, y0Mag, pw, ph); ctx.clip();
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
      ctx.beginPath();
      for (let i = 0; i < freqs.length; i++) {
        const mag = Math.max(1e-4, Math.hypot(zArr[i].re, zArr[i].im));
        const db = 20.0 * Math.log10(mag);
        const px = mapX(freqs[i]), py = mapYMag(db);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.beginPath(); ctx.rect(padL, y0Ph, pw, ph); ctx.clip();
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
      ctx.beginPath();
      let prevDeg = null;
      for (let i = 0; i < freqs.length; i++) {
        const deg = (Math.atan2(zArr[i].im, zArr[i].re) * 180.0) / Math.PI;
        const px = mapX(freqs[i]), py = mapYPh(deg);
        if (i === 0 || (prevDeg !== null && Math.abs(deg - prevDeg) > 150)) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
        prevDeg = deg;
      }
      ctx.stroke();
      ctx.restore();
    };

    // Grid impedance |Z_g|
    plotZ(ref.z_g_dd, COLORS.gridRef, 1.8, [5, 3]);
    if (showGFL && anGFL) {
      plotZ(anGFL.z_qq, COLORS.gfl, 2.0);
      plotZ(anGFL.z_dd, COLORS.gflSoft, 1.2, [3, 3]);
    }
    if (showGFM && anGFM) {
      plotZ(anGFM.z_qq, COLORS.gfm, 2.0);
      plotZ(anGFM.z_dd, COLORS.gfmSoft, 1.2, [3, 3]);
    }

    ctx.fillStyle = COLORS.text;
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(
      lang === "zh"
        ? "dq 阻抗波特图 (红区: |∠Z|>90° 负阻尼 | 绿虚线: Z_grid)"
        : "dq Impedance Bode (Red: |∠Z|>90° Neg. Damping | Green: Z_grid)",
      padL, 5
    );

    if (stabHover && stabHover.px >= padL && stabHover.px <= padL + pw && stabHover.py >= y0Mag && stabHover.py <= y0Ph + ph) {
      const logF = logMin + ((stabHover.px - padL) / pw) * (logMax - logMin);
      const fCur = 10 ** logF;
      const idx = findNearestIndex(freqs, fCur);
      const cx = mapX(freqs[idx]);
      ctx.save();
      ctx.strokeStyle = "rgba(226, 232, 240, 0.45)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, y0Mag);
      ctx.lineTo(cx, y0Mag + ph);
      ctx.moveTo(cx, y0Ph);
      ctx.lineTo(cx, y0Ph + ph);
      ctx.stroke();
      ctx.restore();

      const fmtZ = (z) => {
        const db = 20.0 * Math.log10(Math.max(1e-4, Math.hypot(z.re, z.im)));
        const deg = (Math.atan2(z.im, z.re) * 180.0) / Math.PI;
        return `${db.toFixed(1)}dB / ${deg.toFixed(0)}°`;
      };
      const lines = [{ text: `f = ${freqs[idx].toFixed(1)} Hz`, color: "#e4e9f1" }];
      if (ref.z_g_dd && ref.z_g_dd[idx]) lines.push({ text: `Z_g: ${fmtZ(ref.z_g_dd[idx])}`, color: COLORS.gridRef });
      if (showGFL && anGFL && anGFL.z_qq && anGFL.z_qq[idx]) lines.push({ text: `GFL Zqq: ${fmtZ(anGFL.z_qq[idx])}`, color: COLORS.gfl });
      if (showGFM && anGFM && anGFM.z_qq && anGFM.z_qq[idx]) lines.push({ text: `GFM Zqq: ${fmtZ(anGFM.z_qq[idx])}`, color: COLORS.gfm });
      drawTooltipBox(ctx, lines, cx, y0Mag + ph * 0.45, padL, padL + pw, y0Mag, y0Ph + ph, "#475569");
    }
  }

  function _drawEigenvaluePlane(ctx, w, h, anGFL, anGFM, showGFL, showGFM, lang, stabHover) {
    // Split cleanly: Left (57%) s-plane pole map + Right (43%) Modal Participation Factor bars
    const split = w >= 420;
    const padL = 44, padT = 24, padB = 24;
    const rightW = split ? Math.max(170, Math.floor(w * 0.41)) : 0;
    const gap = split ? 10 : 0;
    const padR = 10;
    const pw = w - padL - padR - rightW - gap;
    const ph = h - padT - padB;

    let reMax = 40;
    const checkEigs = (an) => {
      if (!an || !an.eigs) return;
      for (const e of an.eigs) {
        if (e.re > reMax - 10) reMax = Math.min(260, Math.ceil((e.re + 20) / 20) * 20);
      }
    };
    if (showGFL) checkEigs(anGFL);
    if (showGFM) checkEigs(anGFM);

    const reMin = -90;
    const fMax = 75;
    const mapX = (re) => padL + ((re - reMin) / (reMax - reMin)) * pw;
    const mapY = (fHz) => padT + (1.0 - (fHz + fMax) / (2 * fMax)) * ph;

    ctx.fillStyle = COLORS.bgPanel;
    ctx.fillRect(padL, padT, pw, ph);
    ctx.strokeStyle = COLORS.gridMajor;
    ctx.strokeRect(padL, padT, pw, ph);

    const x0 = mapX(0);
    ctx.fillStyle = COLORS.dangerFill;
    ctx.fillRect(x0, padT, padL + pw - x0, ph);

    ctx.font = "9.5px 'JetBrains Mono', Consolas, monospace";
    for (let re = -80; re <= reMax; re += 20) {
      const px = mapX(re);
      if (px < padL || px > padL + pw) continue;
      ctx.strokeStyle = re === 0 ? COLORS.danger : COLORS.grid;
      ctx.lineWidth = re === 0 ? 1.5 : 1;
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke();
      ctx.fillStyle = re === 0 ? COLORS.danger : COLORS.textDim;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(String(re), px, padT + ph + 4);
    }
    for (let f = -60; f <= 60; f += 20) {
      const py = mapY(f);
      ctx.strokeStyle = f === 0 ? COLORS.axis : COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + pw, py); ctx.stroke();
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(f + "Hz", padL - 4, py);
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, pw, ph); ctx.clip();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    ctx.setLineDash([3, 4]);
    for (const zeta of [0.05, 0.15]) {
      const slope = zeta / Math.sqrt(1 - zeta * zeta);
      const reEnd = -slope * (2 * Math.PI * fMax);
      ctx.beginPath();
      ctx.moveTo(x0, mapY(0)); ctx.lineTo(mapX(reEnd), mapY(fMax));
      ctx.moveTo(x0, mapY(0)); ctx.lineTo(mapX(reEnd), mapY(-fMax));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const drawPoles = (an, color, tag) => {
      if (!an || !an.eigs) return;
      for (const e of an.eigs) {
        const fHz = e.im / (2 * Math.PI);
        if (e.re < reMin - 2 || Math.abs(fHz) > fMax + 2) continue;
        const px = mapX(e.re), py = mapY(fHz);
        const unstable = e.re > 0.05;
        ctx.strokeStyle = unstable ? COLORS.danger : color;
        ctx.lineWidth = unstable ? 2.4 : 1.9;
        const r = unstable ? 5.2 : 4.0;
        ctx.beginPath();
        ctx.moveTo(px - r, py - r); ctx.lineTo(px + r, py + r);
        ctx.moveTo(px + r, py - r); ctx.lineTo(px - r, py + r);
        ctx.stroke();

        if (unstable && fHz >= 0) {
          ctx.fillStyle = COLORS.danger;
          ctx.font = "600 9.5px 'JetBrains Mono', Consolas, monospace";
          ctx.textAlign = "left"; ctx.textBaseline = "bottom";
          ctx.fillText(`${tag} ${fHz.toFixed(1)}Hz`, px + 6, py - 3);
        }
      }
    };

    if (showGFL) drawPoles(anGFL, COLORS.gfl, "GFL");
    if (showGFM) drawPoles(anGFM, COLORS.gfm, "GFM");
    ctx.restore();

    if (stabHover && stabHover.px >= padL && stabHover.px <= padL + pw && stabHover.py >= padT && stabHover.py <= padT + ph) {
      let best = null;
      const scanPoles = (an, tag, col) => {
        if (!an || !an.eigs) return;
        for (const e of an.eigs) {
          const fHz = e.im / (2 * Math.PI);
          if (e.re < reMin - 2 || Math.abs(fHz) > fMax + 2) continue;
          const x = mapX(e.re);
          const y = mapY(fHz);
          const d = Math.hypot(x - stabHover.px, y - stabHover.py);
          if (d < 20 && (!best || d < best.d)) {
            const wn = Math.hypot(e.re, e.im);
            const zeta = wn > 1e-6 ? -e.re / wn : 0;
            best = { d, x, y, e, fHz, zeta, tag, col: e.re > 0.05 ? COLORS.danger : col };
          }
        }
      };
      if (showGFL) scanPoles(anGFL, "GFL", COLORS.gfl);
      if (showGFM) scanPoles(anGFM, "GFM", COLORS.gfm);
      if (best) {
        ctx.save();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(best.x, best.y, 7.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        const sign = best.e.im >= 0 ? "+" : "-";
        drawTooltipBox(
          ctx,
          [
            { text: `${best.tag}  λ = ${best.e.re.toFixed(2)} ${sign} j${Math.abs(best.e.im).toFixed(1)}`, color: best.col },
            { text: `f = ${Math.abs(best.fHz).toFixed(2)} Hz · ζ = ${best.zeta.toFixed(3)}`, color: "#e4e9f1" },
          ],
          best.x, best.y, padL, padL + pw, padT, padT + ph, best.col
        );
      }
    }

    ctx.fillStyle = COLORS.text;
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(
      lang === "zh" ? "s 平面特征值 (右半红区=失稳)" : "s-Plane Poles (RHP=Unstable)",
      padL, 6
    );

    // Right sub-panel: Modal Participation Factor Horizontal Bars
    if (split) {
      const rx0 = padL + pw + gap;
      ctx.fillStyle = COLORS.bgPanel;
      ctx.fillRect(rx0, padT, rightW, ph);
      ctx.strokeStyle = COLORS.gridMajor;
      ctx.strokeRect(rx0, padT, rightW, ph);

      ctx.fillStyle = COLORS.text;
      ctx.font = "600 10.5px system-ui, sans-serif";
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(
        lang === "zh" ? "主导模态参与因子 (谁推动极点)" : "Dominant Mode Participation",
        rx0, 6
      );

      const labels = global.LabPhysics.STATE_LABELS || {};
      const blocks = [];
      if (showGFL && anGFL && anGFL.dominant_participation) {
        blocks.push({ title: `GFL (${anGFL.least_damped_freq_hz.toFixed(1)}Hz)`, color: COLORS.gfl, items: anGFL.dominant_participation.slice(0, 4) });
      }
      if (showGFM && anGFM && anGFM.dominant_participation) {
        blocks.push({ title: `GFM (${anGFM.least_damped_freq_hz.toFixed(1)}Hz)`, color: COLORS.gfm, items: anGFM.dominant_participation.slice(0, 4) });
      }

      const bh = blocks.length ? (ph - 12) / blocks.length : ph;
      blocks.forEach((blk, bi) => {
        const by0 = padT + 6 + bi * bh;
        ctx.fillStyle = blk.color;
        ctx.font = "700 10px 'JetBrains Mono', Consolas, monospace";
        ctx.textAlign = "left"; ctx.textBaseline = "top";
        ctx.fillText(blk.title, rx0 + 8, by0);

        const rowH = Math.min(20, (bh - 18) / Math.max(blk.items.length, 1));
        const barMaxW = Math.max(30, rightW - 118);
        blk.items.forEach((it, idx) => {
          const ry = by0 + 16 + idx * rowH;
          const lblObj = labels[it.state];
          const txt = lblObj ? (lang === "zh" ? lblObj.zh : lblObj.en) : it.state;
          ctx.fillStyle = COLORS.text;
          ctx.font = "10px system-ui, sans-serif";
          ctx.textAlign = "left"; ctx.textBaseline = "middle";
          ctx.fillText(txt, rx0 + 8, ry + rowH * 0.45);

          const bx = rx0 + 96;
          const pct = Math.max(0, Math.min(1, it.factor));
          ctx.fillStyle = "rgba(148, 163, 184, 0.14)";
          ctx.fillRect(bx, ry + 2, barMaxW, Math.max(6, rowH - 7));
          ctx.fillStyle = blk.color;
          ctx.fillRect(bx, ry + 2, barMaxW * pct, Math.max(6, rowH - 7));

          ctx.fillStyle = COLORS.textDim;
          ctx.font = "9.5px 'JetBrains Mono', Consolas, monospace";
          ctx.textAlign = "right";
          ctx.fillText((pct * 100).toFixed(0) + "%", rx0 + rightW - 5, ry + rowH * 0.45);
        });
      });
    }
  }

  function _colorForMaxReal(re) {
    // Emerald (<-15) -> Teal (-2) -> Amber (~0) -> Crimson (>+15)
    if (re <= -15) return "rgb(14, 116, 78)";
    if (re < -1.0) {
      const t = (re + 15) / 14.0;
      const r = Math.round(14 + t * 50);
      const g = Math.round(116 + t * 60);
      const b = Math.round(78 - t * 20);
      return `rgb(${r},${g},${b})`;
    }
    if (re < 1.0) {
      const t = (re + 1.0) / 2.0;
      const r = Math.round(180 + t * 60);
      const g = Math.round(165 - t * 90);
      const b = Math.round(35);
      return `rgb(${r},${g},${b})`;
    }
    const t = Math.min(1.0, (re - 1.0) / 45.0);
    const r = Math.round(215 + t * 30);
    const g = Math.round(70 - t * 48);
    const b = Math.round(60 - t * 25);
    return `rgb(${r},${g},${b})`;
  }

  function _drawStabilityHeatmap(canvas, ctx, w, h, hm, sim, hoverPt, lang, isStale) {
    const padL = 50, padR = 16, padT = 26, padB = 30;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    if (!hm) {
      ctx.fillStyle = COLORS.textMuted || COLORS.text;
      ctx.font = "12px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(lang === "zh" ? "正在计算二维稳定域..." : "Computing 2D stability map...", w / 2, h / 2);
      return;
    }

    canvas._heatmapRect = { x0: padL, y0: padT, pw, ph, hm };

    const { nx, ny, xs, ys, vals, xMin, xMax, yMin, yMax, xLabel, yLabel } = hm;
    const cw = pw / nx;
    const ch = ph / ny;

    // Draw cells
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const re = vals[j * nx + i];
        ctx.fillStyle = _colorForMaxReal(re);
        const px = padL + i * cw;
        const py = padT + (ny - 1 - j) * ch;
        ctx.fillRect(px, py, cw + 0.8, ch + 0.8);
      }
    }

    // Draw crisp white stability boundary contour where max Re(lambda) = 0
    const mapX = (v) => padL + ((v - xMin) / Math.max(xMax - xMin, 1e-6)) * pw;
    const mapY = (v) => padT + (1.0 - (v - yMin) / Math.max(yMax - yMin, 1e-6)) * ph;

    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const v00 = vals[j * nx + i];
        const v10 = vals[j * nx + (i + 1)];
        const v01 = vals[(j + 1) * nx + i];
        const v11 = vals[(j + 1) * nx + (i + 1)];
        const pts = [];
        const interp = (a, b, x1, y1, x2, y2) => {
          if ((a <= 0 && b > 0) || (a > 0 && b <= 0)) {
            const f = (0 - a) / (b - a);
            pts.push([x1 + f * (x2 - x1), y1 + f * (y2 - y1)]);
          }
        };
        const x0c = mapX(xs[i]), x1c = mapX(xs[i + 1]);
        const y0c = mapY(ys[j]), y1c = mapY(ys[j + 1]);
        interp(v00, v10, x0c, y0c, x1c, y0c);
        interp(v10, v11, x1c, y0c, x1c, y1c);
        interp(v01, v11, x0c, y1c, x1c, y1c);
        interp(v00, v01, x0c, y0c, x0c, y1c);
        if (pts.length >= 2) {
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // Frame + axes ticks
    ctx.strokeStyle = COLORS.gridMajor;
    ctx.strokeRect(padL, padT, pw, ph);

    ctx.font = "10px 'JetBrains Mono', Consolas, monospace";
    for (let k = 0; k <= 4; k++) {
      const xv = xMin + (k / 4) * (xMax - xMin);
      const px = mapX(xv);
      ctx.fillStyle = COLORS.textDim;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(xv.toFixed(1), px, padT + ph + 4);

      const yv = yMin + (k / 4) * (yMax - yMin);
      const py = mapY(yv);
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(yv.toFixed(0), padL - 5, py);
    }

    // Current operating point crosshair pin (or clamped border indicator when outside map bounds)
    if (sim) {
      let curX;
      let curY;
      if (hm.mapKind === "gfl_scr_pll") {
        curX = sim.grid.scr;
        curY = sim.gfl.f_pll;
      } else if (hm.variant === "droop_dvc") {
        curX = sim.grid.scr;
        curY = sim.gfm.d_virt;
      } else {
        curX = sim.gfm.j_virt;
        curY = sim.gfm.d_virt;
      }
      const inBounds = curX >= xMin && curX <= xMax && curY >= yMin && curY <= yMax;
      if (inBounds) {
        const cx = mapX(curX);
        const cy = mapY(curY);
        ctx.save();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
        ctx.moveTo(cx - 10, cy); ctx.lineTo(cx + 10, cy);
        ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy + 10);
        ctx.stroke();
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else {
        const clampedX = Math.min(xMax, Math.max(xMin, curX));
        const clampedY = Math.min(yMax, Math.max(yMin, curY));
        const pxEdge = mapX(clampedX);
        const pyEdge = mapY(clampedY);
        ctx.save();
        ctx.fillStyle = COLORS.warn;
        ctx.strokeStyle = "#0e1116";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pxEdge, pyEdge, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const note = lang === "zh"
          ? `当前工况超出相图 (${xLabel}=${curX.toFixed(2)}, ${yLabel.split(" ")[0]}=${curY.toFixed(1)})`
          : `Operating point outside map (${xLabel}=${curX.toFixed(2)}, ${yLabel.split(" ")[0]}=${curY.toFixed(1)})`;
        ctx.font = "600 9.5px 'JetBrains Mono', Consolas, monospace";
        const tw = ctx.measureText(note).width;
        const bx = padL + 6;
        const by = padT + ph - 22;
        ctx.fillStyle = "rgba(14, 17, 22, 0.90)";
        ctx.strokeStyle = COLORS.warn;
        ctx.lineWidth = 1;
        ctx.fillRect(bx, by, tw + 10, 17);
        ctx.strokeRect(bx, by, tw + 10, 17);
        ctx.fillStyle = COLORS.warn;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(note, bx + 5, by + 8.5);
        ctx.restore();
      }
    }

    // Hover tooltip
    if (hoverPt) {
      const msg = `${xLabel}=${hoverPt.x.toFixed(2)}, ${yLabel}=${hoverPt.y.toFixed(1)} | Re=${hoverPt.re >= 0 ? "+" : ""}${hoverPt.re.toFixed(1)} (${hoverPt.re > 0.05 ? "UNSTABLE" : "STABLE"})`;
      ctx.save();
      ctx.font = "600 10px 'JetBrains Mono', Consolas, monospace";
      const tw = ctx.measureText(msg).width;
      const bx = Math.min(padL + pw - tw - 14, Math.max(padL + 6, hoverPt.px + 10));
      const by = Math.max(padT + 6, hoverPt.py - 24);
      ctx.fillStyle = "rgba(7, 11, 17, 0.90)";
      ctx.strokeStyle = "#38bdf8";
      ctx.fillRect(bx, by, tw + 10, 18);
      ctx.strokeRect(bx, by, tw + 10, 18);
      ctx.fillStyle = "#f8fafc";
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(msg, bx + 5, by + 9);
      ctx.restore();
    }

    // Stale-recomputing indicator badge (keeps previous map visible during 150ms debounce)
    if (isStale) {
      const lbl = lang === "zh" ? "重算中..." : "Updating...";
      ctx.save();
      ctx.font = "600 10px 'JetBrains Mono', Consolas, monospace";
      const tw = ctx.measureText(lbl).width;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.strokeStyle = COLORS.warn;
      ctx.fillRect(padL + pw - tw - 16, padT + 6, tw + 10, 18);
      ctx.strokeRect(padL + pw - tw - 16, padT + 6, tw + 10, 18);
      ctx.fillStyle = COLORS.warn;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl, padL + pw - tw - 11, padT + 15);
      ctx.restore();
    }

    // Compact title & axis labels (never clips at 1280px)
    ctx.fillStyle = COLORS.text;
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    const mapTitle = lang === "zh"
      ? `稳定域相图：${xLabel} × ${yLabel} (最大实部 Re λ)`
      : `Stability Map: ${xLabel} × ${yLabel} (max Re λ)`;
    ctx.fillText(mapTitle, padL, 6);

    ctx.fillStyle = COLORS.textDim;
    ctx.font = "600 10px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "right"; ctx.textBaseline = "top";
    ctx.fillText(xLabel, padL + pw, padT + ph + 15);
  }

  global.LabCharts = {
    drawOscilloscope,
    drawPhasePortrait,
    drawPhasorDiagram,
    drawStabilityAnalyzer,
  };
})(typeof window !== "undefined" ? window : globalThis);
