/**
 * js/game.js
 * Core game loop, fixed-timestep simulation, multi-pointer input manager,
 * seeded procedural spawner with difficulty director, bot, and ?debug=1 tools.
 */
(function (root) {
  'use strict';

  const CONFIG = root.RN.CONFIG;
  const RNG = root.RN.RNG;
  const PHYSICS = root.RN.PHYSICS;
  const OBSTACLES = root.RN.OBSTACLES;
  const WORLDS_MOD = root.RN.WORLDS;
  const AUDIO = root.RN.AUDIO;
  const RENDERER_MOD = root.RN.RENDERER;
  const UI_MOD = root.RN.UI;

  const $ = s => document.querySelector(s);
  const cv = $('#c');
  const c = cv.getContext('2d', { alpha: false });
  // Ensure zero expensive canvas shadowBlur allocations
  (() => {
    const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'shadowBlur');
    if (d && d.set && d.get) Object.defineProperty(c, 'shadowBlur', { get() { return d.get.call(c); }, set() { d.set.call(c, 0); }, configurable: true });
  })();

  const H = CONFIG.world.H, G = CONFIG.world.G, PX = CONFIG.world.PX, LVSEC = CONFIG.world.LVSEC;
  const STEP = CONFIG.world.STEP, TAU = CONFIG.world.TAU;

  const params = new URLSearchParams(location.search);
  const DEBUG = params.get('debug') === '1';
  const urlSeed = params.get('seed');

  let viewW = 800, viewH = 260, camW = 800, scale = 1, W = 800, VH = 260, oy = 0, pace = 1;
  let dpr = Math.min(window.devicePixelRatio || 1, 2), qlv = 0, ema = 16.7, baseMs = 16.7, cool = 120, recovCool = 240;
  let zoomCacheCool = 0, lastTargetW = 800, builtScale = 1;

  let debugWorld = null, debugVariant = 0, dbgHitbox = false, dbgBot = false, dbgFps = DEBUG, dbgTelemetry = DEBUG, dbgSlowMo = false;
  let dbgPickerIdx = 0;
  const ALL_OBS_IDS = Object.keys(OBSTACLES.REGISTRY);

  // World & visual state
  let st = 'idle'; // 'idle' | 'run' | 'paused' | 'over'
  let endT = 0, lv = 1, rt = 0, time = 0, scroll = 0, dist = 0, sp = CONFIG.speed.base, mv = CONFIG.speed.base, h0 = 0;
  let shake = 0, flash = 0, worldCard = null, toast = null, hue = 152, hueShown = -1;
  let bonus = 0, streak = 0, mult = 1, rival = null, passed = new Set(), pbFlag = false;
  let sparks = 0, coinFlushT = 0, statGaps = 0, statSuper = 0, lastBoltSlot = -1;
  let bgCur = 0, bgPrev = -1, bgFade = 1, fadeWipe = 0;
  let superSt = 'ready', superCd = 0, superFlash = 0, superFlashCol = '#ff4d6d';
  let spLinesT = 0, apexSlowT = 0, camKick = 0, chromT = 0, hitStopUntil = 0, deathSlowT = 0, fallAnimT = 0;
  let happyEyeT = 0, nearMissT = 0, lastStepW = 0, tutSuperShown = false, countdownT = 0, autoPaused = false, fsTransitionUntil = 0;
  let deathCause = 'hit', cacheFinal = 0, cacheNb = false;

  // Difficulty director & seeded RNG
  let runSeed = urlSeed || String((Math.random() * 999999) | 0);
  let rng = RNG.createRng(runSeed);
  const noise = RNG.createNoise('spark-curl');
  const curlTmp = { x: 0, y: 0 };
  const director = { closeCalls: 0, hits: 0, scale: 1.05 };

  // Collections (compacted in-place to eliminate per-frame .filter() GC!)
  let ob = [], pk = [], gaps = [], en = [], pops = [], rings = [], ghosts = [], pitDecals = [];
  let recentIds = [], lastTplId = '', pendingPlan = null, extraDelay = 20, lastSpawnMeta = null, lastPitPlans = 99, lastTallSec = -99;

  function compactInPlace(arr, keepFn) {
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      if (keepFn(arr[i])) arr[w++] = arr[i];
    }
    arr.length = w;
  }

  // Zero-GC particle ring buffer
  const PT_POOL = Array.from({ length: CONFIG.vfx.ptPoolMax }, () => ({
    on: false, x: 0, y: 0, px: 0, py: 0, rx: 0, ry: 0, vx: 0, vy: 0, l: 0, m: 1, s: 2, c: '#fff', sh: 'dot', rot: 0, rv: 0, g: 0.12, add: true, bounce: false
  }));
  let ptCursor = 0, ptCount = 0;
  function clearPtPool() { for (let i = 0; i < PT_POOL.length; i++) PT_POOL[i].on = false; ptCount = 0; }

  // Player state
  let p = {};
  const antennaChain = PHYSICS.createVerletChain(4, 3.2, 3, -45);

  // Terrain & Gap Helpers
  function rawHy(u) {
    if (u <= 520) return 0;
    return Math.min(1, (u - 520) / 400) * (-13 + 23 * (0.7 * Math.sin(u / 170) + 0.3 * Math.sin(u / 67 + 1.3)));
  }
  function hy(x) {
    const u = x + scroll - h0, wX = x + scroll;
    let k = 1;
    for (let i = 0; i < gaps.length; i++) {
      const gp = gaps[i];
      if (wX >= gp.wx - CONFIG.spawner.pitFlatPad && wX <= gp.wx + gp.w + CONFIG.spawner.pitFlatPad) {
        if (wX >= gp.wx && wX <= gp.wx + gp.w) return 0;
        const d = wX < gp.wx ? gp.wx - wX : wX - (gp.wx + gp.w);
        const t = Math.max(0, Math.min(1, d / CONFIG.spawner.pitFlatPad));
        k = Math.min(k, t * t * (3 - 2 * t));
      }
    }
    return rawHy(u) * k;
  }
  const slope = x => (hy(x + 8) - hy(x - 8)) / 16;

  function gapUnder(px) {
    for (let i = 0; i < gaps.length; i++) {
      const gp = gaps[i];
      if (gp.bridgeT > 0) continue;
      const gx = gp.wx - scroll;
      if (px - 6 >= gx && px + 6 <= gx + gp.w) return gp;
    }
    return null;
  }
  function nearestGapAt(px) {
    let bestG = null, bd = 1e9;
    for (const gp of gaps) {
      const gx = gp.wx - scroll, mid = gx + gp.w * 0.5, d = Math.abs(px - mid);
      if (d < bd) { bd = d; bestG = gp; }
    }
    return bestG;
  }

  // Secondary physics & Renderer & World Cache
  const secondaryPhysics = PHYSICS.createSecondaryPhysics(hy);
  secondaryPhysics.init();
  const worldCaches = WORLDS_MOD.createWorldCacheManager(() => c);
  const renderer = RENDERER_MOD.createRenderer(() => c);

  // Initialize UI
  const ui = UI_MOD.createUI({
    getRunState: () => st,
    pauseGame: () => { if (st === 'run') togglePause(false); },
    toIdle: () => { reset(); st = 'idle'; AUDIO.music.stop(0.1); ui.showOv('idle'); syncHud(true); },
    onSkinChange: () => { renderer.clearRobotCache(); },
    onGfxChange: () => { qlv = ui.getGfxMode() === 'auto' ? 0 : ui.minQlv(); cool = 180; resize(); },
    onFullscreenBefore: () => { fsTransitionUntil = performance.now() + 700; clearInputs(); },
    onFullscreenChange: () => {
      fsTransitionUntil = performance.now() + 350;
      clearInputs();
      resize();
      applyView(true);
      syncHud(true);
      requestAnimationFrame(() => { resize(); applyView(true); });
      setTimeout(() => { resize(); applyView(true); }, 140);
    },
    drawPreviewRobot: (ctx, items) => {
      renderer.drawRobot(ctx, {
        p: { y: G, vy: 0, wheel: 0.4, sq: 0, inv: 0, shield: 0, boosted: false, falling: false, fallRot: 0, eyeSquint: 0, suspY: 0, pitch: 0, teeter: 0, state: 'grounded' },
        SK: items.sk, TY: items.ty, EY: items.ey, TR: items.tr,
        time, sp: CONFIG.speed.base, qlv: 0, bgCur, dpr: 2, scale: 1,
        superSt: 'ready', superCd: 0, rechargeSec: ui.rechargeSec(),
        antennaChain: PHYSICS.createVerletChain(4, 3.2, 3, -45), runState: 'idle', hue,
        happyEyeT: 0, nearMissT: 0, ob: [], superFlash: 0, superFlashCol: '#34f5a8'
      }, false);
    }
  });

  function emit(x, y, n, o) {
    const cap = CONFIG.vfx.ptCaps[qlv] || CONFIG.vfx.ptCaps[3];
    const gy = y + hy(x), sh = o.sh || 'dot';
    const count = qlv >= 3 ? Math.min(n, 2) : qlv >= 2 ? Math.ceil(n * 0.5) : n;
    for (let i = 0; i < count; i++) {
      if (ptCount >= cap && PT_POOL[ptCursor].on) ptCount--;
      const q = PT_POOL[ptCursor];
      ptCursor = (ptCursor + 1) % CONFIG.vfx.ptPoolMax;
      if (!q.on) ptCount++;
      q.on = true; q.x = q.px = x; q.y = q.py = gy;
      q.vx = (Math.random() - 0.5) * o.v + (o.vx || 0);
      q.vy = (Math.random() - 0.5) * o.v + (o.vy || 0);
      q.l = 0; q.m = o.m * (0.6 + Math.random() * 0.8); q.s = o.s * (0.6 + Math.random() * 0.8);
      q.c = Array.isArray(o.c) ? o.c[(Math.random() * o.c.length) | 0] : o.c;
      q.sh = sh; q.rot = Math.random() * TAU; q.rv = (Math.random() - 0.5) * (o.spin || 0.25);
      q.g = o.g !== undefined ? o.g : (sh === 'smoke' ? -0.04 : 0.12);
      q.add = o.add !== undefined ? o.add : (sh !== 'smoke' && sh !== 'dust' && sh !== 'debris');
      q.bounce = (sh === 'spark' || sh === 'debris' || sh === 'shard');
    }
  }

  function dustPal() { return WORLDS_MOD.WORLDS[WORLDS_MOD.worldInfo(bgCur).idx].dust; }
  const A = (a, l = 60, s = 80) => `hsla(${Math.round(hue)},${s}%,${l}%,${a})`;

  // ---------------- VIEWPORT & CAMERA ----------------

  function calcReqW(rtNow, spNow) {
    const visSec = CONFIG.speed.minVisSec + CONFIG.speed.visPadSec;
    const spPeak = Math.max(spNow, CONFIG.speed.base * CONFIG.speedMult(rtNow + visSec));
    const k = visSec * 60 * (spPeak * CONFIG.speed.slopeMax + CONFIG.speed.maxVx);
    const w72 = PX + 9 + 0.72 * k;
    if (w72 <= PX + 509.76) return w72;
    if (k < 708) return Math.min(PX + 9 + k, PX + 9 / (1 - k / 708));
    return PX + 9 + k;
  }

  function spVisCap(wVal, paceVal) {
    const visSec = CONFIG.speed.minVisSec + CONFIG.speed.visPadSec;
    const ticks = visSec * 60 * Math.max(0.72, paceVal || 1);
    const visDist = Math.max(120, wVal - (PX + 9) - 5);
    return Math.max(CONFIG.speed.base, (visDist / ticks - CONFIG.speed.maxVx) / CONFIG.speed.slopeMax);
  }

  function cacheScaleNow() { return Math.min(3, Math.max(0.75, dpr * scale)); }

  function applyView(snapZoom, dt) {
    if (!viewW || !viewH) return;
    const baseW = viewW < 600 ? 420 : 800, maxW = baseW * CONFIG.world.MAX_ZOOM_OUT;
    const baseT = Math.min(maxW, Math.max(baseW, calcReqW(rt, sp)));
    const kickMul = ui.noMotion() ? 1 : (1 + CONFIG.vfx.superZoomKick * Math.sin(camKick * Math.PI * 0.5));
    const target = baseT * kickMul;
    lastTargetW = baseT;
    if (snapZoom) camW = target;
    else camW = Math.min(maxW * 1.08, Math.max(target, camW + (target - camW) * Math.min(1, 0.18 * (dt || 1))));
    scale = Math.min(viewW / camW, viewH / (H + CONFIG.world.HEADROOM_PAD));
    W = viewW / scale;
    VH = viewH / scale;
    oy = (VH - H) * 0.7;
    pace = Math.max(0.72, Math.min(1, (W - PX) / 708));
  }

  function resize() {
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const renderScale = (qlv >= 2 && ui.getGfxMode() === 'low') ? CONFIG.vfx.lowTierRenderScale : 1;
    dpr = Math.min(window.devicePixelRatio || 1, 2) * renderScale;
    viewW = r.width; viewH = r.height;
    cv.width = Math.max(64, Math.round(viewW * dpr));
    cv.height = Math.max(64, Math.round(viewH * dpr));
    applyView(true);
    builtScale = cacheScaleNow();
    zoomCacheCool = 60;
    renderer.resizePost(cv.width, cv.height);
    worldCaches.rebuildAll(bgCur, WORLDS_MOD.worldForLv(lv + 1), builtScale, cv.width, cv.height);
    ui.updateOrientHint(viewW, viewH);
  }

  // ---------------- SPAWNER WITH SEEDED RNG & FAIRNESS VALIDATION ----------------

  const singleReach = s => PHYSICS.T_FULL * s * CONFIG.speed.slopeMin;
  function blocked3(hist) { return hist.length === 3 && hist[0] === hist[1] && hist[1] === hist[2] ? hist[0] : null; }
  function pushIdHist(id) { recentIds.push(id); if (recentIds.length > 3) recentIds.shift(); }

  function planPit(d, spNow, doubleOk) {
    const S = CONFIG.spawner;
    const reach = singleReach(spNow);
    const rLo = d <= 3 ? S.pitMinRatio : Math.min(0.54, S.pitMinRatio + (d - 3) * 0.024);
    const rHi = d <= 3 ? 0.50 : Math.min(S.pitMaxRatio, 0.50 + (d - 3) * 0.024);
    const ratio = rLo + rng() * (rHi - rLo);
    const maxAllowed = Math.min(Math.floor(W * S.pitMaxWRatio), Math.floor(reach * 0.68));
    const w1 = Math.round(Math.max(S.pitMinW, Math.min(maxAllowed, reach * ratio)));
    const warnOff = Math.round(S.pitWarnBase + spNow * 6);
    const pitsPlan = [{ dx: 0, w: w1, warnOff }];
    if (doubleOk && d >= 8 && rng() < 0.28) {
      const pad = Math.round(Math.max(S.pitRunwayMin, S.pitRunwaySp * spNow, (52 * spNow - w1) + 14 * spNow));
      const w2 = Math.round(Math.max(S.pitMinW, Math.min(maxAllowed, reach * (rLo + 0.06))));
      pitsPlan.push({ dx: w1 + pad, w: w2, warnOff });
    }
    const last = pitsPlan[pitsPlan.length - 1];
    const extraSec = (0.35 + rng() * 0.3) * director.scale;
    return { items: [], pits: pitsPlan, kind: 'pit', maxVx: 0, firstTup: 0, spanW: last.dx + last.w, warnOff, extraTicks: extraSec * 60 * pace };
  }

  function planTall(id) {
    const wIdx = WORLDS_MOD.worldInfo(bgCur).idx;
    const o = OBSTACLES.createObstacle(id, 0, rng, wIdx, lv);
    const extraSec = (0.35 + rng() * 0.3) * director.scale;
    return { items: [o], pits: [], kind: 'tall', maxVx: 0, firstTup: PHYSICS.tUpForSuper(o.h), spanW: o.w - 16, extraTicks: extraSec * 60 * pace };
  }

  function planPattern(d, spNow, forceId) {
    const wIdx = WORLDS_MOD.worldInfo(bgCur).idx;
    const forbid = blocked3(recentIds), lastRecent = recentIds[recentIds.length - 1];
    let pickId = forceId || null;

    if (!pickId) {
      const pitChance = d >= 8 ? 0.21 : d >= 4 ? 0.18 : d >= 2 ? 0.14 : 0;
      const unlockedTall = OBSTACLES.TALL_IDS.filter(id => OBSTACLES.HAZ.find(h => h.id === id).lv <= d && id !== lastRecent);
      const tallChance = d >= 8 ? 0.18 : d >= 4 ? 0.16 : d >= 3 ? 0.12 : 0;
      const minTallCool = ui.rechargeSec() + 2.3;
      if (lastPitPlans >= 1 && pitChance > 0 && rng() < pitChance) pickId = 'pit';
      else if (unlockedTall.length && (rt - lastTallSec) >= minTallCool && rng() < tallChance) pickId = RNG.pick(rng, unlockedTall);
    }

    if (pickId === 'pit') return planPit(d, spNow, true);
    if (pickId && OBSTACLES.TALL_IDS.includes(pickId)) return planTall(pickId);

    // Occasional rhythm phrase template (never twice in a row)
    if (!forceId && d >= 2 && rng() < 0.28) {
      const tpls = OBSTACLES.RHYTHM_CHUNKS.filter(t => d >= t.minLv && t.id !== lastTplId);
      if (tpls.length) {
        const tpl = RNG.pick(rng, tpls);
        lastTplId = tpl.id;
        const items = [];
        let cx = 0;
        for (let i = 0; i < tpl.ids.length; i++) {
          const o = OBSTACLES.createObstacle(tpl.ids[i], cx, rng, wIdx, d);
          items.push(o);
          cx += o.w + RNG.range(rng, tpl.gapPx[0], tpl.gapPx[1]);
        }
        const kind = items[0].id === 'drone' || items[0].id === 'dronehi' ? 'aerial' : 'jump';
        if (OBSTACLES.validatePlan(items, [], spNow / CONFIG.speed.base)) {
          const last = items[items.length - 1];
          return {
            items, pits: [], kind, maxVx: 0,
            firstTup: kind === 'jump' ? PHYSICS.tUpFor(items[0].h) : 0,
            spanW: (last.x + last.w) - items[0].x,
            extraTicks: (0.28 + rng() * 0.25) * director.scale * 60 * pace
          };
        }
      }
    }

    // Weighted single or cluster pick
    const av = OBSTACLES.HAZ.filter(h => h.lv <= d && h.id !== 'pit' && !OBSTACLES.TALL_IDS.includes(h.id) && h.id !== forbid);
    const bias = OBSTACLES.WORLD_BIAS[wIdx] || {};
    const weights = av.map(h => (1 + (h.lv > 1 && h.lv >= d - 1 ? 1.3 : 0)) * (bias[h.id] || 1));
    if (!pickId) {
      let r = rng() * weights.reduce((a, b) => a + b, 0);
      pickId = av[0].id;
      for (let i = 0; i < av.length; i++) { r -= weights[i]; if (r <= 0) { pickId = av[i].id; break; } }
    }

    const items = [OBSTACLES.createObstacle(pickId, 0, rng, wIdx, d)];
    const clusterPool = ['res', 'cap', 'led', 'pot', 'ind', 'pins', 'ic'].filter(id => OBSTACLES.HAZ.find(h => h.id === id).lv <= d);
    if (!forceId && d >= 2 && clusterPool.includes(pickId) && rng() < Math.min(0.45, 0.16 + (d - 2) * 0.06)) {
      const targetN = (d >= 5 && rng() < 0.38) ? 3 : 2;
      let curX = items[0].w, maxH = items[0].h, simR = recentIds.concat(pickId).slice(-3);
      for (let k = 1; k < targetN; k++) {
        const b3 = blocked3(simR);
        const cands = clusterPool.filter(id => id !== b3 && !(id === 'ic' && items.filter(q => q.id === 'ic').length >= 2));
        if (!cands.length) break;
        const nid = RNG.pick(rng, cands), nd = OBSTACLES.DEF[nid], gapIn = 14 + rng() * 14;
        const candEnd = curX + gapIn + nd.w - 7, candH = Math.max(maxH, nd.h);
        const maxSpan = 0.65 * PHYSICS.tClearFor(candH) * spNow * CONFIG.speed.slopeMin - 18;
        if (candEnd - 7 <= maxSpan) {
          const no = OBSTACLES.createObstacle(nid, curX + gapIn, rng, wIdx, d);
          items.push(no); curX = no.x + no.w; maxH = candH; simR = simR.concat(nid).slice(-3);
        }
      }
    }

    // Runtime fairness validator fallback: trim cluster to first item if multi-item pattern fails
    if (items.length > 1 && !OBSTACLES.validatePlan(items, [], spNow / CONFIG.speed.base)) {
      items.length = 1;
    }

    const reg0 = OBSTACLES.REGISTRY[pickId];
    const kind = (reg0 && reg0.cls === 'AERIAL') ? 'aerial' : 'jump';
    const maxVx = items.reduce((m, o) => Math.max(m, o.vx || 0), 0);
    const firstTup = kind === 'jump' ? PHYSICS.tUpFor(items[0].h) : 0;
    const last = items[items.length - 1];
    const spanW = (last.x + last.w) - items[0].x;
    const extraSec = (0.14 + rng() * 0.35) * director.scale;
    return { items, pits: [], kind, maxVx, firstTup, spanW, extraTicks: extraSec * 60 * pace };
  }

  function superReadyInSec() {
    if (superSt === 'ready') return 0;
    if (superSt === 'recharge') return Math.max(0, superCd);
    let remTicks = PHYSICS.T_FULL_SUPER * 0.7;
    if (p.vy >= 0) {
      const g = CONFIG.physics.baseGravity * CONFIG.physics.fallGravMul;
      const vEnd = Math.sqrt(p.vy * p.vy + 2 * g * Math.max(0, G - p.y));
      remTicks = (vEnd - p.vy) / g;
    }
    return Math.max(0, remTicks) / (60 * pace) + ui.rechargeSec();
  }

  function readyToSpawn(plan) {
    const spPeak = Math.max(sp, CONFIG.speed.base * CONFIG.speedMult(rt + 1.8));
    const reactTicks = Math.max(12, CONFIG.spawner.reactSec * 60 * pace);
    const spawnX = plan.kind === 'pit' ? W + 60 : W + 20;
    const frontOff = plan.kind === 'pit' ? 0 : 6;
    const arrFrontMin = (spawnX + frontOff - (PX + 9)) / (spPeak * CONFIG.speed.slopeMax + plan.maxVx);
    const runwayPx = Math.max(CONFIG.spawner.pitRunwayMin, CONFIG.spawner.pitRunwaySp * spPeak);
    const runwayTicks = runwayPx / (spPeak * CONFIG.speed.slopeMax);
    let maxNeed = 0, rightMost = -999, tallLandSec = 0;

    for (let i = 0; i < ob.length; i++) {
      const a = ob[i];
      if (a.x + a.w > rightMost) rightMost = a.x + a.w;
      const aClearMax = Math.max(0, (a.x + a.w - (PX - 9)) / (sp * CONFIG.speed.slopeMin + (a.vx || 0)));
      let afterClear = 0;
      if (a.groupKind === 'jump' && a.isLastInGroup) {
        const crossMin = (a.groupSpanW + 18) / (spPeak * CONFIG.speed.slopeMax + (a.vx || 0));
        afterClear = Math.max(0, PHYSICS.T_FULL - a.groupFirstTup - crossMin);
      } else if (a.groupKind === 'tall') {
        const crossMin = (a.groupSpanW + 18) / (spPeak * CONFIG.speed.slopeMax + (a.vx || 0));
        afterClear = Math.max(0, PHYSICS.T_FULL_SUPER - a.groupFirstTup - crossMin);
        tallLandSec = Math.max(tallLandSec, aClearMax / (60 * pace) + afterClear / (60 * pace) + ui.rechargeSec());
      }
      let preNext = plan.firstTup;
      // Ensure aerial drones don't intersect jump arcs of preceding obstacles!
      if (plan.kind === 'aerial' && (a.groupKind === 'jump' || a.groupKind === 'tall')) afterClear += 10;
      if (plan.kind === 'pit') preNext += runwayTicks + 12;
      const need = aClearMax + afterClear + reactTicks + preNext;
      if (need > maxNeed) maxNeed = need;
    }

    for (let i = 0; i < gaps.length; i++) {
      const gp = gaps[i], gx = gp.wx - scroll, ge = gx + gp.w;
      if (ge > rightMost) rightMost = ge;
      if (spawnX < ge + runwayPx) return false;
      const gClearMax = Math.max(0, (ge - (PX - 6)) / (sp * CONFIG.speed.slopeMin));
      const crossMin = (gp.w + 12) / (spPeak * CONFIG.speed.slopeMax);
      const remAir = Math.max(10, PHYSICS.T_FULL - crossMin * 0.65);
      const need = gClearMax + remAir + reactTicks + Math.max(18, runwayTicks * 0.55) + plan.firstTup;
      if (need > maxNeed) maxNeed = need;
    }

    if (plan.kind === 'tall') {
      const arrSec = arrFrontMin / (60 * pace), waitReady = Math.max(superReadyInSec(), tallLandSec);
      if (waitReady > 0 && arrSec < waitReady + (plan.firstTup / (60 * pace)) + 0.08) return false;
    }

    let airLandTicks = 0;
    if (p.air && !p.falling && p.y < G) {
      const g = CONFIG.physics.baseGravity * CONFIG.physics.fallGravMul;
      airLandTicks = (-p.vy + Math.sqrt(Math.max(0, p.vy * p.vy + 2 * g * Math.max(0, G - p.y)))) / g;
      const minFromAir = airLandTicks + reactTicks + plan.firstTup + (plan.kind === 'pit' ? runwayTicks : 0);
      if (minFromAir > maxNeed) maxNeed = minFromAir;
    }

    const clearBefore = plan.kind === 'pit' ? spawnX - runwayPx : W - 20;
    return arrFrontMin >= maxNeed && rightMost < clearBefore;
  }

  /* MJ-PICKUP-V2 */
  // Lays energy cells along the robot's REAL jump path (from the physics table), so a normal
  // jump over the hazard collects them. Apex of the arc is centred on `mid`.
  function arcCoins(mid, lut, count, minCenterH, skipMid) {
    const STEP = CONFIG.world.STEP;
    let ai = 0;
    for (let i = 1; i < lut.length; i++) if (lut[i].y < lut[ai].y) ai = i;
    const stepT = Math.max(1.5, 34 / Math.max(sp, 1)), half = (count - 1) / 2;
    for (let k = 0; k < count; k++) {
      if (skipMid && k === half) continue;
      const j = Math.max(0, Math.min(lut.length - 1, ai + Math.round((k - half) * stepT / STEP)));
      const cy = lut[j].y - 22;                              // robot body centre at that moment of the jump
      if (G - cy < minCenterH) continue;                     // would sit inside the hazard
      en.push({ x: mid + (k - half) * stepT * sp, y: cy, px: 0, rx: 0, m: 0, dead: false });
    }
  }

  function addFairPickups(list, plan, d, pitsSpawned) {
    if (plan.kind === 'pit' && pitsSpawned.length) {
      for (const gp of pitsSpawned) {
        if (rng() < 0.75) {
          arcCoins(gp.wx - scroll + gp.w * 0.5, PHYSICS.JUMP_LUT, 5, 0, false);
        }
      }
      lastSpawnMeta = { kind: 'pit', maxVx: 0, last: { x: pitsSpawned[pitsSpawned.length - 1].wx - scroll, w: pitsSpawned[pitsSpawned.length - 1].w } };
      return;
    }
    if (plan.kind === 'tall' && list.length) {
      const o = list[0], mid = o.x + o.w * 0.5, hArc = CONFIG.physics.boostTargetApexPx - 20, stepC = 22;
      for (let i = -2; i <= 2; i++) en.push({ x: mid + i * stepC, y: G - hArc + (i * i) * 11, px: 0, rx: 0, m: 0, dead: false });
      lastSpawnMeta = { kind: 'tall', maxVx: 0, last: o };
      return;
    }
    if (plan.kind === 'aerial') {
      if (rng() < 0.68) for (let i = 0; i < 3; i++) en.push({ x: list[0].x + 4 + i * 16, y: G - 14, px: 0, rx: 0, m: 0, dead: false });
    } else if (plan.maxVx === 0) {
      const l = list[list.length - 1], mid = (list[0].x + l.x + l.w) * 0.5;
      const maxH = list.reduce((m, q) => Math.max(m, q.h), 0);
      const coinsOn = rng() < 0.62;
      const maxSh = ui.maxShieldCharges(), shProb = 0.16 + ui.batteryBonusChance();
      const wantPk = d >= 2 && (p.shield | 0) < maxSh && !pk.length && rng() < shProb;
      if (coinsOn) arcCoins(mid, PHYSICS.JUMP_LUT, 5, maxH + 16, wantPk);
      if (wantPk) {
        // sits on the robot's real jump arc, just under the apex, so a normal jump touches it
        pk.push({ x: mid - 10, y: Math.min(G - maxH - 44, G - PHYSICS.JUMP_PEAK - 27), w: 20, h: 30, px: 0, rx: 0, dead: false });
      }
    }
    if (plan.maxVx === 0 && lastSpawnMeta && lastSpawnMeta.maxVx === 0 && lastSpawnMeta.kind !== 'aerial' && lastSpawnMeta.kind !== 'pit') {
      const prevEnd = lastSpawnMeta.last.x + lastSpawnMeta.last.w;
      const clearW = list[0].x - prevEnd, safePad = Math.max(85, sp * 6);
      if (clearW >= safePad * 2 + 66 && rng() < 0.45) {
        const cMid = (prevEnd + list[0].x) * 0.5;
        for (let i = -1; i <= 1; i++) en.push({ x: cMid + i * 24, y: G - 16, px: 0, rx: 0, m: 0, dead: false });
      }
    }
    lastSpawnMeta = { kind: plan.kind, maxVx: plan.maxVx, last: list[list.length - 1] };
  }

  function trySpawn(d) {
    if (!pendingPlan) pendingPlan = planPattern(d, sp);
    if (extraDelay > 0 || !readyToSpawn(pendingPlan)) return;
    const list = [], pitsSpawned = [], wIdx = WORLDS_MOD.worldInfo(bgCur).idx;

    if (pendingPlan.kind === 'pit') {
      const baseX = W + 60;
      for (const pg of pendingPlan.pits) {
        const gp = { wx: scroll + baseX + pg.dx, w: pg.w, kind: wIdx, passed: false, warnOff: pg.warnOff, warnPinged: false, bridgeT: 0, edgeJump: false };
        gaps.push(gp); pitsSpawned.push(gp);
      }
      pushIdHist('pit'); lastPitPlans = 0;
    } else {
      const baseX = W + 20;
      for (let k = 0; k < pendingPlan.items.length; k++) {
        const it = pendingPlan.items[k];
        it.x = baseX + it.x;
        it.px0 = it.px = it.rx = it.x;
        it.groupKind = pendingPlan.kind;
        it.groupSpanW = pendingPlan.spanW;
        it.groupFirstTup = pendingPlan.firstTup;
        it.isLastInGroup = (k === pendingPlan.items.length - 1);
        ob.push(it); list.push(it); pushIdHist(it.id);
      }
      if (pendingPlan.kind === 'tall') lastTallSec = rt;
      lastPitPlans++;
    }

    addFairPickups(list, pendingPlan, d, pitsSpawned);
    extraDelay = pendingPlan.extraTicks;
    pendingPlan = null;
  }

  function forceSpawnById(id) {
    const d = Math.max(3, Math.min(lv, 12));
    if (id === 'pit') pendingPlan = planPit(d, sp, false);
    else if (OBSTACLES.TALL_IDS.includes(id)) pendingPlan = planTall(id);
    else if (OBSTACLES.REGISTRY[id]) pendingPlan = planPattern(d, sp, id);
    else return false;
    extraDelay = 0;
    return true;
  }

  // ---------------- INPUT MANAGER (MULTI-POINTER SET, ZERO LOCKS) ----------------

  const activePointers = new Set();
  let keyJumpHeld = false;
  let keyFastFallHeld = false;
  const isJumpHeld = () => activePointers.size > 0 || keyJumpHeld;

  function triggerAirBoost() {
    const P = CONFIG.physics;
    const riseNow = G - p.y;
    p.vy = PHYSICS.computeBoostVy(riseNow, STEP * pace);
    p.boosted = true; p.state = 'airBoost'; p.apexDone = false; p.buf = 0; p.queuedBoost = 0;
    superSt = 'active'; p.sq = -0.48; p.eyeSquint = 16; camKick = 1; spLinesT = 20; statSuper++;
    if (!ui.noMotion()) shake = Math.max(shake, 3);
    if (qlv === 0 && !ui.noMotion()) chromT = CONFIG.vfx.chromTicks;
    ui.incTutSuper();
    rings.push({ x: PX, y: p.y + hy(PX), r: 10, rm: 52, l: 0, m: 18, c: ui.getSK().e || '#34d399' });
    emit(PX, p.y, 18, { v: 5.8, vx: -sp * 0.25, vy: 4.2, m: 22, s: 3.1, c: [ui.getSK().e || '#34f5a8', '#67e8f9', '#ffffff'], sh: 'spark', g: 0.09 });
    AUDIO.sfx.super();
    AUDIO.hap(14, ui.noMotion());
    ui.syncBoostRing(superSt, superCd, ui.rechargeSec(), superFlash, superFlashCol);
  }

  function press(e) {
    AUDIO.ensureAudio();
    if (ui.isModalOpen()) return;
    if (st === 'idle' || st === 'over') {
      if (st === 'over' && (performance.now() - endT < 900 || !$('#ov').classList.contains('show'))) return;
      if (!ui.claimName()) return;
      begin();
      return;
    }
    if (st === 'paused') { togglePause(false); return; }
    if (countdownT > 0) return;

    if (e && e.pointerId !== undefined) activePointers.add(e.pointerId);
    const P = CONFIG.physics;

    // 2x Air Boost (works anytime while airborne above minHeight, or queued before debounce!)
    if (p.air && !p.falling && !p.boosted) {
      if (p.y < G - P.boostMinHeightPx || p.vy <= 0) {
        if (p.jt >= P.boostDebounceFrames) {
          if (superSt === 'ready') { triggerAirBoost(); return; }
          else if (superSt === 'recharge') {
            superFlash = 10; superFlashCol = '#ff4d6d';
            AUDIO.sfx.denied(); AUDIO.hap([8, 24, 8], ui.noMotion());
            return;
          }
        } else {
          // Rapid double tap right after launch: queue boost until debounce finishes!
          p.queuedBoost = P.boostQueueFrames;
          return;
        }
      } else {
        // Descending within final 4px above ground: buffer next ground jump cleanly
        p.buf = P.jumpBufferFrames;
        return;
      }
    }

    // Grounded or buffered: fast double-tap on ground queues immediate air boost!
    if (!p.air && p.buf > 0 && superSt === 'ready') {
      p.queuedBoost = P.boostQueueFrames;
    } else {
      p.buf = P.jumpBufferFrames;
    }
  }

  function release(e) {
    if (e && e.pointerId !== undefined) activePointers.delete(e.pointerId);
  }

  function clearInputs() {
    activePointers.clear();
    keyJumpHeld = false;
    keyFastFallHeld = false;
  }

  // ---------------- GAME LIFECYCLE ----------------

  function reset() {
    runSeed = urlSeed || String((Math.random() * 999999) | 0);
    rng = RNG.createRng(runSeed);
    director.closeCalls = 0; director.hits = 0; director.scale = 1.05;
    p = {
      y: G, vy: 0, wheel: 0, shield: 1, inv: 0, buf: 0, queuedBoost: 0, jt: 0, air: false, dead: false,
      sq: 0, boosted: false, apexDone: false, coy: 0, falling: false, walkFall: false, fallRot: 0, eyeSquint: 0,
      suspY: 0, suspVy: 0, slopeMom: 0, pitch: 0, teeter: 0, state: 'grounded'
    };
    ob = []; pk = []; gaps = []; en = []; pops = []; rings = []; ghosts = []; pitDecals = [];
    clearPtPool(); secondaryPhysics.clear();
    sp = CONFIG.speed.base * CONFIG.speedMult(0); dist = 0; lv = 1; rt = 0;
    worldCard = null; toast = null; bonus = 0; streak = 0; mult = 1; rival = null; passed = new Set(); pbFlag = false;
    h0 = scroll; mv = sp; sparks = 0; coinFlushT = 0;
    recentIds = []; lastTplId = ''; pendingPlan = null; extraDelay = 20; lastSpawnMeta = null; lastPitPlans = 99; lastTallSec = -99;
    statGaps = 0; statSuper = 0; lastBoltSlot = -1; countdownT = 0; autoPaused = false;
    bgCur = debugWorld !== null ? (debugVariant * 10 + debugWorld) : 0; bgPrev = -1; bgFade = 1; fadeWipe = 0;
    superSt = 'ready'; superCd = 0; superFlash = 0; tutSuperShown = false;
    spLinesT = 0; apexSlowT = 0; camKick = 0; chromT = 0; hitStopUntil = 0; deathSlowT = 0; fallAnimT = 0;
    happyEyeT = 0; nearMissT = 0; lastStepW = 0;
    worldCaches.sync(bgCur, WORLDS_MOD.worldForLv(2), builtScale);
    applyView(true);
    ui.syncBoostRing(superSt, superCd, ui.rechargeSec(), superFlash, superFlashCol);
    ppy = p.y; pscroll = scroll; ptime = time; pwheel = p.wheel; prt = rt;
  }

  function syncHud(force, rtOverride) {
    const score = (dist / 10 | 0) + bonus;
    ui.updateHud({
      score, rt: rtOverride !== undefined ? rtOverride : rt, lv, sp, shield: p.shield | 0, maxShield: ui.maxShieldCharges(),
      superSt, superCd, rechargeSec: ui.rechargeSec(), bgCur
    }, force);
  }

  function begin() {
    reset();
    st = 'run';
    ui.hideOv();
    syncHud(true);
    ui.requestWakeLock();
    try { if (window.LB && window.LB.start) window.LB.start(); } catch (e) {}
    if (debugWorld === null) {
      const wi = WORLDS_MOD.worldInfo(WORLDS_MOD.worldForLv(1));
      worldCard = { t: 135, m: 135, lv: 1, title: wi.name.toUpperCase(), sub: 'WORLD 1', col: `hsl(${WORLDS_MOD.HUES[wi.idx]} 85% 68%)` };
    }
    AUDIO.ambSync(bgCur, true, true);
    AUDIO.music.start(bgCur, sp / CONFIG.speed.base, true);
  }

  function togglePause(isAuto) {
    ui.saveCoins();
    if (st === 'run') {
      st = 'paused';
      autoPaused = !!isAuto;
      clearInputs();
      p.buf = 0; p.queuedBoost = 0;
      ui.releaseWakeLock();
      AUDIO.music.pause();
      ui.showOv('paused');
      AUDIO.ambSync(bgCur, false, false);
    } else if (st === 'paused') {
      st = 'run';
      ui.hideOv();
      ui.requestWakeLock();
      countdownT = autoPaused ? 120 : 0; // crisp 3-2-1 countdown when returning from auto-pause!
      autoPaused = false;
      AUDIO.ensureAudio();
      AUDIO.ambSync(bgCur, true, false);
      AUDIO.music.resume();
      if (countdownT > 0) AUDIO.sfx.tick();
    }
  }

  function levelUp(nl) {
    lv = nl;
    const nh = OBSTACLES.HAZ.filter(h => h.lv === lv), wi = WORLDS_MOD.worldInfo(WORLDS_MOD.worldForLv(nl));
    const tag = wi.vName ? ' · ' + wi.vName.toUpperCase() : '';
    worldCard = { t: 135, m: 135, lv: nl, title: wi.name.toUpperCase(), sub: nh.length ? 'NEW: ' + nh.map(h => h.n.toUpperCase()).join(', ') : 'WORLD ' + (wi.idx + 1) + tag, col: `hsl(${WORLDS_MOD.HUES[wi.idx]} 85% 68%)` };
    AUDIO.sfx.up();
  }

  function die(cause) {
    ui.saveCoins();
    st = 'over'; endT = performance.now(); deathCause = cause || 'hit';
    clearInputs(); p.state = 'dead';
    ui.releaseWakeLock();
    AUDIO.music.fadeOutGameOver();
    AUDIO.ambSync(bgCur, false, false);
    const s = (dist / 10 | 0) + bonus, nb = s > ui.best();
    if (nb) ui.store.set('moja-runner', s);
    cacheNb = nb; cacheFinal = s; syncHud(true); ui.submitScore(s);
    AUDIO.hap([30, 40, 60], ui.noMotion());

    const ovInfo = { cause: deathCause, nb, final: s, sparks, statGaps, statSuper, lv, rt };
    if (deathCause === 'fall') {
      fallAnimT = 28; deathSlowT = 24; shake = ui.noMotion() ? 0 : 8; AUDIO.sfx.fall();
      emit(PX, G + 10, 14, { v: 5.5, vy: -2.2, m: 30, s: 2.8, c: dustPal(), sh: 'debris', g: 0.16 });
      setTimeout(() => { p.dead = true; if (st === 'over') ui.showOv('over', ovInfo); }, 680);
      return;
    }
    p.dead = true;
    if (!ui.noMotion()) { hitStopUntil = performance.now() + CONFIG.vfx.hitStopMs; if (qlv === 0) chromT = CONFIG.vfx.chromTicks; }
    deathSlowT = 26;
    emit(PX, p.y - 22, 24, { v: 11, m: 55, s: 3.2, c: '#ffb347', sh: 'spark' });
    emit(PX, p.y - 22, 16, { v: 8, m: 45, s: 2.8, c: A(1, 70), sh: 'shard', spin: 0.35 });
    secondaryPhysics.spawnRagdoll(PX, p.y, sp, ui.getSK(), ui.getTY());
    shake = ui.noMotion() ? 0 : 15; flash = ui.noMotion() ? 0 : 0.5; AUDIO.sfx.hit();
    setTimeout(() => { if (st === 'over') ui.showOv('over', ovInfo); }, 680);
  }

  // ---------------- BOT (NO DUCK, NEW AERIAL + BOOST LOGIC) ----------------

  function botStep() {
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

    let wantJump = false;
    if (nearG && !p.air && gDist <= Math.max(16, sp * 3.8)) wantJump = true;
    else if (nearG && p.air && gDist < sp * 4.5) wantJump = true;

    if (nearO) {
      const reg = OBSTACLES.REGISTRY[nearO.id];
      const tall = !!(reg && reg.tall);
      const isAerial = reg && reg.cls === 'AERIAL';
      const vMax = Math.max(mv, sp * CONFIG.speed.slopeMax) + (nearO.vx || 0);
      const tArr = oDist / vMax;

      if (isAerial) {
        // Hover drones pass cleanly overhead — NEVER jump into them!
        wantJump = false;
      } else if (tall) {
        if (!p.air && tArr <= PHYSICS.tUpForSuper(nearO.h) + 5) wantJump = true;
        else if (p.air && p.vy < 0 && nearO.x + nearO.w > PX - 12) wantJump = true;
        if (p.air && !p.boosted && superSt === 'ready' && p.jt >= CONFIG.physics.boostDebounceFrames && tArr <= PHYSICS.tUpForSuper(nearO.h) + 6 && nearO.x + nearO.w > PX - 8) {
          triggerAirBoost();
        }
      } else {
        if (!p.air && tArr <= PHYSICS.tUpFor(nearO.h) + 4.5) wantJump = true;
        else if (p.air && p.vy < 0 && nearO.x + nearO.w > PX - 14 && oDist < Math.max(90, vMax * 12)) wantJump = true;
      }
    }

    if (nearG && p.air && p.vy < 0 && (nearG.wx - scroll + nearG.w) > PX - 12) wantJump = true;

    if (wantJump) {
      if (!p.air && !keyJumpHeld) p.buf = CONFIG.physics.jumpBufferFrames;
      keyJumpHeld = true;
    } else {
      keyJumpHeld = false;
    }
  }

  // ---------------- FIXED-STEP UPDATE ----------------

  function scoreLogic() {
    for (const o of ob) {
      if (o.dead) continue;
      const reg = OBSTACLES.REGISTRY[o.id];
      const aerial = reg && reg.cls === 'AERIAL';
      if (!aerial && PX + 9 > o.x && PX - 9 < o.x + o.w && p.y < o.y + 4) {
        o.mc = Math.min(o.mc === undefined ? 99 : o.mc, o.y - p.y);
      }
      if (!o.passed && o.x + o.w < PX - 9) {
        o.passed = true; streak++; mult = Math.min(5, 1 + (streak / 6 | 0));
        const tall = !!(reg && reg.tall);
        let g = (tall ? 12 : 2) * mult;
        if (tall) {
          toast = { t: 68, m: 68, text: 'SKY CLEAR +' + g, col: '#ffd166' };
          emit(PX + 6, p.y - 20, 14, { v: 6.2, vx: -sp * 0.12, vy: -1.4, m: 20, s: 2.8, c: ['#ffd166', '#fffbeb', '#34f5a8'], sh: 'spark', g: 0.05 });
          rings.push({ x: PX + 4, y: p.y - 20 + hy(PX), r: 8, rm: 38, l: 0, m: 16, c: '#ffd166' });
        } else if (o.mc !== undefined && o.mc >= -4 && o.mc < 16) {
          g += 8 * mult; nearMissT = 22; director.closeCalls++;
          toast = { t: 62, m: 62, text: 'CLOSE CALL +' + g, col: '#67e8f9' };
          emit(PX + 6, p.y - 20, 10, { v: 5.2, vx: -sp * 0.15, vy: -1, m: 16, s: 2.5, c: ['#fffbeb', '#67e8f9', '#34f5a8'], sh: 'spark', g: 0.04 });
          rings.push({ x: PX + 4, y: p.y - 20 + hy(PX), r: 6, rm: 30, l: 0, m: 14, c: '#67e8f9' });
          AUDIO.sfx.close();
        } else if (streak % 6 === 0) toast = { t: 60, m: 60, text: 'COMBO x' + mult, col: '#b7f5d6' };
        bonus += g;
      }
    }

    for (const gp of gaps) {
      const gx = gp.wx - scroll;
      if (!gp.warnPinged && gx - gp.warnOff < W - 10) {
        gp.warnPinged = true;
        AUDIO.sfx.pitWarn(Math.min(0.8, Math.max(-0.8, (gx - W * 0.5) / (W * 0.5))));
      }
      if (!gp.passed && !p.falling && gx + gp.w < PX - 6) {
        gp.passed = true; statGaps++; streak++; mult = Math.min(5, 1 + (streak / 6 | 0));
        const g = (gp.edgeJump ? 12 : 6) * mult; bonus += g;
        toast = { t: 60, m: 60, text: (gp.edgeJump ? 'EDGE JUMP +' : 'GAP CLEARED +') + g, col: gp.edgeJump ? '#a5f3fc' : '#ffd166' };
        ui.markTutGap();
      }
    }

    const cur = (dist / 10 | 0) + bonus, me = ui.getMyNameKey();
    rival = null;
    for (const r of ui.getLbRows()) {
      if (r.key === me) continue;
      if (r.score < cur) {
        if (!passed.has(r.key)) { passed.add(r.key); toast = { t: 90, m: 90, text: 'PASSED ' + r.name.toUpperCase(), col: '#a5f3fc' }; AUDIO.sfx.up(); }
      } else if (!rival || r.score < rival.score) rival = r;
    }
    if (!pbFlag && ui.best() > 50 && cur > ui.best()) {
      pbFlag = true; toast = { t: 120, m: 120, text: 'NEW PERSONAL BEST!', col: '#ffd166' };
      emit(PX, p.y - 42, 24, { v: 8, vx: -sp * 0.04, vy: -4.6, m: 54, s: 3.8, c: ['#ffd166', '#34f5a8', '#38bdf8', '#f472b6', '#ffffff'], sh: 'confetti', spin: 0.38, g: 0.085 });
      rings.push({ x: PX, y: p.y - 24 + hy(PX), r: 10, rm: 54, l: 0, m: 22, c: '#ffd166' });
      AUDIO.sfx.pb();
    }
  }

  function runUpdate(dt) {
    if (countdownT > 0) {
      const prevSec = Math.ceil(countdownT / 60);
      countdownT = Math.max(0, countdownT - dt / pace);
      const nextSec = Math.ceil(countdownT / 60);
      if (nextSec > 0 && nextSec !== prevSec) AUDIO.sfx.tick();
      return;
    }

    const P = CONFIG.physics;
    rt += dt / pace / 60;
    if (coinFlushT > 0) { coinFlushT -= dt; if (coinFlushT <= 0) ui.saveCoins(); }
    if (DEBUG && dbgBot) botStep();

    const targetSp = Math.min(CONFIG.speed.base * CONFIG.speedMult(rt), spVisCap(W, pace));
    sp += (targetSp - sp) * Math.min(1, 0.1 * dt);
    AUDIO.setState({ speedMult: sp / CONFIG.speed.base, sparksCount: sparks });
    applyView(false, dt);

    // Smooth slope momentum
    const targetSlope = slope(PX);
    p.slopeMom += (targetSlope - p.slopeMom) * Math.min(1, P.slopeMomentumLerp * dt);
    mv = sp * (1 + p.slopeMom * P.slopeAccelWeight);
    dist += mv * dt;

    // Gentle difficulty director adjustment within validated safe range
    const dirTarget = Math.max(CONFIG.spawner.directorMinScale, Math.min(CONFIG.spawner.directorMaxScale, 1.05 + director.hits * 0.08 - Math.min(0.05, director.closeCalls * 0.005)));
    director.scale += (dirTarget - director.scale) * 0.01 * dt;

    const nl = 1 + Math.floor(rt / LVSEC);
    if (nl > lv) levelUp(nl);
    const d = Math.min(lv, 12);

    if (superSt === 'recharge') {
      superCd = Math.max(0, superCd - dt / pace / 60);
      if (superCd <= 0) { superSt = 'ready'; superFlash = 12; superFlashCol = '#34f5a8'; AUDIO.sfx.ready(); }
    }
    ui.syncBoostRing(superSt, superCd, ui.rechargeSec(), superFlash, superFlashCol);
    if (superFlash > 0) superFlash = Math.max(0, superFlash - dt);
    if (spLinesT > 0) spLinesT = Math.max(0, spLinesT - dt);
    if (camKick > 0) camKick = Math.max(0, camKick - 0.055 * dt);
    if (happyEyeT > 0) happyEyeT = Math.max(0, happyEyeT - dt);
    if (nearMissT > 0) nearMissT = Math.max(0, nearMissT - dt);
    if (p.eyeSquint > 0) p.eyeSquint = Math.max(0, p.eyeSquint - dt);
    for (const gp of gaps) if (gp.bridgeT > 0) gp.bridgeT = Math.max(0, gp.bridgeT - dt);

    const prevY = p.y, prevVy = p.vy, dp = dustPal(), lowFx = qlv >= 2;
    const gUnder = gapUnder(PX);

    if (!p.air && !p.falling && !gUnder) { p.coy = P.coyoteFrames; p.walkFall = false; }
    else if (gUnder && !p.falling && p.y >= G - 0.5 && !p.air) {
      p.coy = Math.max(0, p.coy - dt);
      p.teeter = Math.sin(time * 0.5) * 1.8;
      if (p.coy <= 0) { p.falling = true; p.walkFall = true; p.state = 'pitFall'; p.vy = Math.max(p.vy, 3.8); }
    } else if (p.air && p.coy > 0) { p.coy = 0; p.teeter = 0; }
    if (!gUnder) p.teeter = 0;

    if (p.falling && !p.walkFall && p.y <= G + P.pitLipCatchPx && !gUnder) {
      p.y = G; p.vy = 0; p.falling = false; p.walkFall = false; p.fallRot = 0; p.sq = 0.7; p.state = 'grounded';
      AUDIO.sfx.land();
      emit(PX, G, lowFx ? 3 : 6, { v: 3.5, vx: -sp * 0.3, vy: -1.5, m: 18, s: 2.2, c: dp, sh: 'dust' });
    }

    // Launch jump from buffer
    if (p.buf > 0) {
      const canJump = (!p.falling && ((p.y >= G && !gUnder) || p.coy > 0));
      if (canJump) {
        p.vy = P.jumpVy; p.jt = 0; p.buf = 0; p.coy = 0; p.walkFall = false; p.boosted = false; p.apexDone = false; p.state = 'rising';
        p.suspVy = -1.8;
        const ng = nearestGapAt(PX + 36);
        if (ng && (ng.wx - scroll) - (PX + 6) <= 14) ng.edgeJump = true;
        AUDIO.sfx.jump();
        emit(PX, G, lowFx ? 4 : 7, { v: 3.2, vx: -sp * 0.4, vy: -1.7, m: 20, s: 2.4, c: dp, sh: 'dust' });
      } else {
        p.buf = Math.max(0, p.buf - dt);
      }
    }

    // Queued pre-takeoff / rapid double-tap boost execution
    if (p.queuedBoost > 0) {
      p.queuedBoost = Math.max(0, p.queuedBoost - dt);
      if (p.air && !p.falling && !p.boosted && p.jt >= P.boostDebounceFrames) {
        if (superSt === 'ready') triggerAirBoost();
        else { p.queuedBoost = 0; if (superSt === 'recharge') { superFlash = 10; superFlashCol = '#ff4d6d'; AUDIO.sfx.denied(); } }
      }
    }

    p.jt += dt;
    const grav = PHYSICS.stepGravity(p.vy, p.jt, isJumpHeld(), keyFastFallHeld, p.falling);
    p.vy = Math.min(P.maxFallVy, p.vy + grav * dt);
    p.y += p.vy * dt;

    if (p.boosted && !p.apexDone && prevVy < 0 && p.vy >= 0) {
      p.apexDone = true; apexSlowT = P.boostSlowTicks;
    }

    if (p.falling) {
      p.fallRot += 0.1 * dt;
      if (p.y > G + 12 && (p.shield | 0) > 0) {
        p.shield--; p.vy = -14; p.y = G; p.falling = false; p.walkFall = false; p.fallRot = 0; p.jt = 0; p.inv = 70; p.boosted = false; p.state = 'rising';
        const rescueGap = gapUnder(PX) || nearestGapAt(PX);
        if (rescueGap) rescueGap.bridgeT = CONFIG.spawner.bridgeTicks;
        rings.push({ x: PX, y: G + hy(PX), r: 18, rm: 66, l: 0, m: 22, c: '#34f5a8' });
        emit(PX, G - 6, 18, { v: 8, vx: -sp * 0.15, vy: -2, m: 28, s: 3.2, c: ['#34f5a8', '#67e8f9', '#fff'], sh: 'spark', g: 0.08 });
        AUDIO.sfx.shield(); AUDIO.hap(20, ui.noMotion());
        toast = { t: 75, m: 75, text: 'ENERGY BRIDGE DEPLOYED', col: '#34f5a8' };
      } else if (p.y > G + P.pitDeathDepth) {
        return die('fall');
      }
    } else if (p.y >= G) {
      if (!gUnder || p.coy > 0) { p.y = G; p.vy = 0; }
      else { p.falling = true; p.state = 'pitFall'; }
    }

    const air = p.y < G || p.falling;
    if (p.air && !air && !p.falling) {
      // Landing! Apply spring suspension compression scaled by impact velocity
      p.suspVy += Math.min(7, Math.max(1.5, prevVy * P.suspLandScale));
      if (p.boosted) {
        p.boosted = false; superSt = 'recharge'; superCd = ui.rechargeSec();
        emit(PX, G, lowFx ? 8 : 18, { v: 6.2, vx: -sp * 0.35, vy: -2.4, m: 26, s: 3.1, c: dp, sh: 'dust' });
        rings.push({ x: PX, y: G + hy(PX), r: 8, rm: 38, l: 0, m: 15, c: dp[0] });
        AUDIO.sfx.superLand(); p.sq = 1.42; if (!ui.noMotion()) shake = Math.max(shake, 5);
      } else {
        emit(PX, G, lowFx ? 5 : 10, { v: 4.4, vx: -sp * 0.3, vy: -1.8, m: 22, s: 2.5, c: dp, sh: 'dust' });
        AUDIO.sfx.land(); p.sq = 1;
      }
      p.state = 'grounded';
      if (!lowFx && qlv < 2 && pitDecals.length < 8) pitDecals.push({ wx: scroll + PX, a: 0.45 });
    } else if (air && !p.falling && !p.boosted) {
      p.state = p.vy < 0 ? 'rising' : 'falling';
    }

    // Spring-damper suspension + smooth pitch inertia
    const springF = -P.suspStiffness * p.suspY;
    p.suspVy = (p.suspVy + springF * dt) * Math.pow(P.suspDamping, dt);
    p.suspY = Math.max(-4, Math.min(7, p.suspY + p.suspVy * dt));
    const targetPitch = air ? Math.max(-0.18, Math.min(0.22, p.vy * 0.015)) : Math.min(0.08, sp * 0.003 + p.slopeMom * 0.45);
    p.pitch += (targetPitch - p.pitch) * Math.min(1, (air ? P.pitchLerpAir : P.pitchLerpGround) * dt);

    if (p.sq > 0) p.sq = Math.max(0, p.sq - 0.12 * dt);
    else if (p.sq < 0) p.sq = Math.min(0, p.sq + 0.035 * dt);
    p.air = air;
    if (p.inv > 0) p.inv -= dt;

    // Thruster & cosmetic trails
    const TR = ui.getTR();
    if (p.boosted) {
      if (p.vy < 0 && ((time * 2) | 0) % 4 === 0 && ghosts.length < 8) ghosts.push({ x: PX, y: p.y, l: 0, m: 16 });
      if (p.vy < -1 && ((time | 0) % 2 === 0)) {
        emit(PX, p.y, 1, { v: 1.6, vx: -sp * 0.25, vy: 2.4, m: 22, s: 4.2, c: 'rgba(160,210,190,.48)', sh: 'smoke', g: -0.03, add: false });
        emit(PX, p.y, 2, { v: 2.4, vx: -sp * 0.3, vy: 3.4, m: 15, s: 2.4, c: ['#fff3a0', '#38bdf8', '#ff6b2b'], sh: 'spark', g: 0.14 });
      }
    } else if (air && p.vy < -1) {
      emit(PX, p.y, lowFx ? 1 : 2, { v: 1.5, vy: 3, vx: -sp * 0.2, m: 14, s: 2.6, c: '#ffb347' });
    } else if (!air && !p.falling && Math.random() < (lowFx ? 0.18 : 0.36) * dt) {
      emit(PX - 4, G - 1, 1, { v: 1.2, vx: -sp * 0.5, vy: -1.1, m: 18, s: 2.2, c: dp, sh: 'dust' });
    }
    if (TR && TR.id !== 'tr_none' && !p.falling && qlv < 3) {
      const trRate = air ? 1 : ((time | 0) % 2 === 0 ? 1 : 0);
      if (trRate && Math.random() < (p.boosted ? 0.95 : air ? 0.7 : 0.45) * dt) {
        const tc = TR.rb ? `hsl(${(time * 6 | 0) % 360},90%,65%)` : TR.c[(Math.random() * TR.c.length) | 0];
        emit(PX - 8, p.y - (air ? 6 : 12), p.boosted ? 2 : 1, { v: 1.4, vx: -sp * 0.45, vy: air ? 0.8 : -0.3, m: air ? 18 : 13, s: p.boosted ? 3.4 : 2.4, c: tc, sh: TR.sh || 'spark', g: 0.02 });
      }
    }

    const stepCycle = Math.floor(p.wheel / Math.PI);
    if (!air && !p.falling && stepCycle !== lastStepW) { lastStepW = stepCycle; if ((stepCycle & 1) === 0) AUDIO.sfx.step(); }

    // Spawning & Obstacles update
    if (extraDelay > 0) extraDelay -= dt;
    trySpawn(d);

    const obsCtx = {
      mv, sp, time, qlv, emit, sfx: AUDIO.sfx, onScreen: true,
      slopeAt: slope,
      nearGapAhead: x => {
        let md = 1e9;
        for (const gp of gaps) { const dGap = (gp.wx - scroll) - x; if (dGap > 0 && dGap < md) md = dGap; }
        return md < 1e8 ? md : null;
      }
    };
    for (let i = 0; i < ob.length; i++) OBSTACLES.updateObstacle(ob[i], dt, obsCtx);
    for (let i = 0; i < pk.length; i++) pk[i].x -= mv * dt;
    for (let i = 0; i < en.length; i++) en[i].x -= mv * dt;

    // Energy cells: fixed in the world, scroll with the ground, collected only by touching the robot.
    // (No magnet / no pulling. The Collector Reach upgrade only makes the scoop wider.)
    /* MJ-PICKUP-V2 */
    const reach = ui.magnetRad(), pGy = hy(PX);
    const fy0 = prevY + pGy, fy1 = p.y + pGy;                // robot feet height (before / after this step)
    const bL = PX - 12 - reach, bR = PX + 12 + reach;
    const bT = Math.min(fy0, fy1) - 42 - reach, bB = Math.max(fy0, fy1) + 2 + reach;
    const travel = mv * dt, CELL_R = 11;
    for (let i = 0; i < en.length; i++) {
      const s = en[i];
      const wy = s.y + hy(s.x);                              // same height the renderer draws it at
      // swept test: the cell travelled `travel` px leftwards this step, so it can never skip through the robot
      const nx = Math.max(bL, Math.min(s.x, bR + travel)), ny = Math.max(bT, Math.min(wy, bB));
      const ddx = s.x - nx, ddy = wy - ny;
      if (ddx * ddx + ddy * ddy < CELL_R * CELL_R) {
        s.dead = true; const dbl = Math.random() < ui.luckyCoinChance() ? 2 : 1;
        sparks += dbl; ui.addCoins(dbl); happyEyeT = 20;
        if (coinFlushT <= 0) coinFlushT = 120;
        pops.push({ x: PX + 14, y: s.y + hy(PX), l: 0, t: dbl > 1 ? '+2' + (mult > 1 ? ' ×' + mult : '') : (mult > 1 ? '+1 ×' + mult : '+1'), col: dbl > 1 ? '#34f5a8' : mult >= 3 ? '#fff3a0' : '#ffd166' });
        emit(PX + 6, s.y, Math.min(16, 5 + mult * 3), { v: 3.5 + mult, vx: -sp * 0.15, vy: -1.2, m: 16 + mult * 3, s: 2.2, c: ['#fffbeb', '#ffd166', '#34f5a8'], sh: 'spark', g: 0.05 });
        AUDIO.sfx.coin(mult);
      }
    }
    compactInPlace(en, s => !s.dead && s.x > -30);

    // Swept Collision checks
    for (let i = 0; i < ob.length; i++) {
      if (p.inv > 0) break;
      const o = ob[i];
      const dx = Math.abs(o.x - o.px0), dy = Math.abs(p.y - prevY);
      const slices = Math.max(1, Math.ceil(Math.max(dx, dy) / 4));
      let collided = false;
      for (let sl = 1; sl <= slices; sl++) {
        const f = sl / slices;
        if (OBSTACLES.hitAt(o, o.px0 + (o.x - o.px0) * f, prevY + (p.y - prevY) * f)) { collided = true; break; }
      }
      if (collided) {
        if ((p.shield | 0) > 0) {
          director.hits++;
          streak = Math.floor(streak * ui.comboKeepPct()); mult = Math.min(5, 1 + (streak / 6 | 0));
          p.shield--; p.inv = 70; o.dead = true;
          secondaryPhysics.spawnDebrisBurst(o.x + o.w * 0.5, o.y + o.h * 0.5, o.w, o.h, sp, '#34f5a8', '#ffd166', 7);
          emit(PX, p.y - 24, 14, { v: 7.8, vx: -sp * 0.12, vy: -1.5, m: 28, s: 4.2, c: ['#34f5a8', '#a7f3d0', '#ffffff'], sh: 'shard', spin: 0.45, g: 0.16 });
          rings.push({ x: PX, y: p.y - 24 + hy(PX), r: 22, rm: 62, l: 0, m: 20, c: '#34f5a8' });
          AUDIO.sfx.shield(); AUDIO.hap(22, ui.noMotion());
          shake = ui.noMotion() ? 0 : 9;
        } else return die('hit');
      }
    }

    // Shield Battery Pickups (no pulling; touch the battery to take it)
    const maxSh = ui.maxShieldCharges();
    for (let i = 0; i < pk.length; i++) {
      const o = pk[i];
      const oy = o.y + hy(o.x + 10);                         // same height the renderer draws it at
      if (bL < o.x + o.w + travel + 4 && bR > o.x - 4 && bT < oy + o.h + 4 && bB > oy - 4) {
        o.dead = true; p.shield = Math.min(maxSh, (p.shield | 0) + 1); dist += 300; happyEyeT = 24;
        emit(o.x + 10, o.y + 15, 16, { v: 8, m: 30, s: 2.4, c: A(1, 70), sh: 'spark' });
        AUDIO.sfx.pick();
        toast = { t: 75, m: 75, text: maxSh > 1 ? `SHIELD ${p.shield}/${maxSh} +30` : 'SHIELD ONLINE +30', col: '#34f5a8' };
      }
    }

    scoreLogic();
    compactInPlace(ob, o => !o.dead && o.x + o.w > -10);
    compactInPlace(pk, o => !o.dead && o.x + o.w > -10);
    compactInPlace(gaps, gp => gp.wx + gp.w - scroll > -160);
    compactInPlace(pitDecals, dc => dc.wx - scroll > -30 && dc.a > 0);

    tutSuperShown = false;
    if (ui.getTutSuper() < 3) {
      const nxtTall = ob.find(o => OBSTACLES.DEF[o.id] && OBSTACLES.DEF[o.id].tall && o.x > PX && (o.x - PX) / sp < 78);
      if (nxtTall) tutSuperShown = true;
    }
    if (worldCard) { worldCard.t -= dt; if (worldCard.t <= 0) worldCard = null; }
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  }

  function targetWorldIdx() { return debugWorld !== null ? (debugVariant * 10 + debugWorld) : WORLDS_MOD.worldForLv(lv); }
  function previewWorld(idx) {
    debugWorld = idx;
    const key = debugVariant * 10 + idx;
    if (key !== bgCur) {
      bgPrev = bgCur; bgCur = key; bgFade = 0; fadeWipe = 1;
      worldCaches.sync(bgCur, bgPrev, builtScale);
      AUDIO.ambSync(bgCur, st === 'run' || DEBUG, false);
    }
  }

  function update(dt) {
    if (st === 'over' && hitStopUntil > performance.now()) return;
    if (st === 'over' && deathSlowT > 0) { dt *= CONFIG.vfx.deathSlowScale; deathSlowT = Math.max(0, deathSlowT - 0.5); }
    else if (st === 'run' && apexSlowT > 0) { dt *= CONFIG.physics.boostSlowScale; apexSlowT = Math.max(0, apexSlowT - dt); }
    if (DEBUG && dbgSlowMo) dt *= 0.4;

    time += dt;
    if (st === 'idle') h0 = scroll;
    if (st === 'run') runUpdate(dt);
    if (st === 'over' && deathCause === 'fall' && fallAnimT > 0) { fallAnimT -= dt; p.vy += 0.6 * dt; p.y += p.vy * dt; p.fallRot += 0.14 * dt; }

    secondaryPhysics.step(dt, st === 'run' ? mv : 0);

    const scrollStep = (st === 'run' && countdownT <= 0 ? mv : st === 'idle' ? 1.1 : 0) * dt;
    scroll += scrollStep;
    const wSlip = (p.air && st === 'run') ? CONFIG.physics.wheelAirFreeSpin : 1;
    p.wheel += ((st === 'run' && countdownT <= 0 ? sp : st === 'idle' ? 1.1 : 0) * wSlip * dt) / 8;

    // Verlet antenna cord driven by robot velocity + speed wind
    const windX = -(st === 'run' ? Math.min(0.45, sp * 0.025) : 0.05);
    const gravAnt = -0.22 - Math.max(-0.15, Math.min(0.25, p.vy * 0.018));
    PHYSICS.stepVerletChain(antennaChain, 3, -45, windX, gravAnt, dt);

    for (let i = 0; i < ghosts.length; i++) ghosts[i].l += dt;
    compactInPlace(ghosts, q => q.l < q.m);
    for (let i = 0; i < pitDecals.length; i++) pitDecals[i].a = Math.max(0, pitDecals[i].a - 0.004 * dt);
    for (let i = 0; i < pops.length; i++) pops[i].l += dt;
    compactInPlace(pops, q => q.l < 30);
    for (let i = 0; i < rings.length; i++) rings[i].l += dt;
    compactInPlace(rings, r => r.l < r.m);
    if (chromT > 0) chromT = Math.max(0, chromT - dt);

    // Particle pool with terrain collision & curl turbulence on smoke
    const isStorm = WORLDS_MOD.worldInfo(bgCur).varId === 2;
    for (let i = 0; i < PT_POOL.length; i++) {
      const q = PT_POOL[i];
      if (!q.on) continue;
      if (q.sh === 'smoke') {
        noise.curl(q.x * 0.025, q.y * 0.025 + time * 0.02, curlTmp);
        q.vx += curlTmp.x * 0.06 * dt;
        q.vy += curlTmp.y * 0.04 * dt;
      }
      if (isStorm) q.vx -= 0.04 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += q.g * dt;
      q.rot += q.rv * dt;
      if (q.bounce && q.vy > 0) {
        const gy = G + hy(q.x);
        if (q.y >= gy && !gapUnder(q.x)) {
          q.y = gy;
          q.vy *= -0.42;
          q.vx *= 0.78;
        }
      }
      q.l += dt;
      if (q.l >= q.m) { q.on = false; ptCount--; }
    }

    if (shake > 0.1) shake *= Math.pow(0.88, dt); else shake = 0;
    if (flash > 0) flash = Math.max(0, flash - 0.04 * dt);

    const tw = targetWorldIdx();
    if (tw !== bgCur) { bgPrev = bgCur; bgCur = tw; bgFade = 0; fadeWipe = 1; worldCaches.sync(bgCur, bgPrev, builtScale); AUDIO.ambSync(bgCur, st === 'run' || DEBUG, false); }
    if (fadeWipe > 0) fadeWipe = Math.max(0, fadeWipe - 0.045 * dt);

    const wi = WORLDS_MOD.worldInfo(tw), ht = WORLDS_MOD.HUES[wi.idx];
    hue += (ht - hue) * Math.min(1, 0.04 * dt);
    if (Math.abs(ht - hue) < 0.3) hue = ht;
    const hr = Math.round(hue);
    if (hr !== hueShown) { hueShown = hr; document.documentElement.style.setProperty('--h', hr); }
  }

  // ---------------- FIXED-STEP LOOP & AUTO QUALITY ----------------

  let ppy = G, pscroll = 0, ptime = 0, pwheel = 0, prt = 0, acc = 0, lastTs = performance.now();
  function snap() {
    for (let i = 0; i < ob.length; i++) ob[i].px = ob[i].x;
    for (let i = 0; i < pk.length; i++) pk[i].px = pk[i].x;
    for (let i = 0; i < en.length; i++) en[i].px = en[i].x;
    for (let i = 0; i < PT_POOL.length; i++) { const q = PT_POOL[i]; if (q.on) { q.px = q.x; q.py = q.y; } }
    ppy = p.y; pscroll = scroll; ptime = time; pwheel = p.wheel; prt = rt;
  }

  function renderInterpolated(a) {
    const ry = p.y, rs = scroll, rtm = time, rw = p.wheel;
    p.y = ppy + (p.y - ppy) * a; scroll = pscroll + (scroll - pscroll) * a; time = ptime + (time - ptime) * a; p.wheel = pwheel + (p.wheel - pwheel) * a;
    for (let i = 0; i < ob.length; i++) { const o = ob[i]; o.rx = o.x; if (o.px !== undefined) o.x = o.px + (o.x - o.px) * a; }
    for (let i = 0; i < pk.length; i++) { const o = pk[i]; o.rx = o.x; if (o.px !== undefined) o.x = o.px + (o.x - o.px) * a; }
    for (let i = 0; i < en.length; i++) { const s = en[i]; s.rx = s.x; if (s.px !== undefined) s.x = s.px + (s.x - s.px) * a; }
    for (let i = 0; i < PT_POOL.length; i++) { const q = PT_POOL[i]; if (q.on) { q.rx = q.x; q.ry = q.y; q.x = q.px + (q.x - q.px) * a; q.y = q.py + (q.y - q.py) * a; } }

    renderer.drawFrame(c, {
      canvas: cv, cvW: cv.width, cvH: cv.height, dpr, scale, W, VH, oy, viewW, viewH,
      scroll, time, qlv, shake, flash, noMotion: ui.noMotion(),
      bgCur, bgPrev, bgFade, fadeWipe, worldCaches, builtScale,
      hy, slope, gapUnder, gaps, ob, pk, en, pops, rings, ghosts, pitDecals,
      PT_POOL, ptCount, sp, p, SK: ui.getSK(), TY: ui.getTY(), EY: ui.getEY(), TR: ui.getTR(),
      chromT, spLinesT, secondaryPhysics, antennaChain, happyEyeT, nearMissT, hue,
      debug: DEBUG, debugWorld, dbgHitbox, dbgBot, dbgFps, dbgTelemetry, seed: runSeed,
      beatPulse: AUDIO.getBeatPulse(ui.noMotion()),
      audioDebug: (DEBUG && (dbgFps || dbgTelemetry)) ? AUDIO.getDebug() : null,
      wallet: ui.getWallet(), superSt, superCd, superFlash, superFlashCol, rechargeSec: ui.rechargeSec(),
      mult, rival, tutSuperShown, tutSuper: ui.getTutSuper(), worldCard, toast,
      runState: st, deathCause, ema, gfxMode: ui.getGfxMode(), countdownT, A,
      onBolt: slot => { if (slot !== lastBoltSlot && st === 'run') { lastBoltSlot = slot; AUDIO.sfx.thunder(); } }
    });

    p.y = ry; scroll = rs; time = rtm; p.wheel = rw;
    for (let i = 0; i < ob.length; i++) ob[i].x = ob[i].rx;
    for (let i = 0; i < pk.length; i++) pk[i].x = pk[i].rx;
    for (let i = 0; i < en.length; i++) en[i].x = en[i].rx;
    for (let i = 0; i < PT_POOL.length; i++) { const q = PT_POOL[i]; if (q.on) { q.x = q.rx; q.y = q.ry; } }
  }

  function perf(ms) {
    const mQ = ui.minQlv();
    if (qlv < mQ) qlv = mQ;
    if (st !== 'run' || document.hidden) { cool = Math.max(cool, 60); return; }
    if (ui.getGfxMode() !== 'auto' && ui.getGfxMode() !== 'high') {
      if (qlv !== mQ) { qlv = mQ; resize(); }
      return;
    }
    ms = Math.min(ms, 100);
    if (ms > 4 && ms < baseMs) baseMs = ms;
    ema += (ms - ema) * 0.08;
    cool--;
    if (cool <= 0 && qlv < 3 && ema > baseMs * 1.55) { qlv++; cool = 180; recovCool = 300; ema = baseMs; }
    else if (qlv > mQ && ema < baseMs * 1.18) { recovCool--; if (recovCool <= 0) { qlv--; recovCool = 240; cool = 180; } }
    else if (qlv > mQ) { recovCool = Math.min(260, recovCool + 1); }
  }

  let jsWorkMs = 0;
  function loop(ts) {
    const ms = ts - lastTs, dt = Math.max(0, Math.min(ms / 16.667, 3));
    lastTs = ts;
    const tCpu0 = performance.now();
    perf(ms);
    if (bgFade < 1) {
      const dur = (DEBUG && debugWorld !== null) ? 240 : 850;
      bgFade = Math.min(1, bgFade + Math.min(250, Math.max(0, ms)) / dur);
      if (bgFade >= 1) { bgPrev = -1; worldCaches.sync(bgCur, bgCur, builtScale); worldCaches.queueWarm(WORLDS_MOD.worldForLv(lv + 1), builtScale); }
    }
    if (st !== 'paused') {
      acc += dt; let n = 0;
      while (acc >= STEP && n < 8) { snap(); update(st === 'run' ? STEP * pace : STEP); acc -= STEP; n++; }
      if (n >= 8) acc = 0;
    } else acc = 0;

    const alpha = st === 'paused' ? 0 : acc / STEP;
    AUDIO.tick();
    renderInterpolated(alpha);
    if (st === 'run') syncHud(false, prt + (rt - prt) * alpha);

    if (zoomCacheCool > 0) zoomCacheCool--;
    else if (!worldCaches.hasWarmJob() && bgFade >= 1 && Math.abs(lastTargetW - camW) < 1.5) {
      const ns = cacheScaleNow();
      if (Math.abs(ns - builtScale) / builtScale > 0.14) {
        builtScale = ns; zoomCacheCool = 180;
        worldCaches.rebuildAll(bgCur, WORLDS_MOD.worldForLv(lv + 1), builtScale, cv.width, cv.height);
      }
    }
    if (worldCaches.hasWarmJob() && (st !== 'run' || ms < 15)) worldCaches.stepWarm(bgCur, bgPrev);
    jsWorkMs = performance.now() - tCpu0;
    requestAnimationFrame(loop);
  }

  // ---------------- EVENTS BINDING ----------------

  const isJ = k => k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W';
  const isD = k => k === 'ArrowDown' || k === 's' || k === 'S';

  addEventListener('keydown', e => {
    if (ui.isModalOpen()) {
      if (e.key === 'Escape' || ((e.key === 'l' || e.key === 'L') && $('#lb') && $('#lb').classList.contains('open'))) ui.closeModals();
      if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && e.target.tagName === 'INPUT') {
      if (e.key === 'Enter' && e.target.id === 'nm') { e.preventDefault(); press(); release(); }
      return;
    }
    const k = e.key;
    if (isJ(k) || isD(k)) e.preventDefault();
    if (e.repeat) return;
    if (isJ(k)) { keyJumpHeld = true; press(); }
    else if (isD(k)) { AUDIO.ensureAudio(); keyFastFallHeld = true; }
    else if (k === 'p' || k === 'P') togglePause(false);
    else if (k === 'Escape') {
      if (ui.isAnyFs()) { e.preventDefault(); ui.exitFullscreen(); }
      else togglePause(false);
    }
    else if (k === 'f' || k === 'F') { e.preventDefault(); ui.toggleFullscreen(); }
    else if (k === 'm' || k === 'M') ui.setMute(!ui.cfg.muted);
    else if (k === 'g' || k === 'G') {
      const gm = ui.cycleGfx(); qlv = gm === 'auto' ? 0 : ui.minQlv(); cool = 180; resize();
      if (st === 'run' || DEBUG) toast = { t: 70, m: 70, text: 'GRAPHICS: ' + gm.toUpperCase(), col: '#a5f3fc' };
    } else if (k === 'l' || k === 'L') ui.openBoard();
    else if (DEBUG && k >= '0' && k <= '9') previewWorld(k === '0' ? 9 : +k - 1);
    else if (DEBUG && (k === 'v' || k === 'V')) { debugVariant = (debugVariant + 1) % 3; if (debugWorld === null) debugWorld = bgCur % 10; previewWorld(debugWorld); }
    else if (DEBUG && (k === 't' || k === 'T')) { if (st === 'run' && forceSpawnById('tesla')) toast = { t: 55, m: 55, text: 'DBG: TALL HAZARD', col: '#fde047' }; }
    else if (DEBUG && (k === 'o' || k === 'O')) { if (st === 'run' && forceSpawnById('pit')) toast = { t: 55, m: 55, text: 'DBG: PIT', col: '#38bdf8' }; }
    else if (DEBUG && (k === 'h' || k === 'H')) { dbgHitbox = !dbgHitbox; toast = { t: 55, m: 55, text: 'HITBOXES: ' + (dbgHitbox ? 'ON' : 'OFF'), col: '#f472b6' }; }
    else if (DEBUG && (k === 'b' || k === 'B')) { dbgBot = !dbgBot; toast = { t: 55, m: 55, text: 'AUTO-BOT: ' + (dbgBot ? 'ON' : 'OFF'), col: '#34d399' }; }
    else if (DEBUG && (k === 'u' || k === 'U')) { dbgFps = !dbgFps; }
    else if (DEBUG && (k === 'k' || k === 'K')) { dbgTelemetry = !dbgTelemetry; dbgFps = dbgFps || dbgTelemetry; }
    else if (DEBUG && (k === 'z' || k === 'Z')) { dbgSlowMo = !dbgSlowMo; toast = { t: 55, m: 55, text: 'SLOW-MO: ' + (dbgSlowMo ? '0.4x' : 'OFF'), col: '#fde047' }; }
    else if (DEBUG && k === '[') { dbgPickerIdx = (dbgPickerIdx - 1 + ALL_OBS_IDS.length) % ALL_OBS_IDS.length; const id = ALL_OBS_IDS[dbgPickerIdx]; if (st === 'run') forceSpawnById(id); toast = { t: 65, m: 65, text: 'SPAWN: ' + id.toUpperCase(), col: '#a5f3fc' }; }
    else if (DEBUG && k === ']') { dbgPickerIdx = (dbgPickerIdx + 1) % ALL_OBS_IDS.length; const id = ALL_OBS_IDS[dbgPickerIdx]; if (st === 'run') forceSpawnById(id); toast = { t: 65, m: 65, text: 'SPAWN: ' + id.toUpperCase(), col: '#a5f3fc' }; }
  });

  addEventListener('keyup', e => {
    if (isJ(e.key)) keyJumpHeld = false;
    else if (isD(e.key)) keyFastFallHeld = false;
  });

  function bindJumpSurface(el) {
    if (!el) return;
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { if (el.setPointerCapture && e.pointerId !== undefined) el.setPointerCapture(e.pointerId); } catch (err) {}
      press(e);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave'].forEach(ev => {
      el.addEventListener(ev, release);
    });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  bindJumpSurface(cv);
  bindJumpSurface($('#tj'));
  if ($('#ov')) {
    $('#ov').addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.target.closest('button,input')) return; press(e); });
    $('#ov').addEventListener('pointerup', release);
  }
  if ($('#go')) $('#go').addEventListener('click', () => { press(); release(); $('#go').blur(); });
  if ($('#pz')) $('#pz').addEventListener('click', e => { if (st === 'run' || st === 'paused') togglePause(false); e.target.blur(); });
  if ($('#gfx')) $('#gfx').addEventListener('click', e => {
    e.target.blur();
    const gm = ui.cycleGfx(); qlv = gm === 'auto' ? 0 : ui.minQlv(); cool = 180; resize();
    if (st === 'run' || DEBUG) toast = { t: 70, m: 70, text: 'GRAPHICS: ' + gm.toUpperCase(), col: '#a5f3fc' };
  });

  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, () => AUDIO.ensureAudio(), { passive: true, capture: true }));
  addEventListener('blur', () => { clearInputs(); ui.saveCoins(); if (performance.now() < fsTransitionUntil) return; if (st === 'run') togglePause(true); else AUDIO.music.pause(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearInputs(); ui.saveCoins();
      if (performance.now() < fsTransitionUntil) return;
      if (st === 'run') togglePause(true); else AUDIO.music.pause();
    } else if (st === 'run' && !ui.cfg.muted) {
      AUDIO.ensureAudio();
    }
  });
  addEventListener('orientationchange', () => { clearInputs(); if (performance.now() >= fsTransitionUntil && st === 'run') togglePause(true); setTimeout(resize, 120); });
  addEventListener('pagehide', () => ui.saveCoins());
  addEventListener('beforeunload', () => ui.saveCoins());

  // Debug toolbar & API for QA automation / ?debug=1 inspection
  if (DEBUG) {
    const bar = document.createElement('div');
    bar.className = 'rn-dbg-bar';
    bar.innerHTML = `<span class="k">SEED:${runSeed}</span>
      <select id="dbgObsSel" aria-label="Force spawn obstacle">${ALL_OBS_IDS.concat(['pit']).map(id => `<option value="${id}">${id.toUpperCase()}</option>`).join('')}</select>
      <button type="button" class="mini" id="dbgSpawnBtn">Spawn</button>
      <button type="button" class="mini" id="dbgBotBtn">Bot</button>
      <button type="button" class="mini" id="dbgHbBtn">Hitbox</button>
      <button type="button" class="mini" id="dbgSlowBtn">0.4x</button>
      <button type="button" class="mini" id="dbgTelBtn">Tel</button>`;
    const card = $('.card');
    if (card) card.appendChild(bar);
    const wire = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', e => { e.target.blur(); fn(); }); };
    wire('#dbgSpawnBtn', () => { const sel = $('#dbgObsSel'); if (sel && st === 'run') forceSpawnById(sel.value); });
    wire('#dbgBotBtn', () => { dbgBot = !dbgBot; });
    wire('#dbgHbBtn', () => { dbgHitbox = !dbgHitbox; });
    wire('#dbgSlowBtn', () => { dbgSlowMo = !dbgSlowMo; });
    wire('#dbgTelBtn', () => { dbgTelemetry = !dbgTelemetry; dbgFps = !dbgFps; });

    root.__RN_DEBUG = {
      getState: () => ({
        st, lv, rt, sp, pace, W, VH, oy, seed: runSeed,
        qlv, ema, jsWorkMs, bgCur, superSt, superCd,
        player: { ...p }, activePointers: activePointers.size,
        obCount: ob.length, gapCount: gaps.length, enCount: en.length,
        statSuper, statGaps, sparks, score: (dist / 10 | 0) + bonus, deathCause
      }),
      forceSpawn: forceSpawnById,
      previewWorld: (idx, v) => { debugVariant = v || 0; previewWorld(idx); },
      setBot: v => { dbgBot = !!v; },
      setHitbox: v => { dbgHitbox = !!v; },
      setTelemetry: v => { dbgTelemetry = !!v; dbgFps = !!v; },
      getAudioDebug: AUDIO.getDebug,
      resetAudioStats: AUDIO.resetStats,
      renderOfflineAudio: AUDIO.renderOfflineBars
    };
  }

  // Boot!
  reset();
  resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(cv);
  else addEventListener('resize', resize);
  syncHud(true);
  ui.showOv('idle');
  requestAnimationFrame(loop);
})(typeof window !== 'undefined' ? window : globalThis);
