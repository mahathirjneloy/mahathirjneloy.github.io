/**
 * js/renderer.js
 * Zero-GC Canvas 2D renderer: parallax worlds, PCB ground traces, pre-baked robot parts,
 * expressive Bhombola, hex shield, Verlet antenna, Matter.js ragdoll/debris,
 * colliding particles with curl-noise smoke, bloom, and debug overlays.
 */
(function (root) {
  'use strict';

  const CONFIG = root.RN.CONFIG;
  const WORLDS_MOD = root.RN.WORLDS;
  const OBSTACLES = root.RN.OBSTACLES;

  const G = CONFIG.world.G;
  const PX = CONFIG.world.PX;
  const TAU = CONFIG.world.TAU;
  const SPR = WORLDS_MOD.SPR;
  const WORLDS = WORLDS_MOD.WORLDS;

  // Reusable zero-GC buffers
  const MAX_GX = 180;
  const gX = new Float64Array(MAX_GX);
  const gY = new Float64Array(MAX_GX);
  let gLen = 0;

  // Bloom queue (zero GC)
  const BQ = Array.from({ length: 64 }, () => ({ t: 0, spr: null, x: 0, y: 0, w: 0, h: 0, a: 1, col: '#fff', x2: 0, y2: 0, lw: 2 }));
  let bqLen = 0;

  let bloomCv = null, bloomCtx = null, bloomTmp = null, bloomTmpCtx = null;
  let chromCv = null, chromCtx = null;

  // Pre-baked robot body/head cache per skin id
  const skinSpriteCache = new Map();

  function rrPath(c, x, y, w, h, r) {
    r = Math.min(r || 0, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
    c.beginPath();
    if (c.roundRect) { c.roundRect(x, y, w, h, r); return; }
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  function rimFill(c, fillCol, lwIn) {
    const lw = lwIn || 2.2;
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = lw + 2.4; c.stroke();
    c.strokeStyle = '#050a11'; c.lineWidth = lw; c.stroke();
    if (fillCol) { c.fillStyle = fillCol; c.fill(); }
  }

  function star(c, x, y, n, r, q) {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i * Math.PI) / n - Math.PI * 0.5, d = i % 2 ? q : r;
      c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    c.closePath(); c.fill();
  }

  function bakeSkinSprite(SK) {
    const cv = document.createElement('canvas');
    cv.width = 96; cv.height = 112; // 2x resolution around robot local origin (48, 96)
    const g = cv.getContext('2d');
    g.scale(2, 2);
    g.translate(24, 52);
    // Backpack jet pod
    rrPath(g, -16, -27, 6, 12, 2.5); rimFill(g, SK.b[0], 2);
    // Main torso with 3-stop gradient
    let gr = g.createLinearGradient(-12, -30, 12, -12);
    gr.addColorStop(0, SK.h[1]); gr.addColorStop(0.35, SK.b[1]); gr.addColorStop(1, SK.b[0]);
    rrPath(g, -12, -30, 24, 18, 5); rimFill(g, gr, 2.6);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.stroke();
    // Head
    gr = g.createLinearGradient(-10, -45, 10, -31);
    gr.addColorStop(0, SK.h[0]); gr.addColorStop(1, SK.h[1]);
    rrPath(g, -10, -45, 20, 15, 5); rimFill(g, gr, 2.6);
    g.strokeStyle = 'rgba(255,255,255,.38)'; g.lineWidth = 1; g.stroke();
    // Visor glass
    g.fillStyle = '#06100d'; rrPath(g, -8, -42, 16, 9, 3); g.fill();
    g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(-7, -41); g.lineTo(1, -41); g.lineTo(-2, -38); g.lineTo(-7, -38); g.closePath(); g.fill();
    // Crown for Gold King
    if (SK.crown) {
      g.beginPath(); g.moveTo(-9, -44); g.lineTo(-10, -54); g.lineTo(-6, -49); g.lineTo(-3, -56); g.lineTo(0, -49); g.lineTo(4, -54); g.lineTo(3, -44); g.closePath();
      g.strokeStyle = '#050b0e'; g.lineWidth = 2.2; g.stroke(); g.fillStyle = '#ffd700'; g.fill();
    }
    return cv;
  }

  function getSkinSprite(SK) {
    if (SK.rb) return null; // rainbow animates hue dynamically
    let cv = skinSpriteCache.get(SK.id);
    if (!cv) {
      cv = bakeSkinSprite(SK);
      skinSpriteCache.set(SK.id, cv);
    }
    return cv;
  }

  function createRenderer(ctxProvider) {
    const snapPx = (v, dpr, scale) => {
      const k = dpr * scale;
      return k > 0 ? Math.round(v * k) / k : v;
    };

    function bqSpr(spr, x, y, r, a, qlv) {
      if (qlv > 1 || bqLen >= BQ.length || !spr) return;
      const q = BQ[bqLen++]; q.t = 0; q.spr = spr; q.x = x; q.y = y; q.w = r * 2; q.h = r * 2; q.a = a === undefined ? 1 : a;
    }

    function bqLine(x1, y1, x2, y2, col, lw, a, qlv) {
      if (qlv > 1 || bqLen >= BQ.length) return;
      const q = BQ[bqLen++]; q.t = 1; q.x = x1; q.y = y1; q.x2 = x2; q.y2 = y2; q.col = col; q.lw = lw || 4; q.a = a === undefined ? 0.8 : a;
    }

    function resizePost(wPx, hPx) {
      const bw = Math.max(64, Math.round(wPx * 0.25)), bh = Math.max(32, Math.round(hPx * 0.25));
      if (!bloomCv) { bloomCv = document.createElement('canvas'); bloomCtx = bloomCv.getContext('2d'); }
      if (!bloomTmp) { bloomTmp = document.createElement('canvas'); bloomTmpCtx = bloomTmp.getContext('2d'); }
      if (bloomCv.width !== bw || bloomCv.height !== bh) {
        bloomCv.width = bw; bloomCv.height = bh;
        bloomTmp.width = Math.max(32, bw >> 1); bloomTmp.height = Math.max(16, bh >> 1);
      }
      const cw = Math.max(128, wPx >> 1), ch = Math.max(64, hPx >> 1);
      if (!chromCv) { chromCv = document.createElement('canvas'); chromCtx = chromCv.getContext('2d'); }
      if (chromCv.width !== cw || chromCv.height !== ch) { chromCv.width = cw; chromCv.height = ch; }
    }

    function drawTyre(c, TY, SK, sp, wheel) {
      const rim = TY.rim || SK.e || '#34d399';
      c.save(); c.translate(0, -8);
      c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.arc(0, 0, 10.2, 0, TAU); c.fill();
      c.fillStyle = '#080c0d'; c.beginPath(); c.arc(0, 0, 8.4, 0, TAU); c.fill();
      c.strokeStyle = rim; c.lineWidth = 2; c.stroke();
      if (sp > 10) { c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.2; c.beginPath(); c.arc(0, 0, 5.6, 0, Math.PI * 1.3); c.stroke(); }
      c.rotate(wheel); c.fillStyle = rim;
      if (TY.tread) for (let i = 0; i < 8; i++) { c.fillRect(-1.5, -10, 3, 3); c.rotate(TAU / 8); }
      if (TY.star) star(c, 0, 0, 5, 6.5, 2.6);
      else if (TY.ring) { c.beginPath(); c.arc(0, 0, 4.2, 0, TAU); c.stroke(); c.fillRect(-1, -6, 2, 3); }
      else { c.lineWidth = 1.5; for (let i = 0; i < TY.k; i++) { c.rotate(TAU / TY.k); c.beginPath(); c.moveTo(0, 0); c.lineTo(6, 0); c.stroke(); } }
      c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 1.7, 0, TAU); c.fill();
      c.restore();
    }

    function drawEyes(c, st) {
      const { p, SK, EY, time, hue, happyEyeT, nearMissT, ob } = st;
      const col = SK.e || `hsla(${Math.round(hue)},80%,66%,1)`, y = -37.5, id = EY.id;
      const eh = (time % 180) < 6 ? 1 : 4;
      let lx = 0;
      if (ob && ob.length) { const nxt = ob.find(o => o.x > PX); if (nxt) lx = nxt.y < G - 50 ? 1.1 : 0.8; }
      c.fillStyle = col; c.strokeStyle = col; c.save(); c.translate(lx * 0.8, 0);
      if (p.falling) { c.beginPath(); c.arc(-3.8, y, 2.8, 0, TAU); c.arc(3.8, y, 2.8, 0, TAU); c.fill(); c.restore(); return; }
      if (nearMissT > 0) { c.lineWidth = 1.6; c.beginPath(); c.arc(-4, y, 2.6, 0, TAU); c.arc(3.8, y, 2.6, 0, TAU); c.stroke(); c.restore(); return; }
      if (p.eyeSquint > 0 || p.boosted) { for (const x of [-4, 3.5]) star(c, x, y, 4, 3.6, 1.2); c.restore(); return; }
      if (happyEyeT > 0) { c.lineWidth = 1.9; for (const x of [-4, 3.5]) { c.beginPath(); c.arc(x, y + 1, 2.6, Math.PI, 0); c.stroke(); } c.restore(); return; }
      if (id === 'e_classic') { rrPath(c, -1, -40.5 + (4 - eh) / 2, 6, eh, 2); c.fill(); rrPath(c, -6.5, -40.5 + (4 - eh) / 2, 3, eh, 1.5); c.fill(); }
      else if (id === 'e_visor') { c.globalAlpha = 0.35; c.fillRect(-7, y - 1.5, 14, 3); c.globalAlpha = 1; c.fillRect(-7 + (Math.sin(time * 0.1) + 1) * 5, y - 2, 4, 4); }
      else if (eh < 2) { c.fillRect(-6, y, 4, 1); c.fillRect(2, y, 4, 1); }
      else for (const x of [-4, 3.5]) {
        if (id === 'e_round') { c.beginPath(); c.arc(x, y, 2.4, 0, TAU); c.fill(); }
        else if (id === 'e_angry') { const d = x < 0 ? 1 : -1; c.beginPath(); c.moveTo(x - 2.8 * d, y - 3); c.lineTo(x + 2.8 * d, y - 0.5); c.lineTo(x + 2.8 * d, y + 2); c.lineTo(x - 2.8 * d, y + 1); c.fill(); }
        else if (id === 'e_happy') { c.lineWidth = 1.8; c.beginPath(); c.arc(x, y + 1, 2.6, Math.PI, 0); c.stroke(); }
        else if (id === 'e_heart') { c.fillStyle = '#ff4d79'; c.beginPath(); c.moveTo(x, y + 3); c.bezierCurveTo(x - 5, y - 0.5, x - 2, y - 4.5, x, y - 1.5); c.bezierCurveTo(x + 2, y - 4.5, x + 5, y - 0.5, x, y + 3); c.fill(); }
        else star(c, x, y, 4, 3.6, 1.2);
      }
      c.restore();
    }

    function drawRobot(c, st, isMainCanvas) {
      const { p, SK, TY, time, sp, qlv, bgCur, dpr, scale, superSt, superCd, rechargeSec, antennaChain, runState, hue } = st;
      if (SK.rb) {
        const h = (time * 3 | 0) % 360;
        SK.b = [`hsl(${h},80%,24%)`, `hsl(${h},85%,55%)`];
        SK.h = [`hsl(${h},90%,92%)`, `hsl(${h},80%,70%)`];
        SK.e = `hsl(${(h + 180) % 360},95%,65%)`;
      }
      const air = p.y < G - 0.5;
      const blink = p.inv > 0 && (((p.inv / 4) | 0) % 2 === 1);
      const dy = Math.abs(p.y - G) < 1e-6 ? 0 : snapPx(p.y - G, dpr, scale);
      const py = G + dy;
      const rise = Math.max(0, G - p.y);
      const wi = WORLDS_MOD.worldInfo(bgCur);
      const darkW = wi.varId === 1 || wi.idx === 3 || wi.idx === 6 || wi.idx === 7 || wi.idx === 9;

      if (!p.falling && p.y <= G + 4 && isMainCanvas) {
        const shSc = Math.max(0.35, 1 - rise / 220), shX = PX + rise * 0.25;
        c.save(); c.globalAlpha = Math.max(0.14, 0.55 * shSc);
        c.drawImage(SPR.shadow, shX - 20 * shSc, G - 2, 40 * shSc, 9 * shSc);
        c.restore();
      }

      if (!blink) {
        const jStr = air && p.vy < -1.5 ? Math.min(0.15, (-p.vy) * 0.011) : 0;
        const sx = 1 + 0.22 * p.sq - jStr * 0.55, syAll = 1 - 0.22 * p.sq + jStr;
        c.save(); c.translate(PX, py);
        if (p.falling) c.rotate(p.fallRot || 0);
        else if (p.pitch) c.rotate(p.pitch);
        else if (air) c.rotate(Math.max(-0.16, Math.min(0.2, p.vy * 0.013)));
        else if (runState === 'run') c.rotate(Math.min(0.06, sp * 0.0028));
        c.scale(sx, syAll);

        // Thruster flame cone (no gradient alloc: layered translucent plasma cones!)
        if ((air && p.vy < -0.6) || p.boosted) {
          c.save(); c.globalCompositeOperation = 'lighter';
          const sup = !!p.boosted, flick = 0.85 + Math.random() * 0.3, f = (sup ? 28 : 11) * flick;
          c.fillStyle = sup ? 'rgba(56,189,248,.6)' : 'rgba(255,140,40,.55)';
          c.beginPath(); c.moveTo(sup ? -7.5 : -5, -2); c.lineTo(sup ? 7.5 : 5, -2); c.lineTo(0, f); c.closePath(); c.fill();
          c.fillStyle = 'rgba(255,255,255,.92)';
          c.beginPath(); c.moveTo(sup ? -3.5 : -2.4, -2); c.lineTo(sup ? 3.5 : 2.4, -2); c.lineTo(0, f * 0.55); c.closePath(); c.fill();
          if (sup) {
            for (let d = 1; d <= 3; d++) {
              const yD = d * (f * 0.25);
              c.beginPath(); c.moveTo(0, yD - 2.4); c.lineTo(2.4, yD); c.lineTo(0, yD + 2.4); c.lineTo(-2.4, yD); c.closePath(); c.fill();
            }
            if (isMainCanvas) bqSpr(SPR.gCyan, PX, py + 8, 22, 0.85, qlv);
          } else if (isMainCanvas) bqSpr(SPR.gOrange, PX, py + 5, 14, 0.55, qlv);
          c.restore();
        }

        // Hydraulic suspension strut + wheel
        const susp = p.suspY || 0;
        c.strokeStyle = '#94a3b8'; c.lineWidth = 2.2;
        c.beginPath(); c.moveTo(0, -8); c.lineTo(0, -14 + susp); c.stroke();
        drawTyre(c, TY, SK, sp, p.wheel);

        // Apply suspension compression to upper chassis
        c.translate(0, susp + (p.teeter || 0));
        if (!air && !p.falling) c.translate(0, -Math.abs(Math.sin(p.wheel * 1.5)) * 1.1);

        // Pre-baked body & head (or rainbow dynamic fallback)
        const cached = getSkinSprite(SK);
        if (cached) {
          c.drawImage(cached, -24, -52, 48, 56);
        } else {
          rrPath(c, -16, -27, 6, 12, 2.5); rimFill(c, SK.b[0], 2);
          rrPath(c, -12, -30, 24, 18, 5); rimFill(c, SK.b[1], 2.6);
          rrPath(c, -10, -45, 20, 15, 5); rimFill(c, SK.h[1], 2.6);
          c.fillStyle = '#06100d'; rrPath(c, -8, -42, 16, 9, 3); c.fill();
        }

        // Metallic sweep sheen on Gold / Carbon / Arctic / Stealth
        if (SK.crown || SK.id === 'arctic' || SK.id === 'carbon' || SK.id === 'stealth') {
          const ph = (time % 240) / 240;
          if (ph < 0.22) { c.fillStyle = 'rgba(255,255,255,.32)'; c.fillRect(-12 + (ph / 0.22) * 24, -29, 4, 16); }
        }

        // Chest oscilloscope LED screen
        c.fillStyle = '#05100e'; c.fillRect(-7, -25, 14, 6);
        c.strokeStyle = SK.e || `hsla(${Math.round(hue)},80%,60%,1)`; c.lineWidth = 1.2; c.beginPath();
        for (let x = -5; x <= 5; x += 2) {
          const wy = -22 + Math.sin(time * 0.28 + x * 0.9) * 1.6;
          x === -5 ? c.moveTo(x, wy) : c.lineTo(x, wy);
        }
        c.stroke();

        // 3 Boost Charge LEDs on chest (y=-17)
        const chgN = superSt === 'ready' || superSt === 'active' ? 3 : Math.floor((1 - superCd / Math.max(0.05, rechargeSec)) * 3);
        const pls = superSt === 'ready' ? (0.75 + 0.25 * Math.sin(time * 0.14)) : 1;
        [-6, -1, 4].forEach((lx, i) => {
          c.fillStyle = i < chgN ? `rgba(52,245,168,${pls})` : 'rgba(255,255,255,.22)';
          c.fillRect(lx, -17, 3.2, 2.2);
        });

        // Articulated swinging arm pod
        const armSwing = air ? -4 : (Math.sin(p.wheel) * 2.2);
        c.save(); c.translate(12, -24); c.rotate(armSwing * 0.1); rrPath(c, -2, -2, 6, 11, 3); rimFill(c, SK.b[1], 2.2); c.restore();

        // Expressive visor eyes
        drawEyes(c, st);

        // Headlamp beam in dark worlds
        if (darkW && qlv < 2 && isMainCanvas) {
          c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(220,255,245,.11)';
          c.beginPath(); c.moveTo(8, -38); c.lineTo(95, -54); c.lineTo(95, -20); c.closePath(); c.fill(); c.restore();
        }

        // Verlet antenna cord + glowing boost-status LED tip
        if (antennaChain && antennaChain.nodes.length >= 2) {
          const nd = antennaChain.nodes;
          c.lineCap = 'round';
          c.beginPath(); c.moveTo(nd[0].x, nd[0].y);
          for (let i = 1; i < nd.length; i++) c.lineTo(nd[i].x, nd[i].y);
          c.strokeStyle = '#050b0e'; c.lineWidth = 3; c.stroke();
          c.strokeStyle = '#cbd5e1'; c.lineWidth = 1.5; c.stroke();
          const tip = nd[nd.length - 1];
          const bRdy = superSt === 'ready' || superSt === 'active';
          c.fillStyle = '#050b0e'; c.beginPath(); c.arc(tip.x, tip.y, 3.6, 0, TAU); c.fill();
          c.fillStyle = st.superFlash > 0 && st.superFlashCol === '#ff4d6d' ? '#ff2e63' : (bRdy ? '#34f5a8' : '#64748b');
          c.beginPath(); c.arc(tip.x, tip.y, 2.4, 0, TAU); c.fill();
          if (bRdy && isMainCanvas) bqSpr(SPR.gGreen, PX + tip.x, py + tip.y, 9, 0.55, qlv);
        }

        if (wi.idx === 7 && qlv < 2 && isMainCanvas) {
          c.fillStyle = 'rgba(255,107,43,.18)'; rrPath(c, -12, -30, 24, 22, 5); c.fill();
        }
        c.restore();
      }

      // Hex-grid shimmer Shield Bubble
      if ((p.shield | 0) > 0) {
        const rpl = 31 + Math.sin(time * 0.15) * 1.5, ch = Math.max(1, p.shield | 0);
        c.save();
        c.fillStyle = 'rgba(46,230,166,.11)'; c.beginPath(); c.arc(PX, py - 23, rpl, 0, TAU); c.fill();
        if (qlv < 2) {
          c.strokeStyle = 'rgba(52,245,168,.18)'; c.lineWidth = 0.9;
          for (let i = 0; i < 6; i++) {
            const a = i * (TAU / 6) + time * 0.02;
            c.beginPath(); c.moveTo(PX, py - 23); c.lineTo(PX + Math.cos(a) * rpl, py - 23 + Math.sin(a) * rpl); c.stroke();
          }
        }
        for (let s = 0; s < ch; s++) {
          const a0 = (time * 0.04) + s * (TAU / ch), a1 = a0 + (TAU / ch) - (ch > 1 ? 0.28 : 0);
          c.strokeStyle = 'rgba(52,245,168,.24)'; c.lineWidth = 5; c.beginPath(); c.arc(PX, py - 23, rpl, a0, a1); c.stroke();
          c.strokeStyle = '#34f5a8'; c.lineWidth = 2; c.beginPath(); c.arc(PX, py - 23, rpl, a0, a1); c.stroke();
        }
        if (isMainCanvas) bqSpr(SPR.gGreen, PX, py - 23, rpl + 6, 0.35, qlv);
        c.restore();
      }
    }

    function drawFrame(c, st) {
      bqLen = 0;
      const {
        dpr, scale, W, VH, oy, scroll, time, qlv, shake, flash, noMotion,
        bgCur, bgPrev, bgFade, fadeWipe, worldCaches, builtScale,
        hy, slope, gapUnder, gaps, ob, pk, en, pops, rings, ghosts, pitDecals,
        PT_POOL, ptCount, sp, p, SK, TY, chromT, spLinesT,
        secondaryPhysics, debug, dbgHitbox, dbgBot, dbgFps, dbgTelemetry, viewW, viewH,
        wallet, superSt, superCd, superFlash, superFlashCol, rechargeSec, mult, rival,
        tutSuperShown, tutSuper, worldCard, toast, banner, runState, ema, seed, countdownT, A
      } = st;

      const sPx = v => snapPx(v, dpr, scale);
      c.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      c.save();
      const oyS = sPx(oy);
      const shX = shake > 0 && !noMotion ? sPx((Math.random() - 0.5) * shake) : 0;
      const shY = shake > 0 && !noMotion ? sPx((Math.random() - 0.5) * shake) : 0;
      c.translate(shX, oyS + shY);

      // Compute ground contour sample points into reusable typed arrays
      const xOff = sPx(((scroll % 12) + 12) % 12);
      gLen = 0;
      for (let x = -24 - xOff; x < W + 36 && gLen < MAX_GX; x += 12) {
        const sx = sPx(x);
        gX[gLen] = sx;
        gY[gLen] = sPx(G + 1.5 + hy(sx));
        gLen++;
      }
      const trace = d => {
        c.beginPath();
        for (let i = 0; i < gLen; i++) i ? c.lineTo(gX[i], gY[i] + d) : c.moveTo(gX[i], gY[i] + d);
      };

      const drawScene = (tc, w, wc) => {
        tc.save(); tc.imageSmoothingEnabled = true; tc.imageSmoothingQuality = 'high';
        tc.drawImage(wc.skyTex, -20, sPx(-oy - 20), W + 40, G + oy + 40);
        tc.restore();

        const animSt = { W, oy, scroll, time, qlv, onBolt: st.onBolt };
        w.anim(tc, 0, wc.varId, animSt, wc);

        const drawLayer = (cv0, spd, tw) => {
          if (!cv0) return;
          const off = sPx(((scroll * spd) % tw + tw) % tw), y = sPx(G + 12 - WORLDS_MOD.LH);
          for (let k = 0; k <= Math.ceil((W + 40) / tw); k++) tc.drawImage(cv0, sPx(-off + k * tw), y, tw, WORLDS_MOD.LH);
        };
        drawLayer(wc.l1, 0.05, WORLDS_MOD.LW1); w.anim(tc, 1, wc.varId, animSt, wc);
        drawLayer(wc.l2, 0.12, WORLDS_MOD.LW2); w.anim(tc, 2, wc.varId, animSt, wc);
        drawLayer(wc.l3, 0.24, WORLDS_MOD.LW3); w.anim(tc, 3, wc.varId, animSt, wc);
        drawLayer(wc.l4, 0.42, WORLDS_MOD.LW4); w.anim(tc, 4, wc.varId, animSt, wc);
        if (wc.laneHaze) tc.drawImage(wc.laneHaze, -20, sPx(G - 106), W + 40, 112);

        // Pit interiors (world-specific animations)
        if (gaps.length) {
          const botY = VH - oy + 28;
          const idx = wc.idx, stStorm = wc.varId === 2;
          for (const gp of gaps) {
            const gx = sPx(gp.wx - scroll), ge = sPx(gx + gp.w);
            if (ge < -30 || gx > W + 30) continue;
            const yl = sPx(G + 1.5 + hy(gx)), yr = sPx(G + 1.5 + hy(ge));
            const cxP = gx + gp.w * 0.5, topP = Math.max(yl, yr);
            tc.save();
            tc.beginPath(); tc.moveTo(gx, yl); tc.lineTo(ge, yr); tc.lineTo(ge, botY); tc.lineTo(gx, botY); tc.closePath(); tc.clip();
            tc.fillStyle = '#020408'; tc.fillRect(gx, Math.min(yl, yr), gp.w, botY - Math.min(yl, yr));
            if (wc.pitTex) for (let px = 0; px < gp.w; px += 256) tc.drawImage(wc.pitTex, gx + px, Math.min(yl, yr), Math.min(256, gp.w - px), 96);
            if (idx === 0) {
              tc.strokeStyle = '#34f5a8'; tc.globalAlpha = 0.4; tc.strokeRect(gx + 6, topP + 10, gp.w - 12, 36);
              if (((time / 18) | 0) % 4 === 0) {
                tc.font = '700 7px Share Tech Mono,monospace'; tc.fillStyle = '#34f5a8'; tc.textAlign = 'center';
                tc.fillText('OPEN_CIRCUIT', cxP, topP + 24);
              }
            } else if (idx === 2) {
              const wy = topP + 40;
              tc.fillStyle = '#0284c7'; tc.fillRect(gx, wy, gp.w, botY - wy);
              tc.fillStyle = '#38bdf8'; tc.fillRect(gx, wy, gp.w, 6);
              bqSpr(SPR.gCyan, cxP, wy + 4, gp.w * 0.45, 0.45, qlv);
            } else if (idx === 6 && ((time / 3) | 0) % 4 === 0) {
              const ay = topP + 24; tc.strokeStyle = '#a5f3fc'; tc.lineWidth = 1.5; tc.beginPath();
              tc.moveTo(gx, ay); tc.lineTo(cxP, ay + Math.sin(time) * 5); tc.lineTo(ge, ay + 2); tc.stroke();
              bqLine(gx, ay, ge, ay + 2, '#38bdf8', 5, 0.7, qlv);
            } else if (idx === 7) {
              const ly = topP + 38;
              tc.fillStyle = '#ea580c'; tc.fillRect(gx, ly, gp.w, botY - ly);
              tc.fillStyle = '#facc15'; tc.fillRect(gx, ly, gp.w, 4.5);
              tc.drawImage(SPR.lavaGlow, gx, ly - 34, gp.w, 52);
              bqSpr(SPR.gOrange, cxP, ly, gp.w * 0.5, 0.75, qlv);
            } else if (idx === 9) {
              tc.drawImage(SPR.neb1, cxP - 45, topP + 8, 90, 64);
              tc.strokeStyle = '#a855f7'; tc.lineWidth = 1.6;
              tc.beginPath(); tc.ellipse(cxP, topP + 42, gp.w * 0.34, 11, 0, 0, TAU); tc.stroke();
              bqSpr(SPR.gViolet, cxP, topP + 42, gp.w * 0.4, 0.7, qlv);
            }
            if (stStorm) {
              tc.strokeStyle = 'rgba(148,197,255,.25)'; tc.lineWidth = 1; tc.beginPath();
              for (let i = 0; i < 3; i++) {
                const rx = gx + 10 + (i * 29) % Math.max(10, gp.w - 20), ry = topP + (time * 6 + i * 21) % 64;
                tc.moveTo(rx, ry); tc.lineTo(rx - 2, ry + 8);
              }
              tc.stroke();
            }
            tc.restore();
          }
        }

        // Ground & PCB traces
        const wi = WORLDS_MOD.worldInfo(wc.id), isNt = wi.varId === 1 && wi.idx < 6;
        const gtCol = isNt ? '#233347' : w.gTop, geCol = isNt ? '#0b1120' : w.gEdge, trCol = isNt ? '#38bdf8' : w.trace;
        tc.save();
        if (gaps.length) {
          tc.beginPath(); tc.rect(-40, -oy - 20, W + 80, VH + 60);
          for (let i = 0; i < gaps.length; i++) {
            const gp = gaps[i], gx = sPx(gp.wx - scroll);
            if (gx + gp.w > -40 && gx < W + 40) tc.rect(gx, -oy - 20, sPx(gp.w), VH + 60);
          }
          tc.clip('evenodd');
        }
        tc.beginPath();
        for (let i = 0; i < gLen; i++) i ? tc.lineTo(gX[i], gY[i]) : tc.moveTo(gX[i], gY[i]);
        tc.lineTo(gX[gLen - 1], VH - oy + 24); tc.lineTo(gX[0], VH - oy + 24); tc.closePath();
        tc.fillStyle = wc.groundGrad; tc.fill();
        if (wc.groundPat) {
          tc.save(); tc.clip();
          const pOffX = sPx(-(scroll % 64));
          tc.translate(pOffX, G); tc.globalAlpha = 0.44; tc.fillStyle = wc.groundPat;
          tc.fillRect(-pOffX - 30, -40, W + 90, VH - oy - G + 70);
          tc.restore();
        }
        tc.beginPath();
        for (let i = 0; i < gLen; i++) i ? tc.lineTo(gX[i], gY[i]) : tc.moveTo(gX[i], gY[i]);
        for (let i = gLen - 1; i >= 0; i--) tc.lineTo(gX[i], gY[i] + 13);
        tc.closePath();
        tc.fillStyle = gtCol; tc.fill();
        tc.beginPath(); for (let i = 0; i < gLen; i++) i ? tc.lineTo(gX[i], gY[i] - 0.4) : tc.moveTo(gX[i], gY[i] - 0.4);
        tc.strokeStyle = isNt ? 'rgba(148,197,255,.55)' : (w.gHi || 'rgba(255,255,255,.4)'); tc.lineWidth = 1.5; tc.stroke();
        tc.beginPath(); for (let i = 0; i < gLen; i++) i ? tc.lineTo(gX[i], gY[i]) : tc.moveTo(gX[i], gY[i]);
        tc.strokeStyle = geCol; tc.lineWidth = 4.2; tc.stroke();
        tc.strokeStyle = trCol; tc.lineWidth = 2.2; tc.stroke();
        tc.setLineDash([20, 76]); tc.lineDashOffset = -sPx((scroll * 1.7) % 96); tc.strokeStyle = w.pulse; tc.lineWidth = 2; tc.stroke();
        tc.setLineDash([]);

        // Vias & PCB silkscreen labels (subtly pulse with audio beat when motion enabled)
        const beatMul = st.beatPulse || 0;
        const viaRad = 3.6 + beatMul * 0.9;
        tc.strokeStyle = trCol; tc.lineWidth = 1.4; tc.fillStyle = w.via;
        const vStart = Math.floor((scroll - 30) / 80) * 80;
        for (let wx = vStart; wx < scroll + W + 80; wx += 80) {
          const sx = sPx(wx - scroll), vy = sPx(G + 34 + hy(sx));
          tc.beginPath(); tc.arc(sx, vy, viaRad, 0, TAU); tc.fill(); tc.stroke();
        }
        tc.font = '600 8.5px Share Tech Mono,monospace'; tc.textAlign = 'left'; tc.textBaseline = 'middle'; tc.fillStyle = 'rgba(255,255,255,.36)';
        const labels = ['VCC', 'GND', 'CLK', 'TX0'];
        const lStart = Math.floor((scroll - 40) / 220) * 220;
        for (let wx = lStart; wx < scroll + W + 40; wx += 220) {
          const idx = Math.abs(Math.floor(wx / 220)) & 3, sx = sPx(wx - scroll + 22);
          tc.fillText(labels[idx], sx, sPx(G + 46 + hy(sx)));
        }
        tc.restore();
      };

      // World scene + cross-fade
      const fading = bgFade < 1 && bgPrev >= 0 && bgPrev !== bgCur;
      const wcCur = worldCaches.get(bgCur, builtScale, bgCur, bgPrev);
      const wCur = WORLDS[wcCur.idx];
      if (!fading) {
        drawScene(c, wCur, wcCur);
      } else {
        const wcPrev = worldCaches.get(bgPrev, builtScale, bgCur, bgPrev);
        const wPrev = WORLDS[wcPrev.idx];
        drawScene(c, wPrev, wcPrev);
        const { compCv, compCtx } = worldCaches.ensureCompCv(st.cvW, st.cvH);
        const m = c.getTransform();
        compCtx.setTransform(1, 0, 0, 1, 0, 0); compCtx.clearRect(0, 0, compCv.width, compCv.height);
        compCtx.setTransform(m);
        drawScene(compCtx, wCur, wcCur);
        const a = bgFade * bgFade * (3 - 2 * bgFade);
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = a; c.drawImage(compCv, 0, 0); c.restore();
        if (fadeWipe > 0 && qlv < 2 && !noMotion) {
          const wx = W * (1 - fadeWipe);
          c.strokeStyle = 'rgba(103,232,249,.65)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(wx, -oy); c.lineTo(wx, G + 12); c.stroke();
          bqLine(wx, -oy, wx, G + 12, '#67e8f9', 8, 0.7, qlv);
        }
      }

      // Vignette
      if (wcCur && wcCur.vgTex) {
        c.save(); c.globalAlpha = 0.5;
        c.drawImage(wcCur.vgTex, -shX, -oyS - shY, W, VH);
        c.restore();
      }

      // Shield battery pickups
      for (const o of pk) {
        const px = sPx(o.x), y = sPx(o.y + hy(o.x + 10) + Math.sin(time * 0.1 + o.x * 0.01) * 3), cx = px + o.w * 0.5, cy = y + o.h * 0.5;
        c.save();
        c.drawImage(SPR.gGreen, cx - 22, cy - 22, 44, 44); bqSpr(SPR.gGreen, cx, cy, 20, 0.8, qlv);
        rrPath(c, px + 2, y + 4, o.w - 4, o.h - 4, 4); rimFill(c, '#064e3b', 2);
        c.strokeStyle = '#34f5a8'; c.lineWidth = 1.8; c.stroke();
        c.fillStyle = '#34f5a8'; c.fillRect(px + 7, y, 6, 4);
        c.fillStyle = '#ffd166';
        c.beginPath(); c.moveTo(px + 11, y + 9); c.lineTo(px + 6, y + 19); c.lineTo(px + 10, y + 19); c.lineTo(px + 9, y + 27); c.lineTo(px + 15, y + 15); c.lineTo(px + 11, y + 15); c.closePath(); c.fill();
        c.restore();
      }

      // Energy Cells (Coins redesigned as glowing micro-power cells)
      for (const s of en) {
        if (s.x > W + 12) continue;
        const sx = sPx(s.x), y = sPx(s.y + hy(s.x)), spinW = 2.6 + Math.abs(Math.cos(time * 0.11 + s.x * 0.02)) * 3.8;
        if (qlv < 2) c.drawImage(SPR.gGold, sx - 12, y - 12, 24, 24);
        bqSpr(SPR.gGold, sx, y, 11, 0.5, qlv);
        c.fillStyle = '#0f172a'; c.strokeStyle = '#fff'; c.lineWidth = 1.4;
        rrPath(c, sx - spinW - 1, y - 7, spinW * 2 + 2, 14, 3); c.fill(); c.stroke();
        c.fillStyle = '#f59e0b'; rrPath(c, sx - spinW, y - 5.5, spinW * 2, 11, 2); c.fill();
        c.fillStyle = '#fef08a'; c.fillRect(sx - spinW * 0.5, y - 4, spinW, 8);
        c.fillStyle = '#e2e8f0'; c.fillRect(sx - 2, y - 9, 4, 2);
      }

      // Obstacles
      const scaleK = Math.min(3, Math.max(0.75, dpr * scale));
      const obsEnv = { time, qlv, SPR, bqSpr: (spr, x, y, r, a) => bqSpr(spr, x, y, r, a, qlv), bqLine: (x1, y1, x2, y2, col, lw, a) => bqLine(x1, y1, x2, y2, col, lw, a, qlv), worldTrace: wCur.trace, scaleK };
      for (const o of ob) {
        if (o.x > W + 60) continue;
        const sx = sPx(o.x), sy = sPx(o.y), cx = sPx(sx + o.w * 0.5);
        const flying = o.id === 'drone' || o.id === 'dronehi';
        const gy = sPx(G + hy(cx)), tall = !!(OBSTACLES.DEF[o.id] && OBSTACLES.DEF[o.id].tall);
        c.save(); c.translate(cx, gy); if (!flying) c.rotate(Math.atan(slope(cx))); c.translate(-cx, -G);
        const shOff = tall ? 20 : (flying ? (G - sy) * 0.35 : 6), shW = (o.w + 10) * (tall ? 1.4 : 1);
        if (qlv < 3) c.drawImage(SPR.shadow, cx - shW * 0.4 + shOff * 0.3, G - 3, shW, 10);
        c.fillStyle = flying ? 'rgba(0,0,0,.32)' : 'rgba(0,0,0,.55)'; c.beginPath(); c.ellipse(cx, G + 2, o.w * 0.5 + 2, 2.5, 0, 0, TAU); c.fill();
        if (tall && sx - PX < 360 && sx > PX) {
          c.strokeStyle = '#ffd166'; c.lineWidth = 2.1; c.beginPath();
          const dx = sx - 18;
          c.moveTo(dx - 5, G - 1); c.lineTo(dx, G - 6); c.lineTo(dx + 5, G - 1);
          c.moveTo(dx - 5, G - 6); c.lineTo(dx, G - 11); c.lineTo(dx + 5, G - 6);
          c.stroke();
        }
        OBSTACLES.drawObstacle(c, o, sx, sy, cx, obsEnv);
        c.restore();
      }

      // Pit lips & energy bridges
      const drawLips = () => {
        const isNt = wcCur.varId === 1 && wcCur.idx < 6;
        const geCol = isNt ? '#0b1120' : wCur.gEdge, hiCol = isNt ? '#93c5fd' : wCur.gHi, botY = VH - oy + 24;
        for (const gp of gaps) {
          const gx = sPx(gp.wx - scroll), ge = sPx(gx + gp.w);
          if (gx > W + 60 || ge < -240) continue;
          const yl = sPx(G + 1.5 + hy(gx)), yr = sPx(G + 1.5 + hy(ge));
          c.fillStyle = isNt ? '#24334d' : wCur.gMid; c.fillRect(gx - 6, yl, 7, botY - yl);
          c.fillStyle = geCol; c.fillRect(gx - 2, yl, 3, botY - yl);
          c.fillStyle = '#04070d'; c.fillRect(ge - 1, yr, 6, botY - yr);
          c.fillStyle = hiCol; c.fillRect(gx - 7, yl - 1, 8, 2.5); c.fillRect(ge - 1, yr - 1, 7, 2.5);
          if (gp.bridgeT > 0) {
            const al = gp.bridgeT < 24 ? gp.bridgeT / 24 : 1;
            c.save(); c.globalAlpha = al;
            c.fillStyle = 'rgba(52,245,168,.24)'; c.fillRect(gx - 4, yl - 2, gp.w + 8, 6);
            c.strokeStyle = '#34f5a8'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(gx - 4, yl); c.lineTo(ge + 4, yr); c.stroke();
            bqLine(gx, yl, ge, yr, '#34f5a8', 5, 0.75 * al, qlv);
            c.restore();
          }
          const wxSign = sPx(gx - (gp.warnOff || 160));
          if (wxSign > -30 && wxSign < W + 30) {
            const sy = sPx(G + 1.5 + hy(wxSign)), fast = gx - PX < 260 ? 0.38 : 0.14, blinkOn = Math.sin(time * fast) > 0;
            c.save(); c.translate(wxSign, sy);
            c.fillStyle = '#1e293b'; c.fillRect(-1.5, -24, 3, 24);
            c.fillStyle = '#facc15'; c.strokeStyle = '#050a11'; c.lineWidth = 1.5;
            c.beginPath(); c.moveTo(0, -34); c.lineTo(9, -20); c.lineTo(-9, -20); c.closePath(); c.fill(); c.stroke();
            c.fillStyle = '#050a11'; c.font = '700 8px Share Tech Mono,monospace'; c.textAlign = 'center'; c.fillText('!', 0, -22);
            c.fillStyle = blinkOn ? '#ff2e63' : '#7f1d1d'; c.beginPath(); c.arc(0, -36, 2.2, 0, TAU); c.fill();
            if (blinkOn) bqSpr(SPR.gRed, wxSign, sy - 36, 9, 0.7, qlv);
            c.restore();
          }
        }
      };

      // Robot + Ghosts + Pit occlusion
      const isFallingVis = p.falling || (runState === 'over' && st.deathCause === 'fall');
      if (!p.dead) {
        if (isFallingVis && gaps.length) {
          c.save();
          c.beginPath(); c.rect(-40, -oy - 20, W + 80, G + oy + 22);
          for (const gp of gaps) { const gx = sPx(gp.wx - scroll); c.rect(gx, G - 20, sPx(gp.w), VH - oy - G + 48); }
          c.clip();
          const rbx = sPx(PX), rby = sPx(G + hy(PX));
          c.save(); c.translate(rbx, rby); c.translate(-PX, -G); drawRobot(c, st, true); c.restore();
          c.restore();
          drawLips();
        } else {
          drawLips();
          if (ghosts.length && qlv < 2) {
            c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = SK.e || '#34f5a8';
            for (const g0 of ghosts) {
              c.globalAlpha = (1 - g0.l / g0.m) * 0.28;
              const gy = sPx(g0.y + hy(g0.x));
              rrPath(c, g0.x - 10, gy - 30, 20, 18, 4); c.fill();
              rrPath(c, g0.x - 8, gy - 44, 16, 13, 4); c.fill();
            }
            c.restore();
          }
          const rbx = sPx(PX), rby = sPx(G + hy(PX));
          c.save(); c.translate(rbx, rby); if (p.y >= G - 0.5 && !p.falling) c.rotate(Math.atan(slope(PX))); c.translate(-PX, -G); drawRobot(c, st, true); c.restore();
        }
      } else {
        drawLips();
      }

      // Matter.js secondary physics: Ragdoll + Shattered Obstacle Debris
      if (secondaryPhysics) {
        const rag = secondaryPhysics.getRagdoll();
        if (rag) {
          const [wheel, torso, head, ant] = rag.bodies;
          c.save();
          c.save(); c.translate(wheel.position.x, wheel.position.y); c.rotate(wheel.angle);
          c.fillStyle = '#080c0d'; c.beginPath(); c.arc(0, 0, 8.5, 0, TAU); c.fill();
          c.strokeStyle = rag.tyre.rim || rag.skin.e || '#34d399'; c.lineWidth = 2; c.stroke();
          c.restore();
          c.save(); c.translate(torso.position.x, torso.position.y); c.rotate(torso.angle);
          rrPath(c, -11, -8, 22, 16, 4); rimFill(c, rag.skin.b[1], 2);
          c.restore();
          c.save(); c.translate(head.position.x, head.position.y); c.rotate(head.angle);
          rrPath(c, -9, -7, 18, 14, 4); rimFill(c, rag.skin.h[1], 2);
          c.fillStyle = '#06100d'; rrPath(c, -7, -4, 14, 7, 2); c.fill();
          c.strokeStyle = '#ff2e63'; c.lineWidth = 1.6; c.beginPath();
          c.moveTo(-5, -2); c.lineTo(-2, 1); c.moveTo(-2, -2); c.lineTo(-5, 1);
          c.moveTo(2, -2); c.lineTo(5, 1); c.moveTo(5, -2); c.lineTo(2, 1); c.stroke();
          c.restore();
          c.save(); c.translate(ant.position.x, ant.position.y); c.rotate(ant.angle);
          c.strokeStyle = '#cbd5e1'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 5); c.lineTo(0, -5); c.stroke();
          c.fillStyle = '#ff2e63'; c.beginPath(); c.arc(0, -5, 2.5, 0, TAU); c.fill();
          c.restore();
          c.restore();
        }
        const deb = secondaryPhysics.getDebris();
        if (deb && deb.length) {
          c.save();
          for (let i = 0; i < deb.length; i++) {
            const d = deb[i];
            c.save(); c.translate(d.body.position.x, d.body.position.y); c.rotate(d.body.angle);
            c.fillStyle = d.col; c.strokeStyle = '#050a11'; c.lineWidth = 1.2;
            c.fillRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
            c.strokeRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
            c.restore();
          }
          c.restore();
        }
      }

      // Particles & Rings
      if (ptCount > 0 || rings.length > 0) {
        c.save();
        for (const rg of rings) {
          const k = rg.l / rg.m, r = rg.r + (rg.rm - rg.r) * (1 - (1 - k) * (1 - k));
          c.globalAlpha = Math.max(0, 1 - k); c.strokeStyle = rg.c; c.lineWidth = 2.4 * (1 - k) + 0.8;
          c.beginPath(); c.arc(rg.x, rg.y, r, 0, TAU); c.stroke();
        }
        for (let i = 0; i < PT_POOL.length; i++) {
          const q = PT_POOL[i]; if (!q.on || q.add) continue;
          const k = q.l / q.m, al = Math.max(0, 1 - k);
          c.globalAlpha = q.sh === 'smoke' ? al * 0.44 : al; c.fillStyle = q.c;
          if (q.sh === 'smoke') { c.beginPath(); c.arc(q.x, q.y, q.s * (0.6 + k * 1.3), 0, TAU); c.fill(); }
          else if (q.sh === 'debris') { c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.fillRect(-q.s * 0.6, -q.s * 0.45, q.s * 1.2, q.s * 0.9); c.restore(); }
          else { c.beginPath(); c.arc(q.x, q.y, q.s * (1 - 0.3 * k), 0, TAU); c.fill(); }
        }
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < PT_POOL.length; i++) {
          const q = PT_POOL[i]; if (!q.on || !q.add) continue;
          const al = Math.max(0, 1 - q.l / q.m); c.globalAlpha = al; c.fillStyle = q.c;
          if (q.sh === 'spark') {
            c.strokeStyle = q.c; c.lineWidth = q.s * 0.75; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 1.7, q.y - q.vy * 1.7); c.stroke();
            c.fillStyle = '#fff'; c.beginPath(); c.arc(q.x, q.y, q.s * 0.55, 0, TAU); c.fill();
          } else if (q.sh === 'star') {
            star(c, q.x, q.y, 4, q.s * 1.3, q.s * 0.45);
          } else if (q.sh === 'shard' || q.sh === 'confetti') {
            c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.fillRect(-q.s * 0.7, -q.s * 0.35, q.s * 1.4, q.s * 0.7); c.restore();
          } else {
            c.beginPath(); c.arc(q.x, q.y, q.s, 0, TAU); c.fill();
          }
        }
        c.restore();
      }

      // Coin / Bonus Popups
      if (pops.length) {
        c.save(); c.font = '700 12px Share Tech Mono,monospace'; c.textAlign = 'center'; c.lineJoin = 'round';
        for (const q of pops) {
          c.globalAlpha = Math.max(0, 1 - q.l / 30);
          c.lineWidth = 3.5; c.strokeStyle = 'rgba(6,12,10,.88)'; c.strokeText(q.t, q.x, q.y - q.l * 0.9);
          c.fillStyle = q.col || '#ffd166'; c.fillText(q.t, q.x, q.y - q.l * 0.9);
        }
        c.restore();
      }

      // Debug Hitbox Overlay (supports new tapered, circle, capsule & timed shapes, aligned to visual hill height!)
      if (debug && dbgHitbox) {
        c.save();
        for (const o of ob) {
          const hb = (OBSTACLES.REGISTRY[o.id] && OBSTACLES.REGISTRY[o.id].hitbox) || { type: 'aabb', ix: 7, topPad: 3, botPad: 2 };
          c.strokeStyle = (o.id === 'laser' && !o.beamActive) || (o.id === 'piston' && o.pistonSafe) ? '#34d399' : '#ff2e63';
          c.lineWidth = 1.4;
          const cx = o.x + o.w * 0.5;
          const flying = o.id === 'drone' || o.id === 'dronehi';
          const oyVis = o.y + (flying ? 0 : hy(cx));
          if (hb.type === 'circle') {
            const cy = o.id === 'turbine' ? oyVis + 18 : oyVis + o.h * 0.5;
            c.beginPath(); c.arc(cx, cy, hb.r, 0, TAU); c.stroke();
          } else if (hb.type === 'tapered') {
            const tY = oyVis + (hb.topPad || 3), bY = oyVis + o.h - (hb.botPad || 2);
            c.beginPath();
            c.moveTo(cx - hb.topHalfW, tY); c.lineTo(cx + hb.topHalfW, tY);
            c.lineTo(cx + hb.botHalfW, bY); c.lineTo(cx - hb.botHalfW, bY);
            c.closePath(); c.stroke();
          } else {
            const ix = hb.ix || 7;
            c.strokeRect(o.x + ix, oyVis + (hb.topPad || 3), o.w - ix * 2, o.h - (hb.topPad || 3) - (hb.botPad || 2));
          }
        }
        const P = CONFIG.physics;
        const pHy = hy(PX);
        c.strokeStyle = '#34f5a8'; c.lineWidth = 1.4;
        c.strokeRect(PX - P.playerHalfW, p.y + pHy - P.playerHeight + P.playerTopPad, P.playerHalfW * 2, P.playerHeight - P.playerTopPad - P.playerBottomPad);
        c.strokeStyle = '#ffd166'; c.beginPath(); c.moveTo(PX - 6, G + pHy + 4); c.lineTo(PX + 6, G + pHy + 4); c.stroke();
        for (const gp of gaps) { const gx = gp.wx - scroll; c.strokeStyle = '#38bdf8'; c.strokeRect(gx, G + hy(gx) - 2, gp.w, 28); }
        c.restore();
      }
      c.restore();

      // Downsampled Bloom Pass (High & Med tiers)
      if (qlv <= 1 && bqLen && bloomCv && bloomCtx) {
        const sX = bloomCv.width / W, sY = bloomCv.height / VH;
        bloomCtx.setTransform(1, 0, 0, 1, 0, 0); bloomCtx.clearRect(0, 0, bloomCv.width, bloomCv.height);
        bloomCtx.save(); bloomCtx.scale(sX, sY); bloomCtx.translate(shX, oyS + shY); bloomCtx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < bqLen; i++) {
          const q = BQ[i]; bloomCtx.globalAlpha = q.a;
          if (q.t === 0) bloomCtx.drawImage(q.spr, q.x - q.w * 0.5, q.y - q.h * 0.5, q.w, q.h);
          else { bloomCtx.strokeStyle = q.col; bloomCtx.lineWidth = q.lw; bloomCtx.lineCap = 'round'; bloomCtx.beginPath(); bloomCtx.moveTo(q.x, q.y); bloomCtx.lineTo(q.x2, q.y2); bloomCtx.stroke(); }
        }
        bloomCtx.restore();
        bloomTmpCtx.setTransform(1, 0, 0, 1, 0, 0); bloomTmpCtx.clearRect(0, 0, bloomTmp.width, bloomTmp.height);
        bloomTmpCtx.imageSmoothingEnabled = true; bloomTmpCtx.imageSmoothingQuality = 'high';
        bloomTmpCtx.drawImage(bloomCv, 0, 0, bloomTmp.width, bloomTmp.height);
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = CONFIG.vfx.bloomAlpha[qlv] || 0.5;
        c.drawImage(bloomTmp, 0, 0, st.cvW, st.cvH);
        c.restore();
      }

      // High-tier subtle chromatic split on boost / impact + speed streaks
      if (qlv === 0 && chromT > 0 && !noMotion && chromCv && chromCtx) {
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
        chromCtx.setTransform(1, 0, 0, 1, 0, 0); chromCtx.clearRect(0, 0, chromCv.width, chromCv.height);
        chromCtx.drawImage(st.canvas, 0, 0, chromCv.width, chromCv.height);
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(0.2, (chromT / CONFIG.vfx.chromTicks) * 0.18);
        const offC = 2 * dpr;
        c.drawImage(chromCv, -offC, 0, st.cvW, st.cvH);
        c.drawImage(chromCv, offC, 0, st.cvW, st.cvH);
        c.restore();
      }
      if (!noMotion && (spLinesT > 0 || sp > 12.5)) {
        const alpha = spLinesT > 0 ? Math.min(0.3, (spLinesT / 20) * 0.3) : Math.min(0.15, (sp - 12.5) * 0.025);
        c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.strokeStyle = `rgba(255,255,255,${alpha})`; c.lineWidth = 1.2; c.beginPath();
        const cxS = viewW * 0.5, cyS = viewH * 0.5;
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * TAU + ((time * 0.03) % TAU), r0 = Math.min(viewW, viewH) * 0.38, r1 = r0 + 34 + (i % 3) * 12;
          c.moveTo(cxS + Math.cos(ang) * r0, cyS + Math.sin(ang) * r0); c.lineTo(cxS + Math.cos(ang) * r1, cyS + Math.sin(ang) * r1);
        }
        c.stroke(); c.restore();
      }
      if (flash > 0 && !noMotion) {
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = `rgba(255,255,255,${Math.min(0.55, flash)})`; c.fillRect(0, 0, st.cvW, st.cvH);
        c.restore();
      }

      // Screen-space Canvas HUD overlays (boost cell pill, tutorial icon, world card, toast, countdown, debug telemetry)
      drawScreenOverlays(c, st);
    }

    const screenPill = (c, dpr, txt, x, y, align, col, bd, fs) => {
      const fSize = fs || 11;
      const s = v => Math.round(v * dpr) / dpr;
      c.font = `600 ${fSize}px Share Tech Mono,monospace`;
      const tw = c.measureText(txt).width, padX = fSize + 6, pw = Math.ceil(tw + padX), ph = Math.round(fSize * 1.85);
      const rx = s(align === 'right' ? x - pw : align === 'center' ? x - pw * 0.5 : x), ry = s(y - ph * 0.5);
      c.fillStyle = 'rgba(5,12,15,.88)'; rrPath(c, rx, ry, pw, ph, ph * 0.5); c.fill();
      c.strokeStyle = bd || 'rgba(255,255,255,.32)'; c.lineWidth = 1.2; c.stroke();
      c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(txt, s(rx + padX * 0.5), s(y) + 0.5);
    };

    function drawScreenOverlays(c, st) {
      const { dpr, viewW, viewH, runState, time, wallet, superSt, superCd, superFlash, superFlashCol, rechargeSec, mult, rival, tutSuperShown, worldCard, toast, countdownT, debug, dbgBot, dbgFps, dbgTelemetry, ema, qlv, gfxMode, seed, p, sp, A } = st;
      if (runState !== 'run' && !(debug && st.debugWorld !== null)) return;
      c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mob = viewW < 520, fs = mob ? 10 : 11, topY = 17;

      if (runState === 'run') {
        screenPill(c, dpr, 'CELLS ' + wallet, 12, topY, 'left', '#ffd166', 'rgba(255,209,102,.45)', fs);
        // Clear 5-cell Boost Meter pill (READY / AIR BOOST / CHARGING / DENIED)
        const barY = topY + 24, cdMax = rechargeSec;
        const prog = superSt === 'ready' || superSt === 'active' ? 1 : Math.max(0, Math.min(1, 1 - superCd / Math.max(0.05, cdMax)));
        const flashErr = superFlash > 0 && superFlashCol === '#ff4d6d';
        const bTxt = flashErr ? 'BOOST CHARGING!' : superSt === 'active' ? 'AIR BOOST ACTIVE' : superSt === 'ready' ? '2x BOOST READY' : 'BOOST ' + superCd.toFixed(1) + 's';
        const bCol = flashErr ? '#ff4d6d' : superSt === 'active' ? '#38bdf8' : superSt === 'ready' ? '#34f5a8' : '#8d95a8';
        const bBd = flashErr ? '#ff4d6d' : superSt === 'ready' ? 'rgba(52,245,168,.8)' : 'rgba(255,255,255,.22)';
        c.save(); c.globalAlpha = superSt === 'ready' ? (0.86 + 0.14 * Math.sin(time * 0.16)) : 1;
        c.font = `600 ${fs}px Share Tech Mono,monospace`;
        const tw = c.measureText(bTxt).width, segW = 36, pw = Math.ceil(tw + segW + fs + 12), ph = Math.round(fs * 1.85), rx = 12, ry = barY - ph * 0.5;
        c.fillStyle = 'rgba(5,12,15,.88)'; rrPath(c, rx, ry, pw, ph, ph * 0.5); c.fill();
        c.strokeStyle = bBd; c.lineWidth = 1.3; c.stroke();
        c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = bCol; c.fillText(bTxt, rx + fs * 0.6, barY + 0.5);
        const sx0 = rx + tw + fs + 4, sy0 = barY - 2.5, litN = Math.floor(prog * 5 + 0.01);
        for (let i = 0; i < 5; i++) {
          c.fillStyle = flashErr ? '#ff4d6d' : (i < litN ? (superSt === 'active' ? '#38bdf8' : '#34f5a8') : 'rgba(255,255,255,.16)');
          c.fillRect(sx0 + i * 6.8, sy0, 5, 5);
        }
        c.restore();

        if (mult > 1) screenPill(c, dpr, 'COMBO x' + mult, 12, topY + 48, 'left', '#b7f5d6', 'rgba(52,211,153,.55)', fs);
        if (rival) screenPill(c, dpr, 'NEXT ' + rival.name.toUpperCase() + ' · ' + rival.score, viewW - 12, topY, 'right', '#f1f5f9', 'rgba(255,255,255,.28)', fs);
      }

      if (debug && (st.debugWorld !== null || dbgBot)) {
        const wi = WORLDS_MOD.worldInfo(st.bgCur), tag = wi.vName ? ' · ' + wi.vName.toUpperCase() : '';
        const dTxt = (st.debugWorld !== null ? 'DBG ' + (wi.idx + 1) + ': ' + wi.name.toUpperCase() + tag : 'DBG') + (dbgBot ? ' · BOT ON' : '') + ' · SEED ' + seed;
        screenPill(c, dpr, dTxt, viewW * 0.5, viewH - 14, 'center', '#a5f3fc', 'rgba(56,189,248,.55)', fs);
      }
      if (debug && (dbgFps || dbgTelemetry)) {
        const fpsEst = Math.round(1000 / Math.max(8, ema));
        const dbgY = (mob && worldCard) ? 100 : topY;
        screenPill(c, dpr, `FPS ~${fpsEst} · Q${qlv} (${gfxMode.toUpperCase()})`, viewW - 12, dbgY + 22, 'right', '#cbd5e1', 'rgba(148,163,184,.35)', mob ? 8.5 : 10);
        if (dbgTelemetry) {
          screenPill(c, dpr, `${p.state} y:${(G - p.y).toFixed(0)} vy:${p.vy.toFixed(1)} sp:${(sp / 5).toFixed(2)}x bst:${superSt}`, viewW - 12, dbgY + 42, 'right', '#fde047', 'rgba(250,204,21,.35)', mob ? 8 : 9.5);
          if (st.audioDebug) {
            const ad = st.audioDebug;
            screenPill(c, dpr, `AUD ${ad.ctxState} t:${ad.currentTime.toFixed(1)}s ${ad.bpm}bpm ${ad.barBeatStep} sch:${ad.activeSchedulers} v:${ad.liveVoices} lat:${ad.lastLatenessMs}ms skp:${ad.skippedSteps}`, viewW - 12, dbgY + 62, 'right', '#67e8f9', 'rgba(56,189,248,.4)', mob ? 7.8 : 9);
          }
        }
      }

      // First-time animated two-tap tutorial banner near tall hazard
      if (tutSuperShown && !worldCard) {
        const ty = mob ? 68 : 46, phTap = Math.sin(time * 0.25), pls1 = 0.3 + 0.7 * Math.max(0, phTap), pls2 = 0.3 + 0.7 * Math.max(0, -phTap);
        screenPill(c, dpr, 'TAP AGAIN IN AIR FOR 2x BOOST', viewW * 0.5, ty, 'center', '#ffd166', '#34d399', fs);
        c.save(); c.strokeStyle = `rgba(52,245,168,${pls1})`; c.lineWidth = 1.8;
        c.beginPath(); c.arc(viewW * 0.5 - 116, ty, 5 + pls1 * 4, 0, TAU); c.stroke();
        c.strokeStyle = `rgba(255,209,102,${pls2})`;
        c.beginPath(); c.arc(viewW * 0.5 + 116, ty, 5 + pls2 * 4, 0, TAU); c.stroke(); c.restore();
      }

      if (worldCard) {
        const e = worldCard.m - worldCard.t, a = Math.max(0, Math.min(1, e / 10, worldCard.t / 24)), sl = (1 - Math.min(1, e / 10)) * 8;
        const tSize = mob ? 15 : 19, sSize = mob ? 9 : 10.5, pw = Math.min(viewW - 24, mob ? 225 : 270), ph = mob ? 42 : 46, py = (mob ? 48 : 12) - sl;
        const traceFrac = Math.min(1, e / 26);
        c.save(); c.globalAlpha = a; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = 'rgba(4,12,10,.88)'; rrPath(c, viewW * 0.5 - pw * 0.5, py, pw, ph, 6); c.fill();
        c.strokeStyle = worldCard.col || A(0.75, 65); c.lineWidth = 1.4; c.stroke();
        c.fillStyle = '#ffffff'; c.font = `700 ${tSize}px Orbitron,Rajdhani,sans-serif`; c.fillText(worldCard.title, viewW * 0.5, py + ph * 0.36);
        c.strokeStyle = worldCard.col || '#34f5a8'; c.lineWidth = 1.4; c.beginPath();
        const uw = (pw - 36) * traceFrac, ux0 = viewW * 0.5 - (pw - 36) * 0.5; c.moveTo(ux0, py + ph * 0.56); c.lineTo(ux0 + uw, py + ph * 0.56); c.stroke();
        c.fillStyle = worldCard.col || '#b7f5d6'; c.font = `600 ${sSize}px Share Tech Mono,monospace`; c.fillText('FW v' + worldCard.lv + '.0 · ' + worldCard.sub, viewW * 0.5, py + ph * 0.77);
        c.restore();
      }

      if (toast) {
        const e = toast.m - toast.t, a = Math.max(0, Math.min(1, e / 8, toast.t / 20));
        const ty = worldCard ? (mob ? 102 : 70) : (mob ? 64 : 44);
        c.save(); c.globalAlpha = a; screenPill(c, dpr, toast.text, viewW * 0.5, ty - e * 0.12, 'center', toast.col || '#b7f5d6', A(0.7, 65), fs); c.restore();
      }

      if (countdownT > 0) {
        const n = Math.ceil(countdownT / 60);
        c.save();
        c.fillStyle = 'rgba(4,10,8,.55)'; c.fillRect(0, 0, viewW, viewH);
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '800 54px Orbitron,sans-serif'; c.fillStyle = '#34f5a8';
        c.fillText(String(n), viewW * 0.5, viewH * 0.48);
        c.font = '600 12px Share Tech Mono,monospace'; c.fillStyle = '#b7f5d6';
        c.fillText('RE-SYNCHRONIZING SERVOS...', viewW * 0.5, viewH * 0.48 + 42);
        c.restore();
      }
      c.restore();
    }

    return {
      resizePost,
      drawRobot,
      drawFrame,
      clearRobotCache: () => { skinSpriteCache.clear(); }
    };
  }

  root.RN = root.RN || {};
  root.RN.RENDERER = { createRenderer };
})(typeof window !== 'undefined' ? window : globalThis);
