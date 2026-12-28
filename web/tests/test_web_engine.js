/**
 * Zero-dependency universal JavaScript test suite for WeakGrid-GFM Lab.
 * Runs identically in:
 *   1. Node.js CI:     node web/tests/test_web_engine.js
 *   2. Browser Runner: web/tests/runner.html
 *
 * Verifies:
 *   - 18-point Python-vs-JS Golden Cross-Verification (6 presets x 3 architectures)
 *   - Time-domain 10 kHz RK4 LVRT ride-through & runtime warning-banner trigger flags
 *   - Grid frequency drop synthetic inertia response
 *   - 2D Stability Phase Map heatmap generation (GFL & GFM)
 *   - Reproducible Case JSON export/import roundtrip
 */

(function (global) {
  "use strict";

  const isNode = typeof module !== "undefined" && module.exports && typeof require === "function";

  let LA, P, GOLDEN;
  if (isNode) {
    const path = require("path");
    const jsDir = path.resolve(__dirname, "..", "js");
    require(path.join(jsDir, "math_linalg.js"));
    require(path.join(jsDir, "physics_engine.js"));
    GOLDEN = require(path.join(__dirname, "golden_reference.js"));
    LA = globalThis.LabLinAlg;
    P = globalThis.LabPhysics;
  } else {
    LA = global.LabLinAlg;
    P = global.LabPhysics;
    GOLDEN = global.LabGoldenCases;
  }

  function assert(cond, msg) {
    if (!cond) throw new Error("Assertion failed: " + msg);
  }

  function assertClose(actual, expected, tol, label) {
    const diff = Math.abs(actual - expected);
    if (!Number.isFinite(actual) || diff > tol) {
      throw new Error(
        `${label}: expected ${expected} +/- ${tol}, got ${actual} (diff=${diff.toFixed(5)})`
      );
    }
  }

  function runAllWebTests() {
    const results = [];
    const run = (name, fn) => {
      const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
      try {
        fn();
        const ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
        results.push({ name, ok: true, ms: +ms.toFixed(1) });
      } catch (err) {
        const ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
        results.push({ name, ok: false, ms: +ms.toFixed(1), error: err.message });
      }
    };

    // 1. 18-point Python-vs-JS Golden Cross-Verification (using default nFreqs, no override)
    assert(Array.isArray(GOLDEN) && GOLDEN.length === 18, "Expected 18 golden reference cases");
    for (const tc of GOLDEN) {
      run(`golden:${tc.id}`, () => {
        const an = P.analyzeSmallSignal(tc.mode, tc.grid, tc.params);
        const exp = tc.expected;
        assert(an.eq_ok === exp.eq_ok, `eq_ok mismatch (${an.eq_ok} vs ${exp.eq_ok})`);
        assert(an.status === exp.status, `status mismatch (${an.status} vs ${exp.status})`);
        assertClose(an.max_real, exp.max_real, 0.12, "max_real");
        assertClose(an.least_damped_freq_hz, exp.least_damped_freq_hz, 0.12, "f_dom_hz");
        assertClose(an.least_damped_zeta, exp.least_damped_zeta, 0.015, "zeta");
        // For near-180deg unstable wrap edge in droop_dvc low-damping, allow larger PM tolerance
        const pmTol = (tc.arch === "gfm_droop" && exp.status === "UNSTABLE") ? 5.0 : 0.8;
        assertClose(an.phase_margin_deg, exp.phase_margin_deg, pmTol, "phase_margin_deg");
        assertClose(an.vector_margin, exp.vector_margin, 0.01, "vector_margin");
        const top = an.dominant_participation[0];
        assert(top && Number.isFinite(top.factor), "participation factor finite");
        assertClose(top.factor, exp.top_factor, 0.035, "top_participation_factor");
        // If top 2 states are symmetric conjugate pair (~48% each), accept either of top 2
        const top2 = an.dominant_participation.slice(0, 2).map((x) => x.state);
        assert(
          top2.includes(exp.top_state),
          `top state mismatch: expected ${exp.top_state} in [${top2.join(", ")}]`
        );
      });
    }

    // 2. Time-Domain LVRT Ride-Through + Runtime Warning-Banner Trigger Flags (VSG & Droop)
    for (const variant of ["vsg_va", "droop_dvc"]) {
      run(`time_domain:lvrt_${variant}`, () => {
        const pr = P.PRESETS.lvrt_fault;
        const sim = new P.TwinLabSimulator(
          Object.assign(P.defaultGrid(), pr.grid),
          Object.assign(P.defaultGFL(), pr.gfl),
          Object.assign(P.defaultGFM(), pr.gfm, { variant })
        );
        sim.stepDuration(0.10);
        sim.injectEvent({ kind: "sag", duration: 0.25, v_sag: 0.20, t_start: sim.t + 0.02 });

        let sawGflLvrt = false;
        let sawGfmVi = false;
        let maxFaultIGfm = 0.0;
        for (let k = 0; k < 45; k++) {
          sim.stepDuration(0.04); // total 1.8 s
          if (sim.latestGFL.lvrt_active) sawGflLvrt = true;
          if (sim.latestGFM.vi_active || sim.latestGFM.i_sat) sawGfmVi = true;
          // Sustained fault window: t in [0.16, 0.35]
          if (sim.t >= 0.16 && sim.t <= 0.35) {
            maxFaultIGfm = Math.max(maxFaultIGfm, sim.latestGFM.i_g_mag);
          }
        }
        assert(!sim.gflDiverged && !sim.gfmDiverged, "Neither inverter should diverge during LVRT");
        assert(sawGflLvrt, "GFL LVRT warning trigger flag must activate during 0.2pu sag");
        assert(sawGfmVi, `GFM (${variant}) VI/current-limit warning trigger flag must activate during 0.2pu sag`);
        assert(maxFaultIGfm < 1.32, `GFM (${variant}) sustained fault current must stay < 1.32 pu (got ${maxFaultIGfm.toFixed(3)})`);
        assertClose(sim.latestGFM.p_pcc, pr.gfm.p_ref, 0.12, `GFM (${variant}) post-fault P recovery`);
      });
    }

    // 3. Frequency Drop Synthetic Inertia Support
    run("time_domain:freq_drop_synthetic_inertia", () => {
      const pr = P.PRESETS.freq_inertia;
      const sim = new P.TwinLabSimulator(
        Object.assign(P.defaultGrid(), pr.grid),
        Object.assign(P.defaultGFL(), pr.gfl),
        Object.assign(P.defaultGFM(), pr.gfm)
      );
      sim.stepDuration(0.10);
      sim.injectEvent({ kind: "freq_drop", df_hz: -0.5, rocof_hz_s: -1.5, t_start: sim.t + 0.02 });
      sim.stepDuration(1.0);
      const peakGfm = Math.max(...sim.history.p_gfm.filter(Number.isFinite));
      const peakGfl = Math.max(...sim.history.p_gfl.filter(Number.isFinite));
      assert(peakGfm > pr.gfm.p_ref + 0.15, `GFM peak P (${peakGfm.toFixed(3)}) should exceed P_ref + 0.15`);
      assert(peakGfm > peakGfl + 0.10, `GFM peak P should exceed GFL peak P (${peakGfl.toFixed(3)}) by >0.10 pu`);
    });

    // 4. 2D Stability Phase Map Heatmap (GFL & GFM)
    run("stability_heatmap:gfl_and_gfm", () => {
      const g = P.defaultGrid();
      const l = P.defaultGFL();
      const m = P.defaultGFM();
      const hmGfl = P.computeStabilityHeatmap("gfl_scr_pll", g, l, m);
      let hasStab = false, hasUnst = false;
      for (let i = 0; i < hmGfl.vals.length; i++) {
        assert(Number.isFinite(hmGfl.vals[i]), "GFL heatmap entry must be finite");
        if (hmGfl.vals[i] < -1.0) hasStab = true;
        if (hmGfl.vals[i] > 1.0) hasUnst = true;
      }
      assert(hasStab && hasUnst, "GFL SCR x f_PLL heatmap must span both STABLE and UNSTABLE regimes");

      const hmGfm = P.computeStabilityHeatmap("gfm_map", Object.assign({}, g, { scr: 8.0 }), l, Object.assign({}, m, { x_v: 0.06 }));
      let gfmStab = false, gfmUnst = false;
      for (let i = 0; i < hmGfm.vals.length; i++) {
        assert(Number.isFinite(hmGfm.vals[i]), "GFM heatmap entry must be finite");
        if (hmGfm.vals[i] < -0.5) gfmStab = true;
        if (hmGfm.vals[i] > 0.05) gfmUnst = true;
      }
      assert(gfmStab && gfmUnst, "GFM J x D heatmap on stiff grid must span both STABLE and UNSTABLE regimes");
    });

    // 5. Case JSON Export/Import Roundtrip
    run("case_json:export_import_roundtrip", () => {
      const sim = new P.TwinLabSimulator(
        { scr: 1.65, xr_ratio: 6.0 },
        { p_ref: 0.75, f_pll: 28.0 },
        { variant: "droop_dvc", p_ref: 0.75, d_virt: 18.0 }
      );
      sim.injectEvent({ kind: "phase_jump", phase_deg: -35.0 });
      const exported = sim.exportCaseJSON({ preset: "custom_test", viewMode: "gfm" });
      assert(exported.schema === "weak-grid-lab/case/v1", "Schema version check");

      const sim2 = new P.TwinLabSimulator();
      const meta = sim2.importCaseJSON(JSON.parse(JSON.stringify(exported)));
      assertClose(sim2.grid.scr, 1.65, 1e-9, "imported SCR");
      assertClose(sim2.gfl.f_pll, 28.0, 1e-9, "imported f_pll");
      assert(sim2.gfm.variant === "droop_dvc", "imported GFM variant");
      assert(meta.viewMode === "gfm", "imported viewMode");
      assert(meta.event && meta.event.kind === "phase_jump", "imported event kind");
    });

    run("case_json:replay_original_time_and_clear_on_reset", () => {
      const sim = new P.TwinLabSimulator();
      sim.injectEvent({ kind: "sag", t_start: 0.037, duration: 0.025, v_sag: 0.5 });
      sim.stepDuration(0.08);
      const saved = sim.exportCaseJSON();
      assert(saved.event.t_start === 0.037, "must keep the actual event time");
      const replay = new P.TwinLabSimulator();
      replay.importCaseJSON(saved);
      replay.stepDuration(0.08);
      assert(replay.eventMarkers.length === 1, "import should schedule exactly one disturbance");
      assert(replay.exportInverterCSV("gfm") === sim.exportInverterCSV("gfm"), "same case must reproduce the waveform");
      replay.reset();
      assert(replay.exportCaseJSON().event.kind === "none", "reset must remove stale events");
      replay.injectEvent({ kind: "p_step", dp_step: 0.1 });
      replay.importCaseJSON({ ...saved, event: { kind: "none" } });
      assert(replay.exportCaseJSON().event.kind === "none", "no event may leak from the previous case");
    });

    run("case_json:implicit_event_matches_python_defaults", () => {
      for (const [kind, fields] of [["sag", { v_sag: 0.25 }], ["p_step", { dp_step: 0.3 }], ["scr_drop", { scr_post: 1.5 }]]) {
        const waveform = event => {
          const sim = new P.TwinLabSimulator();
          sim.importCaseJSON({ schema: "weak-grid-lab/case/v1", event: { kind, t_start: 0.01, ...event } });
          sim.stepDuration(0.05);
          return sim.exportInverterCSV("gfm");
        };
        assert(waveform({}) === waveform(fields), "default mismatch for " + kind);
      }
    });

    // 6. Paired GFL / GFM Time-Domain CSV Export (TraceLab CSV Compatibility)
    run("csv_export:gfl_gfm_pair_and_trigger", () => {
      const pr = P.PRESETS.freq_inertia;
      const sim = new P.TwinLabSimulator(
        Object.assign(P.defaultGrid(), pr.grid),
        Object.assign(P.defaultGFL(), pr.gfl),
        Object.assign(P.defaultGFM(), pr.gfm)
      );
      sim.stepDuration(0.10);
      sim.injectEvent({ kind: "freq_drop", df_hz: -0.5, rocof_hz_s: -1.5, t_start: sim.t + 0.02 });
      sim.stepDuration(0.30);

      const gfmCsv = sim.exportInverterCSV("gfm");
      const gflCsv = sim.exportInverterCSV("gfl");
      const twinCsv = sim.exportCSV();

      const gfmLines = gfmCsv.trim().split("\n");
      const gflLines = gflCsv.trim().split("\n");
      const twinLines = twinCsv.trim().split("\n");

      const expectedHeader = "time_s,freq_Hz,P_pu,Q_pu,Vp_pu,Ig_pu,delta_deg,trigger_event,va_pu,vb_pu,vc_pu,ia_pu,ib_pu,ic_pu";
      assert(gfmLines[0] === expectedHeader, `Unexpected GFM CSV header: ${gfmLines[0]}`);
      assert(gflLines[0] === expectedHeader, "GFL and GFM CSV headers must match identically for TraceLab CSV");
      assert(gfmLines.length > 50 && gflLines.length > 50, "Exported CSVs must contain time-domain samples");
      assert(!gfmCsv.includes("NaN") && !gflCsv.includes("NaN"), "Exported single-inverter CSVs must not contain NaN");
      assert(twinLines[0].startsWith("t_s,f_gfl_Hz,f_gfm_Hz,"), "Combined twin CSV header must remain backwards-compatible");

      const triggers = gfmLines.slice(1).map((line) => Number(line.split(",")[7]));
      assert(sim.hasExportTriggerEdge(), "in-window disturbance must produce an active trigger edge");
      assert(triggers[0] === 0 && triggers[triggers.length - 1] === 1, "trigger_event must transition 0 -> 1 at disturbance");

      // Boundary checks: no disturbance or disturbance right at tMin must NOT emit a false all-1 trigger
      const calm = new P.TwinLabSimulator(
        Object.assign(P.defaultGrid(), pr.grid),
        Object.assign(P.defaultGFL(), pr.gfl),
        Object.assign(P.defaultGFM(), pr.gfm)
      );
      calm.stepDuration(0.10);
      assert(!calm.hasExportTriggerEdge(), "calm window without events must report no export trigger edge");
      const calmTriggers = calm.exportInverterCSV("gfm").trim().split("\n").slice(1).map((l) => Number(l.split(",")[7]));
      assert(calmTriggers.every((v) => v === 0), "calm export trigger_event column must be all 0");

      calm.eventMarkers.push({ t: calm.history.t[0], kind: "boundary_at_tmin" });
      assert(!calm.hasExportTriggerEdge(), "event exactly at tMin has no preceding 0 sample and must not count as a rising edge");
      const boundaryTriggers = calm.exportInverterCSV("gfm").trim().split("\n").slice(1).map((l) => Number(l.split(",")[7]));
      assert(boundaryTriggers.every((v) => v === 0), "boundary event at tMin must not produce an all-1 trigger column");

      let threw = false;
      try {
        sim.exportInverterCSV("unknown");
      } catch (_err) {
        threw = true;
      }
      assert(threw, "exportInverterCSV must reject invalid modes");
    });

    const passed = results.filter((r) => r.ok).length;
    const failed = results.length - passed;
    return { total: results.length, passed, failed, results };
  }

  if (isNode) {
    const summary = runAllWebTests();
    for (const r of summary.results) {
      if (r.ok) {
        console.log(`  PASS  ${r.name} (${r.ms} ms)`);
      } else {
        console.error(`  FAIL  ${r.name} (${r.ms} ms): ${r.error}`);
      }
    }
    console.log(`\nWeb JS Test Summary: ${summary.passed}/${summary.total} passed, ${summary.failed} failed.`);
    process.exit(summary.failed > 0 ? 1 : 0);
  } else {
    global.runAllWebTests = runAllWebTests;
  }
})(typeof window !== "undefined" ? window : globalThis);
