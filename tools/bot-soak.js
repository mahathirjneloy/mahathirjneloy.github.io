/**
 * tools/bot-soak.js
 * Runs 10 minutes of game time (36,000 frames = 72,000 substeps) in EACH of the 10 worlds
 * across variants (Day, Night shift, Ion storm), using exact CONFIG, PHYSICS, RNG, OBSTACLES,
 * and the exact spawner spacing rules from js/game.js.
 */
'use strict';

const CONFIG = require('../js/config.js');
const RNG = require('../js/rng.js');
const PHYSICS = require('../js/physics.js');
const OBSTACLES = require('../js/obstacles.js');

const G = CONFIG.world.G;
const PX = CONFIG.world.PX;
const STEP = CONFIG.world.STEP;
const W = 900;

function simulateWorldSoak(worldIdx, varId, minutes) {
  const seed = `soak-w${worldIdx}-v${varId}`;
  const rng = RNG.createRng(seed);
  const totalSteps = (minutes * 60 * 60) / STEP;

  let py = G, vy = 0, jt = 0, air = false, boosted = false;
  let superSt = 'ready', superCd = 0;
  let sp = CONFIG.speed.base, rt = 0, scroll = 0, time = 0, lv = Math.max(1, worldIdx + 1 + varId * 10);
  let ob = [], gaps = [], recentIds = [], extraDelay = 20, lastTallSec = -99, lastPitPlans = 99, pendingPlan = null;
  let deaths = 0, boosts = 0, gapsCleared = 0, obstaclesCleared = 0;
  const deathLog = [];

  const singleReach = s => PHYSICS.T_FULL * s * CONFIG.speed.slopeMin;
  function blocked3(hist) { return hist.length === 3 && hist[0] === hist[1] && hist[1] === hist[2] ? hist[0] : null; }
  function pushId(id) { recentIds.push(id); if (recentIds.length > 3) recentIds.shift(); }

  function planNext() {
    const d = Math.min(lv, 12);
    const forbid = blocked3(recentIds), lastR = recentIds[recentIds.length - 1];
    const unlockedTall = OBSTACLES.TALL_IDS.filter(id => OBSTACLES.HAZ.find(h => h.id === id).lv <= d && id !== lastR);
    let pickId = null;
    if (lastPitPlans >= 1 && d >= 2 && rng() < 0.18) pickId = 'pit';
    else if (unlockedTall.length && (rt - lastTallSec) >= 2.85 && rng() < 0.16) pickId = RNG.pick(rng, unlockedTall);

    if (pickId === 'pit') {
      const reach = singleReach(sp);
      const pw = Math.round(Math.max(CONFIG.spawner.pitMinW, Math.min(W * 0.38, reach * (0.44 + rng() * 0.14))));
      return { kind: 'pit', pits: [{ dx: 0, w: pw }], items: [], maxVx: 0, firstTup: 0, spanW: pw, extraTicks: (0.4 + rng() * 0.3) * 60 };
    }
    if (!pickId) {
      const av = OBSTACLES.HAZ.filter(h => h.lv <= d && h.id !== 'pit' && !OBSTACLES.TALL_IDS.includes(h.id) && h.id !== forbid);
      pickId = RNG.pick(rng, av).id;
    }
    const o = OBSTACLES.createObstacle(pickId, 0, rng, worldIdx, d);
    const reg = OBSTACLES.REGISTRY[pickId];
    const kind = reg.tall ? 'tall' : (reg.cls === 'AERIAL' ? 'aerial' : 'jump');
    return {
      kind,
      pits: [],
      items: [o],
      maxVx: o.vx || 0,
      firstTup: kind === 'tall' ? PHYSICS.tUpForSuper(o.h) : (kind === 'jump' ? PHYSICS.tUpFor(o.h) : 0),
      spanW: o.w,
      extraTicks: (0.25 + rng() * 0.35) * 60
    };
  }

  function readyToSpawn(plan) {
    const spPeak = Math.max(sp, CONFIG.speed.base * CONFIG.speedMult(rt + 1.8));
    const reactTicks = Math.max(12, CONFIG.spawner.reactSec * 60);
    const spawnX = plan.kind === 'pit' ? W + 60 : W + 20;
    const arrFrontMin = (spawnX + 6 - (PX + 9)) / (spPeak * CONFIG.speed.slopeMax + plan.maxVx);
    const runwayPx = Math.max(CONFIG.spawner.pitRunwayMin, CONFIG.spawner.pitRunwaySp * spPeak);
    const runwayTicks = runwayPx / (spPeak * CONFIG.speed.slopeMax);
    let maxNeed = 0, rightMost = -999, tallLandSec = 0;

    for (const a of ob) {
      if (a.x + a.w > rightMost) rightMost = a.x + a.w;
      const aClearMax = Math.max(0, (a.x + a.w - (PX - 9)) / (sp * CONFIG.speed.slopeMin + (a.vx || 0)));
      let afterClear = 0;
      if (a.groupKind === 'jump') {
        afterClear = Math.max(0, PHYSICS.T_FULL - a.groupFirstTup - (a.w + 18) / (spPeak * CONFIG.speed.slopeMax + (a.vx || 0)));
      } else if (a.groupKind === 'tall') {
        afterClear = Math.max(0, PHYSICS.T_FULL_SUPER - a.groupFirstTup - (a.w + 18) / (spPeak * CONFIG.speed.slopeMax + (a.vx || 0)));
        tallLandSec = Math.max(tallLandSec, aClearMax / 60 + afterClear / 60 + 0.55);
      }
      let preNext = plan.firstTup;
      if (plan.kind === 'aerial' && (a.groupKind === 'jump' || a.groupKind === 'tall')) afterClear += 10;
      if (plan.kind === 'pit') preNext += runwayTicks + 12;
      const need = aClearMax + afterClear + reactTicks + preNext;
      if (need > maxNeed) maxNeed = need;
    }

    for (const gp of gaps) {
      const gx = gp.wx - scroll, ge = gx + gp.w;
      if (ge > rightMost) rightMost = ge;
      if (spawnX < ge + runwayPx) return false;
      const gClearMax = Math.max(0, (ge - (PX - 6)) / (sp * CONFIG.speed.slopeMin));
      const crossMin = (gp.w + 12) / (spPeak * CONFIG.speed.slopeMax);
      const remAir = Math.max(10, PHYSICS.T_FULL - crossMin * 0.65);
      const need = gClearMax + remAir + reactTicks + Math.max(18, runwayTicks * 0.55) + plan.firstTup;
      if (need > maxNeed) maxNeed = need;
    }

    if (plan.kind === 'tall') {
      const arrSec = arrFrontMin / 60;
      const superIn = superSt === 'ready' ? 0 : (superSt === 'recharge' ? superCd : 1.1);
      const waitReady = Math.max(superIn, tallLandSec);
      if (waitReady > 0 && arrSec < waitReady + plan.firstTup / 60 + 0.08) return false;
    }

    if (air && py < G) {
      const g = CONFIG.physics.baseGravity * CONFIG.physics.fallGravMul;
      const airLand = (-vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, G - py)))) / g;
      const minFromAir = airLand + reactTicks + plan.firstTup + (plan.kind === 'pit' ? runwayTicks : 0);
      if (minFromAir > maxNeed) maxNeed = minFromAir;
    }

    const clearBefore = plan.kind === 'pit' ? spawnX - runwayPx : W - 20;
    return arrFrontMin >= maxNeed && rightMost < clearBefore;
  }

  for (let s = 0; s < totalSteps; s++) {
    rt += STEP / 60;
    time += STEP;
    sp = Math.min(CONFIG.speed.base * CONFIG.speedMult(rt), 24);
    scroll += sp * STEP;

    if (superSt === 'recharge') {
      superCd -= STEP / 60;
      if (superCd <= 0) superSt = 'ready';
    }

    if (!pendingPlan) pendingPlan = planNext();
    if (extraDelay > 0) extraDelay -= STEP;
    if (extraDelay <= 0 && readyToSpawn(pendingPlan)) {
      if (pendingPlan.kind === 'pit') {
        gaps.push({ wx: scroll + W + 60, w: pendingPlan.pits[0].w, passed: false });
        pushId('pit'); lastPitPlans = 0;
      } else {
        const o = pendingPlan.items[0];
        o.x = W + 20; o.px0 = o.x;
        o.groupKind = pendingPlan.kind; o.groupFirstTup = pendingPlan.firstTup;
        ob.push(o); pushId(o.id);
        if (pendingPlan.kind === 'tall') lastTallSec = rt;
        lastPitPlans++;
      }
      extraDelay = pendingPlan.extraTicks;
      pendingPlan = null;
    }

    // Bot AI (matches upgraded js/game.js botStep)
    let nearG = null, gDist = 1e9;
    for (const gp of gaps) {
      const gx = gp.wx - scroll;
      if (gx + gp.w > PX - 6 && gx - (PX + 6) < gDist) { gDist = gx - (PX + 6); nearG = gp; }
    }
    let nearO = null, oDist = 1e9;
    for (const o of ob) {
      if (o.dead) continue;
      if (o.id === 'laser' && !o.beamActive) continue;
      if (o.id === 'piston' && o.pistonSafe) continue;
      const d = o.x - (PX + 9);
      if (o.x + o.w > PX - 9 && d < oDist) { oDist = d; nearO = o; }
    }

    let holdJump = false;
    if (!air) {
      if (nearG && gDist <= Math.max(16, sp * 3.8)) {
        vy = CONFIG.physics.jumpVy; jt = 0; air = true; boosted = false; holdJump = true;
      } else if (nearO) {
        const reg = OBSTACLES.REGISTRY[nearO.id];
        if (reg && reg.cls !== 'AERIAL') {
          const vMax = sp + (nearO.vx || 0), tArr = oDist / vMax;
          const needT = reg.tall ? PHYSICS.tUpForSuper(nearO.h) + 5 : PHYSICS.tUpFor(nearO.h) + 4.5;
          if (tArr <= needT) {
            vy = CONFIG.physics.jumpVy; jt = 0; air = true; boosted = false; holdJump = true;
          }
        }
      }
    } else {
      if (nearO && vy < 0 && nearO.x + nearO.w > PX - 14) holdJump = true;
      if (nearG && vy < 0 && (nearG.wx - scroll + nearG.w) > PX - 12) holdJump = true;
      if (!boosted && superSt === 'ready' && jt >= CONFIG.physics.boostDebounceFrames && nearO && OBSTACLES.REGISTRY[nearO.id].tall) {
        const vMax = sp + (nearO.vx || 0);
        if (oDist / vMax <= PHYSICS.tUpForSuper(nearO.h) + 6 && nearO.x + nearO.w > PX - 8) {
          vy = PHYSICS.computeBoostVy(G - py, STEP);
          boosted = true; superSt = 'active'; boosts++; holdJump = true;
        }
      }
    }

    const prevY = py;
    jt += STEP;
    const g = PHYSICS.stepGravity(vy, jt, holdJump, false, false);
    vy = Math.min(CONFIG.physics.maxFallVy, vy + g * STEP);
    py += vy * STEP;

    if (py >= G) {
      const inPit = gaps.some(gp => {
        const gx = gp.wx - scroll;
        return PX - 6 >= gx && PX + 6 <= gx + gp.w;
      });
      if (inPit) {
        deaths++;
        deathLog.push({ t: Math.round(rt), cause: 'pit', sp: sp.toFixed(1) });
        py = G; vy = 0; air = false; boosted = false; gaps = [];
      } else {
        if (air && boosted) { superSt = 'recharge'; superCd = 0.55; }
        py = G; vy = 0; air = false; boosted = false;
      }
    } else {
      air = true;
    }

    for (const o of ob) {
      OBSTACLES.updateObstacle(o, STEP, { mv: sp, sp, time, qlv: 2, onScreen: false });
      const dx = Math.abs(o.x - o.px0), dy = Math.abs(py - prevY);
      const slices = Math.max(1, Math.ceil(Math.max(dx, dy) / 4));
      let hit = false;
      for (let sl = 1; sl <= slices; sl++) {
        const f = sl / slices;
        if (OBSTACLES.hitAt(o, o.px0 + (o.x - o.px0) * f, prevY + (py - prevY) * f)) { hit = true; break; }
      }
      if (hit) {
        deaths++;
        deathLog.push({ t: Math.round(rt), cause: o.id, sp: sp.toFixed(1) });
        o.dead = true;
      }
      if (!o.dead && !o.passed && o.x + o.w < PX - 9) { o.passed = true; obstaclesCleared++; }
    }
    for (const gp of gaps) {
      if (!gp.passed && gp.wx - scroll + gp.w < PX - 6) { gp.passed = true; gapsCleared++; }
    }
    ob = ob.filter(o => !o.dead && o.x + o.w > -20);
    gaps = gaps.filter(gp => gp.wx + gp.w - scroll > -100);
  }

  const causeCounts = {};
  for (const d of deathLog) causeCounts[d.cause] = (causeCounts[d.cause] || 0) + 1;
  return {
    world: CONFIG.worlds.names[worldIdx],
    variant: CONFIG.worlds.variants[varId] || 'Day',
    obstaclesCleared,
    gapsCleared,
    boosts,
    deaths,
    causeCounts,
    sampleDeaths: deathLog.slice(0, 5)
  };
}

console.log('=== 10-WORLD x 3-VARIANT BOT SOAK (10 MIN GAME TIME EACH = 300 MIN TOTAL) ===');
let totalDeaths = 0;
const results = [];
for (let w = 0; w < 10; w++) {
  for (let v = 0; v < 3; v++) {
    const res = simulateWorldSoak(w, v, 10);
    totalDeaths += res.deaths;
    results.push(res);
    console.log(`${res.world.padEnd(15)} ${res.variant.padEnd(12)} | Cleared: ${String(res.obstaclesCleared).padEnd(5)} Gaps: ${String(res.gapsCleared).padEnd(4)} Boosts: ${String(res.boosts).padEnd(4)} Deaths: ${res.deaths}`);
  }
}
console.log(`TOTAL SOAK DEATHS ACROSS 300 MIN: ${totalDeaths}`);
if (totalDeaths > 0) console.log('Death samples:', JSON.stringify(results.filter(r => r.deaths > 0).slice(0, 3).map(r => ({ w: r.world, v: r.variant, causes: r.causeCounts, sample: r.sampleDeaths })), null, 2));
