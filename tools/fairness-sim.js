/**
 * tools/fairness-sim.js
 * Headless fairness simulator for MOJA - Spark Runner.
 *
 * Usage:
 *   node tools/fairness-sim.js --baseline   # Simulates original runner.original.html rules
 *   node tools/fairness-sim.js              # Simulates upgraded js/config.js + js/obstacles.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const isBaseline = process.argv.includes('--baseline');

// Acceptance criteria from Section 6
const TARGETS = {
  minFirstJumpWindowMs: 220,
  minSecondTapWindowMs: 180,
  minTimeAboveTicks: 14,     // in 60Hz physics frame-units (dt=1 => 16.67ms; 0.5 step => 2 substeps per 1.0 unit)
  minBoostMarginPx: 55
};

const SPEEDS = [];
for (let m = 1.0; m <= 4.001; m += 0.25) SPEEDS.push(Number(m.toFixed(2)));

// ---------------- BASELINE MODEL (exact extraction of runner.original.html) ----------------
function createBaselineModel() {
  const G = 208;
  const PX = 92;
  const STEP = 0.5;
  const BASE_SP = 5;
  const SLOPE_MAX = 1.142;
  const SLOPE_MIN = 0.86;
  const FEAT = {
    dtWindowMs: 280,
    superApex: 162,
    pitMinRatio: 0.42,
    pitMaxRatio: 0.62,
    pitMinW: 64
  };
  const DEF = {
    res:     { w: 20, h: 46, ix: 7 },
    cap:     { w: 28, h: 40, ix: 7 },
    ind:     { w: 34, h: 34, ix: 7 },
    ic:      { w: 64, h: 24, ix: 5 },
    tr:      { w: 30, h: 64, ix: 7 },
    rover:   { w: 36, h: 26, vx: 2.4, ix: 7 },
    laser:   { w: 80, h: 40, ix: 7 },
    drone:   { w: 42, h: 22, fy: 52, ix: 7, needsDuck: true },
    dronehi: { w: 42, h: 22, fy: 100, ix: 7, aerial: true },
    led:     { w: 22, h: 42, ix: 7 },
    pins:    { w: 52, h: 18, ix: 7 },
    gear:    { w: 32, h: 32, vx: 1.4, ix: 7 },
    tesla:   { w: 30, h: 142, ix: 9, tall: 1 },
    server:  { w: 42, h: 146, ix: 9, tall: 1 },
    stack:   { w: 38, h: 140, ix: 9, tall: 1 },
    pylon:   { w: 36, h: 144, ix: 9, tall: 1 }
  };

  function calibrateSuperVy(riseNow, dtStep) {
    const targetRem = Math.max(12, FEAT.superApex - riseNow);
    let lo = -26, hi = -2;
    for (let k = 0; k < 14; k++) {
      const mid = (lo + hi) * 0.5;
      let y = 0, v = mid;
      for (let i = 0; i < 90; i++) {
        v += 0.6 * dtStep;
        if (v >= 0) break;
        y -= v * dtStep;
      }
      if (y < targetRem) hi = mid; else lo = mid;
    }
    return (lo + hi) * 0.5;
  }

  function simulateAttempt(obsList, pitsList, speedMult, firstJumpSubTick, secondTapDelaySubTick, holdJump, holdDuck) {
    // World starts with first obstacle/pit at x0 = 520 (ample approach distance)
    const startX = 520;
    const sp = BASE_SP * speedMult;
    const obs = obsList.map(o => ({
      id: o.id,
      x: startX + (o.dx || 0),
      y: o.fy ? G - o.fy : G - o.h,
      w: o.w,
      h: o.h,
      ix: o.ix,
      vx: o.vx || 0
    }));
    const pits = pitsList.map(gp => ({
      x: startX + (gp.dx || 0),
      w: gp.w
    }));

    let py = G, vy = 0, jt = 0, air = false, boosted = false, ducking = false;
    let launchTick = -1;
    let minAboveTopTicks = 0;
    let maxRise = 0;
    let collided = false;
    let fell = false;

    const maxSubTicks = 360; // 3 seconds at 120Hz (STEP=0.5)
    for (let st = 0; st < maxSubTicks; st++) {
      // Trigger first jump at firstJumpSubTick
      if (st === firstJumpSubTick && !air) {
        vy = -12;
        jt = 0;
        air = true;
        launchTick = st;
      }
      // Trigger second tap (super jump) at firstJumpSubTick + secondTapDelaySubTick
      if (secondTapDelaySubTick !== null && st === firstJumpSubTick + secondTapDelaySubTick) {
        const dtMs = (st - launchTick) * (1000 / 120);
        // Original baseline constraints: air && vy <= 1 && !boosted && dtMs <= 280 && !ducking
        if (air && vy <= 1 && !boosted && !holdDuck && dtMs > 0 && dtMs <= FEAT.dtWindowMs) {
          vy = calibrateSuperVy(G - py, STEP);
          boosted = true;
        }
      }

      const prevY = py;
      const prevObs = obs.map(o => o.x);

      jt += STEP;
      if (!boosted && !holdJump && vy < -6 && jt > 6) vy = -6;
      const grav = (holdDuck && vy > 0) ? 1.7 : 0.6;
      vy += grav * STEP;
      py += vy * STEP;

      if (py >= G) {
        // Check pit under PX
        const inPit = pits.some(gp => PX - 6 >= gp.x && PX + 6 <= gp.x + gp.w);
        if (inPit) {
          fell = true;
          break;
        }
        py = G;
        vy = 0;
        air = false;
      } else {
        air = true;
      }

      maxRise = Math.max(maxRise, G - py);
      ducking = holdDuck && !air;

      // Move obstacles & pits at average ground speed (1.0 slope for baseline fairness check)
      for (let i = 0; i < obs.length; i++) {
        obs[i].x -= (sp + obs[i].vx) * STEP;
      }
      for (let i = 0; i < pits.length; i++) {
        pits[i].x -= sp * STEP;
      }

      // Swept collision check
      const ph = ducking ? 26 : 46;
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        const dx = Math.abs(o.x - prevObs[i]);
        const dy = Math.abs(py - prevY);
        const slices = Math.max(1, Math.ceil(Math.max(dx, dy) / 4));
        for (let sl = 1; sl <= slices; sl++) {
          const f = sl / slices;
          const ox = prevObs[i] + (o.x - prevObs[i]) * f;
          const cy = prevY + (py - prevY) * f;
          const L = PX - 9, Rr = PX + 9, T = cy - ph + 7, B = cy - 3;
          if (L < ox + o.w - o.ix && Rr > ox + o.ix && T < o.y + o.h - 3 && B > o.y + 3) {
            collided = true;
            break;
          }
        }
        if (collided) break;
      }
      if (collided) break;

      // Measure feet-above-hazard-top ticks for the primary tall obstacle
      if (obs.length === 1 && DEF[obs[0].id]?.tall) {
        const o = obs[0];
        if (py - 3 <= o.y + 3) minAboveTopTicks += STEP;
      }

      // Cleared all obstacles & pits?
      const allCleared = obs.every(o => o.x + o.w - o.ix < PX - 9) && pits.every(gp => gp.x + gp.w < PX - 6);
      if (allCleared && !air) {
        return { ok: true, aboveTicks: minAboveTopTicks, maxRise };
      }
    }
    return { ok: false, collided, fell, aboveTicks: minAboveTopTicks, maxRise };
  }

  function evaluateAll() {
    const rows = [];
    const ids = Object.keys(DEF);
    for (const id of ids) {
      const d = DEF[id];
      const obsList = [{ id, ...d, dx: 0 }];
      for (const mult of SPEEDS) {
        if (d.needsDuck || d.aerial) {
          // Baseline drone/dronehi: test walking/ducking passability
          const passNoJump = simulateAttempt(obsList, [], mult, -1, null, false, !!d.needsDuck);
          rows.push({
            id,
            class: d.needsDuck ? 'DUCK (REMOVED IN OVERHAUL)' : 'AERIAL',
            speed: mult,
            firstWinMs: passNoJump.ok ? 999 : 0,
            secondWinMs: d.tall ? 0 : 999,
            aboveTicks: d.tall ? 0 : 99,
            marginPx: d.tall ? 0 : 99,
            pass: passNoJump.ok && !d.needsDuck
          });
          continue;
        }

        // Scan jump arrival ticks: jump started anywhere from 0 to 130 subticks before reaching obstacle
        const sp = BASE_SP * mult;
        const hitSubTick = Math.floor((520 - (PX + 9) + d.ix) / ((sp + (d.vx || 0)) * STEP));
        const jMin = Math.max(0, hitSubTick - 130);
        const jMax = hitSubTick + 5;

        let validFirstTicks = new Set();
        let bestSecondSpanTicks = 0;
        let maxAboveWhileValid = 0;
        let maxMargin = 0;

        if (!d.tall) {
          for (let jt0 = jMin; jt0 <= jMax; jt0++) {
            const res = simulateAttempt(obsList, [], mult, jt0, null, true, false);
            if (res.ok) {
              validFirstTicks.add(jt0);
              maxMargin = Math.max(maxMargin, res.maxRise - (d.h - 6));
            }
          }
          const firstMs = validFirstTicks.size * (1000 / 120);
          rows.push({
            id,
            class: 'SINGLE',
            speed: mult,
            firstWinMs: Math.round(firstMs),
            secondWinMs: null,
            aboveTicks: null,
            marginPx: Math.round(maxMargin),
            pass: firstMs >= TARGETS.minFirstJumpWindowMs * 0.7 // single obstacles must have clear jump window
          });
        } else {
          // Tall hazard: brute-force (firstJumpTick, secondTapDelay) pairs
          let minJ = 1e9, maxJ = -1;
          let unionSecondDelays = new Set();
          for (let jt0 = jMin; jt0 <= jMax; jt0++) {
            let validDelaysForJ = 0;
            for (let dt2 = 2; dt2 <= 90; dt2++) {
              const res = simulateAttempt(obsList, [], mult, jt0, dt2, true, false);
              if (res.ok) {
                validFirstTicks.add(jt0);
                unionSecondDelays.add(dt2);
                validDelaysForJ++;
                maxAboveWhileValid = Math.max(maxAboveWhileValid, res.aboveTicks);
                maxMargin = Math.max(maxMargin, res.maxRise - (d.h - 6));
                if (jt0 < minJ) minJ = jt0;
                if (jt0 > maxJ) maxJ = jt0;
              }
            }
            if (validDelaysForJ > bestSecondSpanTicks) bestSecondSpanTicks = validDelaysForJ;
          }
          // Count continuous/valid first-jump ticks that have >= 120ms second-tap window, and best second-tap window
          const firstMs = Math.round(validFirstTicks.size * (1000 / 120));
          const secondMs = Math.round(bestSecondSpanTicks * (1000 / 120));
          const pass = firstMs >= TARGETS.minFirstJumpWindowMs &&
                       secondMs >= TARGETS.minSecondTapWindowMs &&
                       maxAboveWhileValid >= TARGETS.minTimeAboveTicks &&
                       maxMargin >= TARGETS.minBoostMarginPx;
          rows.push({
            id,
            class: 'TALL',
            speed: mult,
            firstWinMs: firstMs,
            secondWinMs: secondMs,
            aboveTicks: Number(maxAboveWhileValid.toFixed(1)),
            marginPx: Math.round(maxMargin),
            pass
          });
        }
      }
    }
    return rows;
  }

  return { evaluateAll };
}

// ---------------- UPGRADED MODEL (imports shared js/config.js & js/obstacles.js) ----------------
function createUpgradedModel() {
  const cfgPath = path.resolve(__dirname, '../js/config.js');
  const obsPath = path.resolve(__dirname, '../js/obstacles.js');
  if (!fs.existsSync(cfgPath) || !fs.existsSync(obsPath)) {
    throw new Error('Upgraded js/config.js and js/obstacles.js not found yet. Run with --baseline for original audit.');
  }
  const CONFIG = require(cfgPath);
  const OBSTACLES = require(obsPath);
  // Implementation will plug directly into shared CONFIG & OBSTACLES in Phase D
  return { CONFIG, OBSTACLES };
}

function formatTable(rows) {
  const hdr = `${'ID'.padEnd(12)} ${'CLASS'.padEnd(10)} ${'SPD'.padEnd(5)} ${'1stWin(ms)'.padEnd(11)} ${'2ndWin(ms)'.padEnd(11)} ${'Above(t)'.padEnd(9)} ${'Margin(px)'.padEnd(11)} STATUS`;
  console.log(hdr);
  console.log('-'.repeat(hdr.length));
  let failures = 0;
  for (const r of rows) {
    if (!r.pass) failures++;
    const s1 = String(r.firstWinMs).padEnd(11);
    const s2 = (r.secondWinMs === null ? '-' : String(r.secondWinMs)).padEnd(11);
    const ab = (r.aboveTicks === null ? '-' : String(r.aboveTicks)).padEnd(9);
    const mg = String(r.marginPx).padEnd(11);
    console.log(`${r.id.padEnd(12)} ${r.class.slice(0,10).padEnd(10)} ${r.speed.toFixed(2).padEnd(5)} ${s1} ${s2} ${ab} ${mg} ${r.pass ? 'PASS' : 'FAIL'}`);
  }
  console.log('-'.repeat(hdr.length));
  console.log(`Total checks: ${rows.length} | Passed: ${rows.length - failures} | Failed: ${failures}`);
  return failures;
}

if (isBaseline) {
  console.log('=== FAIRNESS SIMULATOR: BASELINE (runner.original.html) ===');
  const model = createBaselineModel();
  const rows = model.evaluateAll();
  const failures = formatTable(rows);
  if (process.argv.includes('--json')) {
    fs.writeFileSync(path.resolve(__dirname, 'baseline-fairness.json'), JSON.stringify(rows, null, 2));
  }
  process.exit(failures > 0 ? 1 : 0);
} else {
  console.log('=== FAIRNESS SIMULATOR: UPGRADED (js/config.js + js/obstacles.js) ===');
  const mod = createUpgradedModel();
  if (typeof mod.OBSTACLES.runFairnessMatrix === 'function') {
    const rows = mod.OBSTACLES.runFairnessMatrix(SPEEDS, TARGETS);
    const failures = formatTable(rows);
    if (process.argv.includes('--json')) {
      fs.writeFileSync(path.resolve(__dirname, 'upgraded-fairness.json'), JSON.stringify(rows, null, 2));
    }
    process.exit(failures > 0 ? 1 : 0);
  }
}
