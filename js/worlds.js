/**
 * js/worlds.js
 * 10 electronics/robotics worlds x 3 variants (Day / Night shift / Ion storm),
 * incremental 6-step offscreen layer cache, PCB ground traces, pits & downsampled bloom.
 */
(function (root) {
  'use strict';

  const CONFIG = root.RN.CONFIG;
  const H = CONFIG.world.H;
  const G = CONFIG.world.G;
  const TAU = CONFIG.world.TAU;
  const TW = 960, LW1 = 1200, LW2 = 1080, LW3 = 960, LW4 = 840, LH = 220;

  const NAMES = CONFIG.worlds.names;
  const HUES = CONFIG.worlds.hues;
  const VAR_NAMES = CONFIG.worlds.variants;

  function worldForLv(lvNum) {
    const idx = (lvNum - 1) % 10;
    const cyc = Math.floor((lvNum - 1) / 10);
    const varId = cyc === 0 ? 0 : (cyc % 2 === 1 ? 1 : 2);
    return varId * 10 + idx;
  }

  function worldInfo(wKey) {
    const idx = ((wKey % 10) + 10) % 10;
    const varId = Math.floor(wKey / 10) % 3;
    return { idx, varId, name: NAMES[idx], vName: VAR_NAMES[varId] };
  }

  function rrPath(g, x, y, w, h, r) {
    r = Math.min(r || 0, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
    g.beginPath();
    if (g.roundRect) { g.roundRect(x, y, w, h, r); return; }
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  function mkOff(w, h, s) {
    const cv0 = document.createElement('canvas');
    cv0.width = Math.max(1, Math.round(w * s));
    cv0.height = Math.max(1, Math.round(h * s));
    const g = cv0.getContext('2d');
    g.scale(s, s);
    return { cv: cv0, g, w, h };
  }

  function tileWrapW(g, x, margin, tw, fn) {
    fn(x);
    if (x < margin) fn(x + tw);
    if (x > tw - margin) fn(x - tw);
  }

  function evalHill(baseY, harms, x, tw) {
    let y = baseY;
    for (let i = 0; i < harms.length; i++) {
      const [k, amp, ph] = harms[i];
      y -= amp * Math.sin((TAU * k * x) / tw + ph);
    }
    return y;
  }

  function makeSkyTex(stops) {
    const o = mkOff(4, 256, 1), g = o.g, gr = g.createLinearGradient(0, 0, 0, 256);
    for (let i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    return o.cv;
  }

  function makeVgTex(edge) {
    const o = mkOff(128, 128, 1), g = o.g, gr = g.createRadialGradient(64, 64, 34, 64, 64, 84);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, edge);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return o.cv;
  }

  function makeGlowTex(r, stops) {
    const o = mkOff(r * 2, r * 2, 1), g = o.g, gr = g.createRadialGradient(r, r, 0, r, r, r);
    for (let i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2);
    return o.cv;
  }

  // Pre-baked glow & grain sprites (zero per-frame gradient allocations!)
  const SPR = (() => {
    const sun = makeGlowTex(64, [[0, 'rgba(255,252,220,.98)'], [0.25, 'rgba(255,220,120,.7)'], [0.6, 'rgba(255,170,60,.22)'], [1, 'rgba(255,150,40,0)']]);
    const moon = makeGlowTex(64, [[0, 'rgba(248,250,255,1)'], [0.35, 'rgba(224,232,255,.75)'], [0.62, 'rgba(167,139,250,.22)'], [1, 'rgba(139,92,246,0)']]);
    const neb1 = makeGlowTex(90, [[0, 'rgba(192,132,252,.32)'], [0.45, 'rgba(56,189,248,.16)'], [1, 'rgba(15,23,42,0)']]);
    const neb2 = makeGlowTex(75, [[0, 'rgba(244,114,182,.26)'], [0.5, 'rgba(129,140,248,.12)'], [1, 'rgba(15,23,42,0)']]);
    const firefly = makeGlowTex(18, [[0, 'rgba(210,255,245,1)'], [0.3, 'rgba(52,245,195,.75)'], [1, 'rgba(16,185,129,0)']]);
    const ember = makeGlowTex(14, [[0, 'rgba(255,245,180,1)'], [0.35, 'rgba(255,115,30,.85)'], [1, 'rgba(220,38,38,0)']]);
    const beacon = makeGlowTex(12, [[0, 'rgba(255,120,140,1)'], [0.35, 'rgba(244,63,94,.65)'], [1, 'rgba(244,63,94,0)']]);
    const lavaGlow = makeGlowTex(50, [[0, 'rgba(255,135,40,.42)'], [0.5, 'rgba(234,88,12,.14)'], [1, 'rgba(124,45,18,0)']]);
    const shO = mkOff(64, 24, 1), shG = shO.g.createRadialGradient(32, 12, 2, 32, 12, 30);
    shG.addColorStop(0, 'rgba(0,0,0,.58)'); shG.addColorStop(0.65, 'rgba(0,0,0,.25)'); shG.addColorStop(1, 'rgba(0,0,0,0)');
    shO.g.save(); shO.g.translate(32, 12); shO.g.scale(1, 0.38); shO.g.translate(-32, -12); shO.g.fillStyle = shG; shO.g.fillRect(0, 0, 64, 64); shO.g.restore();
    const mkG = rgb => makeGlowTex(24, [[0, 'rgba(255,255,255,.95)'], [0.25, `rgba(${rgb},.78)`], [0.6, `rgba(${rgb},.24)`], [1, `rgba(${rgb},0)`]]);
    const gWhite = mkG('255,255,255'), gCyan = mkG('56,189,248'), gOrange = mkG('251,146,60'), gGold = mkG('253,224,71'), gGreen = mkG('52,211,153'), gRed = mkG('255,46,99'), gViolet = mkG('168,85,247');
    const grO = mkOff(128, 128, 1);
    let sd = 1337; const rnd = () => ((sd = (sd * 16807) % 2147483647) - 1) / 2147483646;
    for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) {
      grO.g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.035)';
      grO.g.fillRect(x, y, 2, 2);
    }
    return { sun, moon, neb1, neb2, firefly, ember, beacon, lavaGlow, shadow: shO.cv, gWhite, gCyan, gOrange, gGold, gGreen, gRed, gViolet, grain: grO.cv };
  })();

  // ---------------- LANDSCAPE & ROBOTICS SILHOUETTE HELPERS ----------------

  function drawLayeredHill(g, tw, baseY, harms, cTop, cBot, cShade, rimCol, traceCol, nodeCol) {
    const pts = [];
    for (let x = 0; x <= tw; x += 12) pts.push([x, evalHill(baseY, harms, x, tw)]);
    const gr = g.createLinearGradient(0, baseY - 48, 0, LH);
    gr.addColorStop(0, cTop); gr.addColorStop(1, cBot);
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, LH);
    for (let i = 0; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.lineTo(tw, LH); g.closePath(); g.fill();
    if (cShade) {
      g.fillStyle = cShade; g.beginPath(); g.moveTo(0, LH);
      for (let i = 0; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1] + 16 + Math.sin(i * 0.45) * 4);
      g.lineTo(tw, LH); g.closePath(); g.fill();
    }
    if (rimCol) {
      g.strokeStyle = rimCol; g.lineWidth = 2.1; g.beginPath();
      for (let i = 0; i < pts.length; i++) i ? g.lineTo(pts[i][0], pts[i][1]) : g.moveTo(pts[i][0], pts[i][1]);
      g.stroke();
    }
    if (traceCol) {
      g.strokeStyle = traceCol; g.lineWidth = 1.3; g.lineJoin = 'round';
      const segs = 4;
      for (let s = 0; s < segs; s++) {
        const x0 = Math.round((s + 0.14) * tw / segs), x1 = x0 + 42, x2 = x0 + 60, x3 = x0 + 118;
        const y0 = evalHill(baseY, harms, x0, tw) + 18, y1 = evalHill(baseY, harms, x1, tw) + 18;
        const y2 = evalHill(baseY, harms, x2, tw) + 30, y3 = evalHill(baseY, harms, x3, tw) + 30;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.stroke();
        g.fillStyle = nodeCol || traceCol;
        g.beginPath(); g.arc(x0, y0, 2.2, 0, TAU); g.arc(x3, y3, 2.2, 0, TAU); g.fill();
      }
    }
  }

  function drawCircuitCityCluster(g, x, y, col, winCol) {
    g.save(); g.translate(x, y);
    const blds = [[-22, 12, 34], [-8, 16, 48], [10, 14, 38], [26, 10, 26]];
    for (let i = 0; i < blds.length; i++) {
      const [bx, bw, bh] = blds[i];
      g.fillStyle = col; g.fillRect(bx, -bh, bw, bh + 6);
      g.fillStyle = winCol;
      for (let wy = -bh + 5; wy < -6; wy += 7) {
        if ((wy + i) % 2 === 0) g.fillRect(bx + 3, wy, bw - 6, 2);
      }
      if (i === 1) {
        g.strokeStyle = winCol; g.lineWidth = 1.1;
        g.beginPath(); g.moveTo(bx + bw * 0.5, -bh); g.lineTo(bx + bw * 0.5, -bh - 9); g.stroke();
      }
    }
    g.restore();
  }

  function drawMountainRange(g, tw, yFn, baseCol, litCol, shadeCol, rimCol, snowCol) {
    const step = 24, pts = [];
    for (let x = 0; x <= tw; x += step) pts.push([x, yFn(x)]);
    const gr = g.createLinearGradient(0, 28, 0, LH);
    gr.addColorStop(0, litCol); gr.addColorStop(1, baseCol);
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, LH);
    for (let i = 0; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.lineTo(tw, LH); g.closePath(); g.fill();
    g.fillStyle = shadeCol;
    for (let i = 1; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      if (y1 <= y0 && y1 <= y2) {
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 + 8, y2 + 8); g.lineTo(x1 + 26, LH); g.lineTo(x1, y1 + 42); g.closePath(); g.fill();
      }
    }
    if (snowCol) {
      g.fillStyle = snowCol;
      for (let i = 1; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
        if (y1 < y0 && y1 < y2 && y1 < 98) {
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - 16, y1 + 19); g.lineTo(x1 - 4, y1 + 14); g.lineTo(x1 + 2, y1 + 21); g.lineTo(x1 + 14, y1 + 16); g.closePath(); g.fill();
        }
      }
    }
    if (rimCol) {
      g.strokeStyle = rimCol; g.lineWidth = 1.8; g.beginPath();
      for (let i = 0; i < pts.length; i++) if (i && pts[i][1] < pts[i - 1][1]) { g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); }
      g.stroke();
    }
  }

  function drawCloudBank(c, x, y, sc, cLit, cShade, rim) {
    c.save(); c.translate(x, y); c.scale(sc, sc);
    c.fillStyle = cShade; c.beginPath(); c.ellipse(4, 9, 42, 12, 0, 0, TAU); c.fill();
    [[-22, 5, 15], [-2, -4, 22], [21, 3, 17], [2, 7, 14]].forEach(([cx0, cy0, r0]) => { c.beginPath(); c.arc(cx0 + 3, cy0 + 3, r0, 0, TAU); c.fill(); });
    c.fillStyle = cLit;
    [[-22, 3, 14], [-2, -6, 21], [20, 1, 15], [0, 5, 14]].forEach(([cx0, cy0, r0]) => { c.beginPath(); c.arc(cx0, cy0, r0, 0, TAU); c.fill(); });
    c.fillRect(-22, 1, 42, 11);
    if (rim) { c.strokeStyle = rim; c.lineWidth = 1.4; c.beginPath(); c.arc(-2, -6, 21, -2.65, -0.45); c.stroke(); }
    c.restore();
  }

  function drawDetailedTree(g, x, y, sc, bark, barkLit, leafS, leafM, leafH, rim, trace, node) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    g.fillStyle = bark; g.beginPath(); g.moveTo(-7, 2); g.lineTo(-4, -36); g.lineTo(4, -36); g.lineTo(8, 2); g.closePath(); g.fill();
    g.fillStyle = barkLit; g.beginPath(); g.moveTo(-6, 2); g.lineTo(-3.5, -36); g.lineTo(-1, -36); g.lineTo(-2, 2); g.closePath(); g.fill();
    g.strokeStyle = bark; g.lineWidth = 3.6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, -20); g.lineTo(-15, -35); g.moveTo(0, -24); g.lineTo(14, -36); g.stroke();
    [[-16, -36, 16], [16, -37, 15], [0, -50, 22], [-6, -44, 15]].forEach(([cx0, cy0, r0]) => { g.fillStyle = leafS; g.beginPath(); g.arc(cx0 + 2, cy0 + 3, r0, 0, TAU); g.fill(); });
    [[-16, -39, 15], [15, -40, 14], [0, -53, 20], [7, -49, 13]].forEach(([cx0, cy0, r0]) => { g.fillStyle = leafM; g.beginPath(); g.arc(cx0, cy0, r0, 0, TAU); g.fill(); });
    [[-18, -44, 10], [-3, -59, 13], [10, -46, 8]].forEach(([cx0, cy0, r0]) => { g.fillStyle = leafH; g.beginPath(); g.arc(cx0, cy0, r0, 0, TAU); g.fill(); });
    if (rim) { g.strokeStyle = rim; g.lineWidth = 1.3; g.beginPath(); g.arc(-3, -59, 13, -2.8, -0.6); g.stroke(); }
    g.strokeStyle = trace; g.lineWidth = 1.1; g.lineJoin = 'round'; g.globalAlpha *= 0.65;
    g.beginPath(); g.moveTo(0, -34); g.lineTo(0, -52); g.lineTo(-10, -60); g.moveTo(0, -45); g.lineTo(10, -45); g.lineTo(15, -40); g.stroke();
    g.fillStyle = node; [[0, -52], [-10, -60], [15, -40]].forEach(([nx, ny]) => { g.beginPath(); g.arc(nx, ny, 1.9, 0, TAU); g.fill(); });
    g.restore();
  }

  function drawDetailedPine(g, x, y, w, h, cLit, cShade, rim, trace) {
    g.save(); g.translate(x, y);
    g.fillStyle = '#241912'; g.fillRect(-w * 0.08, -h * 0.2, w * 0.16, h * 0.22);
    for (let k = 0; k < 4; k++) {
      const ty = -h * (0.16 + k * 0.19), tw = w * (1 - k * 0.19), th = h * 0.34;
      g.fillStyle = cShade; g.beginPath(); g.moveTo(0, ty - th); g.lineTo(tw / 2, ty); g.lineTo(0, ty + 2); g.closePath(); g.fill();
      g.fillStyle = cLit; g.beginPath(); g.moveTo(0, ty - th); g.lineTo(-tw / 2, ty); g.lineTo(0, ty + 2); g.closePath(); g.fill();
      if (rim) { g.strokeStyle = rim; g.lineWidth = 1; g.beginPath(); g.moveTo(0, ty - th); g.lineTo(-tw / 2, ty); g.stroke(); }
    }
    if (trace) {
      g.strokeStyle = trace; g.lineWidth = 1; g.globalAlpha *= 0.55;
      g.beginPath(); g.moveTo(0, -h * 0.22); g.lineTo(0, -h * 0.85); g.moveTo(0, -h * 0.48); g.lineTo(-w * 0.2, -h * 0.35); g.stroke();
      g.fillStyle = trace; g.beginPath(); g.arc(0, -h * 0.85, 1.6, 0, TAU); g.arc(-w * 0.2, -h * 0.35, 1.4, 0, TAU); g.fill();
    }
    g.restore();
  }

  function drawBush(g, x, y, sc, cShade, cMid, cLit, rim) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    g.fillStyle = cShade; [[-12, -6, 10], [12, -5, 9], [0, -11, 13]].forEach(([bx, by, br]) => { g.beginPath(); g.arc(bx + 1.5, by + 2, br, 0, TAU); g.fill(); });
    g.fillStyle = cMid; [[-12, -7, 9], [12, -6, 8], [0, -12, 12]].forEach(([bx, by, br]) => { g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fill(); });
    g.fillStyle = cLit; [[-13, -10, 5.5], [-2, -16, 7]].forEach(([bx, by, br]) => { g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fill(); });
    if (rim) { g.strokeStyle = rim; g.lineWidth = 1.1; g.beginPath(); g.arc(-2, -16, 7, -2.7, -0.7); g.stroke(); }
    g.restore();
  }

  function drawFlowerCluster(g, x, y, cols) {
    for (let i = 0; i < 3; i++) {
      const fx = x + (i - 1) * 10, fy = y - 3 - (i % 2) * 3;
      g.strokeStyle = '#15803d'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(fx, y + 2); g.lineTo(fx, fy); g.stroke();
      g.fillStyle = cols[i % cols.length];
      for (let a = 0; a < 4; a++) { const ang = a * 1.57 + 0.4; g.beginPath(); g.arc(fx + Math.cos(ang) * 2.3, fy + Math.sin(ang) * 2.3, 1.8, 0, TAU); g.fill(); }
      g.fillStyle = '#f8fafc'; g.beginPath(); g.arc(fx, fy, 1.1, 0, TAU); g.fill();
    }
  }

  function drawTowerDetailed(g, x, y, h, col, hiCol) {
    g.save(); g.translate(x, y); g.strokeStyle = col; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-8, 0); g.lineTo(-1.8, -h); g.lineTo(1.8, -h); g.lineTo(8, 0);
    for (let k = 1; k < 5; k++) {
      const y0 = -h * (k / 5), y1 = -h * ((k - 1) / 5), w0 = 8 * (1 - k / 5.4), w1 = 8 * (1 - (k - 1) / 5.4);
      g.moveTo(-w0, y0); g.lineTo(w0, y0); g.moveTo(-w1, y1); g.lineTo(w0, y0); g.moveTo(w1, y1); g.lineTo(-w0, y0);
    }
    g.moveTo(-10, -h * 0.74); g.lineTo(10, -h * 0.74); g.moveTo(-7, -h * 0.9); g.lineTo(7, -h * 0.9);
    g.moveTo(0, -h); g.lineTo(0, -h - 7); g.stroke();
    if (hiCol) { g.strokeStyle = hiCol; g.lineWidth = 1; g.beginPath(); g.moveTo(-8, 0); g.lineTo(-1.8, -h); g.stroke(); }
    g.restore();
  }

  function drawPylonDetailed(g, x, y, h, col, hiCol, insCol) {
    g.save(); g.translate(x, y); g.strokeStyle = col; g.lineWidth = 1.9; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-13, 0); g.lineTo(-4, -h); g.lineTo(4, -h); g.lineTo(13, 0);
    g.moveTo(-11, -h * 0.28); g.lineTo(7.5, -h * 0.55); g.moveTo(11, -h * 0.28); g.lineTo(-7.5, -h * 0.55);
    g.moveTo(-21, -h * 0.65); g.lineTo(21, -h * 0.65); g.lineTo(7, -h * 0.75); g.lineTo(-7, -h * 0.75); g.closePath();
    g.moveTo(-16, -h * 0.88); g.lineTo(16, -h * 0.88); g.moveTo(-5, -h * 0.94); g.lineTo(5, -h * 0.94);
    g.moveTo(0, -h); g.lineTo(0, -h - 7); g.stroke();
    if (hiCol) { g.strokeStyle = hiCol; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-13, 0); g.lineTo(-4, -h); g.stroke(); }
    g.fillStyle = insCol || '#38bdf8';
    [[-20, -h * 0.63], [20, -h * 0.63], [-15, -h * 0.86], [15, -h * 0.86]].forEach(([ix, iy]) => { g.beginPath(); g.arc(ix, iy, 2, 0, TAU); g.fill(); });
    g.restore();
  }

  function drawCatenarySpans(g, xs, ys, armOffsets, tw, col) {
    g.save(); g.strokeStyle = col; g.lineWidth = 1.15;
    for (let i = 0; i < xs.length; i++) {
      const j = (i + 1) % xs.length, dxBase = (xs[j] - xs[i] + tw) % tw || tw;
      for (const shift of [-tw, 0, tw]) {
        const x1 = xs[i] + shift, x2 = x1 + dxBase;
        if (x2 < -20 || x1 > tw + 20) continue;
        const y1Base = ys[i], y2Base = ys[j];
        armOffsets.forEach(off => {
          const y1 = y1Base + off, y2 = y2Base + off;
          g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + 18, x2, y2); g.stroke();
        });
      }
    }
    g.restore();
  }

  function drawSolarDetailed(g, x, y, sc) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    g.fillStyle = '#334155'; g.fillRect(-2.5, -16, 5, 18);
    g.fillStyle = '#64748b'; g.fillRect(-2.5, -16, 2, 18);
    g.save(); g.translate(0, -17); g.rotate(-0.32);
    g.fillStyle = '#0f172a'; g.strokeStyle = '#fbbf24'; g.lineWidth = 1.4;
    rrPath(g, -19, -9, 38, 16, 2); g.fill(); g.stroke();
    const pg = g.createLinearGradient(-16, -7, 16, 5); pg.addColorStop(0, '#2563eb'); pg.addColorStop(1, '#172554');
    g.fillStyle = pg; g.fillRect(-17, -7, 34, 12);
    g.strokeStyle = 'rgba(186,230,253,.55)'; g.lineWidth = 0.8;
    g.beginPath(); for (let i = -8; i <= 8; i += 8) { g.moveTo(i, -7); g.lineTo(i, 5); } g.moveTo(-17, -1); g.lineTo(17, -1); g.stroke();
    g.restore(); g.restore();
  }

  function drawCactusAnt(g, x, y, sc, col, shade, hi) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    g.fillStyle = col; g.strokeStyle = '#1c1208'; g.lineWidth = 1.1;
    rrPath(g, -5.5, -44, 11, 46, 5); g.fill(); g.stroke();
    g.fillStyle = shade; g.fillRect(0.5, -42, 4.5, 42);
    g.fillStyle = col;
    rrPath(g, -16, -32, 12, 7, 3.5); g.fill(); rrPath(g, -16, -40, 7, 14, 3.5); g.fill();
    rrPath(g, 4, -26, 12, 7, 3.5); g.fill(); rrPath(g, 9, -36, 7, 16, 3.5); g.fill();
    g.strokeStyle = hi; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, -44); g.lineTo(0, -54); g.moveTo(-5, -50); g.lineTo(5, -50); g.moveTo(-12, -40); g.lineTo(-12, -46); g.stroke();
    g.restore();
  }

  function drawGlowPyramid(g, x, y, w, h, cLit, cShade, rim, trace) {
    g.save(); g.translate(x, y);
    g.fillStyle = cLit; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(0, -h); g.lineTo(w * 0.12, 0); g.closePath(); g.fill();
    g.fillStyle = cShade; g.beginPath(); g.moveTo(0, -h); g.lineTo(w / 2, 0); g.lineTo(w * 0.12, 0); g.closePath(); g.fill();
    g.strokeStyle = rim; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(0, -h); g.stroke();
    g.strokeStyle = trace; g.lineWidth = 1.5; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-w * 0.24, -h * 0.32); g.lineTo(-w * 0.06, -h * 0.32); g.lineTo(-w * 0.02, -h * 0.66); g.moveTo(w * 0.07, -h * 0.48); g.lineTo(w * 0.22, -h * 0.48); g.stroke();
    g.fillStyle = trace; g.beginPath(); g.arc(-w * 0.02, -h * 0.66, 2.1, 0, TAU); g.arc(w * 0.22, -h * 0.48, 1.9, 0, TAU); g.fill();
    g.restore();
  }

  function drawTempleRuin(g, x, y, sc, cLit, cShade, trace) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    g.fillStyle = cShade; g.fillRect(-16, -40, 10, 42); g.fillRect(6, -32, 10, 34);
    g.fillStyle = cLit; g.fillRect(-16, -40, 6, 42); g.fillRect(6, -32, 6, 34);
    g.fillStyle = cLit; g.beginPath(); g.moveTo(-21, -40); g.lineTo(18, -40); g.lineTo(14, -48); g.lineTo(-19, -47); g.closePath(); g.fill();
    g.strokeStyle = trace; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-13, -34); g.lineTo(-13, -14); g.lineTo(-10, -10); g.stroke();
    g.restore();
  }

  function drawCableRootTree(g, x, y, w, col, hi, trace) {
    g.save(); g.fillStyle = col; g.fillRect(x, 0, w, y);
    g.fillStyle = hi; g.fillRect(x, 0, Math.max(3, w * 0.24), y);
    g.strokeStyle = trace; g.lineWidth = 1.2; g.globalAlpha *= 0.65;
    g.beginPath(); g.moveTo(x + w * 0.28, 0); g.quadraticCurveTo(x + w * 0.52, y * 0.45, x + w * 0.34, y * 0.85); g.moveTo(x + w * 0.72, 0); g.lineTo(x + w * 0.72, y * 0.86); g.stroke();
    g.restore();
  }

  function drawGlowFern(g, x, y, sc, cBase, cGlow) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    [[-1, -22, -0.5], [0, -28, 0], [1, -20, 0.55]].forEach(([dx, h, rot]) => {
      g.save(); g.rotate(rot);
      g.fillStyle = cBase; g.beginPath(); g.moveTo(0, 2); g.quadraticCurveTo(-7, h * 0.55, 0, h); g.quadraticCurveTo(7, h * 0.55, 0, 2); g.fill();
      g.strokeStyle = cGlow; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, h * 0.85); g.stroke();
      g.restore();
    });
    g.restore();
  }

  function drawCrystalCluster(g, x, y, sc, cLit, cShade, rim, vein) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    [[-9, 0, -14, -28, -4, -14], [8, 0, 13, -32, 2, -16], [0, 0, -7, -46, 7, -44]].forEach(([x0, y0, x1, y1, x2, y2]) => {
      const mx = (x1 + x2) / 2, my = y1 - 9;
      g.fillStyle = cLit; g.beginPath(); g.moveTo(x0 - 6, y0); g.lineTo(x1, y1); g.lineTo(mx, my); g.lineTo(x0 + 1, y0); g.closePath(); g.fill();
      g.fillStyle = cShade; g.beginPath(); g.moveTo(x0 + 1, y0); g.lineTo(mx, my); g.lineTo(x2, y2); g.lineTo(x0 + 7, y0); g.closePath(); g.fill();
      g.strokeStyle = rim; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 - 6, y0); g.lineTo(x1, y1); g.lineTo(mx, my); g.stroke();
    });
    g.strokeStyle = vein; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, -4); g.lineTo(0, -34); g.lineTo(-4, -40); g.moveTo(0, -20); g.lineTo(7, -26); g.stroke();
    g.restore();
  }

  function drawFoundryArch(g, x, y, w, h, cDark, cRim) {
    g.save(); g.translate(x, y);
    g.fillStyle = cDark; g.fillRect(-w / 2, -h, 14, h + 4); g.fillRect(w / 2 - 14, -h, 14, h + 4); g.fillRect(-w / 2 - 4, -h - 12, w + 8, 14);
    g.strokeStyle = cRim; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-w / 2 + 14, 0); g.lineTo(-w / 2 + 14, -h); g.lineTo(w / 2 - 14, -h); g.lineTo(w / 2 - 14, 0); g.stroke();
    g.fillStyle = 'rgba(255,107,43,.45)'; g.fillRect(-w / 2 + 14, -h - 1, w - 28, 3);
    g.restore();
  }

  function drawVolcano(g, x, y, w, h, cDark, cLit, cLava) {
    g.save(); g.translate(x, y);
    g.fillStyle = cLit; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-16, -h); g.lineTo(0, -h); g.lineTo(0, 0); g.closePath(); g.fill();
    g.fillStyle = cDark; g.beginPath(); g.moveTo(0, -h); g.lineTo(16, -h); g.lineTo(w / 2, 0); g.lineTo(0, 0); g.closePath(); g.fill();
    g.fillStyle = cLava; g.fillRect(-14, -h - 2, 28, 5);
    g.restore();
  }

  // Animated robotic factory arm silhouette on distant hill / foundry
  function drawAnimRoboticArm(c, x, y, phase, col, jointCol) {
    const a1 = -0.75 + Math.sin(phase) * 0.35;
    const a2 = 0.9 + Math.cos(phase * 1.3) * 0.4;
    c.save(); c.translate(x, y);
    c.fillStyle = col; c.fillRect(-7, -8, 14, 8);
    c.rotate(a1);
    c.strokeStyle = col; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, -4); c.lineTo(0, -24); c.stroke();
    c.fillStyle = jointCol; c.beginPath(); c.arc(0, -24, 3, 0, TAU); c.fill();
    c.translate(0, -24); c.rotate(a2);
    c.strokeStyle = col; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -18); c.stroke();
    c.fillStyle = jointCol; c.beginPath(); c.arc(0, -18, 2.2, 0, TAU); c.fill();
    c.restore();
  }

  // ---------------- WEATHER & LIGHTNING ----------------

  function skyFor(w, varId) {
    if (varId === 1 && w.nightSky) return w.nightSky;
    if (varId === 2 && w.stormSky) return w.stormSky;
    return w.sky;
  }

  const BOLT_GAPS = [420, 540, 385, 575, 460, 510, 375, 565];
  const BOLT_SUM = BOLT_GAPS.reduce((a, b) => a + b, 0);
  function boltState(tm) {
    const m = ((tm % BOLT_SUM) + BOLT_SUM) % BOLT_SUM;
    let acc = 0, slot = 0;
    for (let i = 0; i < BOLT_GAPS.length; i++) {
      if (m < acc + BOLT_GAPS[i]) { slot = Math.floor(tm / BOLT_SUM) * BOLT_GAPS.length + i; break; }
      acc += BOLT_GAPS[i];
    }
    const age = m - acc;
    if (age > 11) return null;
    const f = Math.sin((age / 11) * Math.PI) * (age > 5 && age < 7 ? 0.4 : 1);
    return { slot, f, age };
  }

  const W3_CLIFFS = [[70, 94, 195, 120], [380, 82, 220, 132], [740, 96, 205, 118]];

  const WORLDS = [
    { // 1: Boot sequence (Circuit Meadow)
      sky: [[0, '#1e7fb8'], [0.55, '#68cce8'], [1, '#d7f9d9']],
      nightSky: [[0, '#071226'], [0.55, '#12284c'], [1, '#23456e']],
      stormSky: [[0, '#142235'], [0.55, '#29405e'], [1, '#4b6582']],
      vg: 'rgba(8,28,18,.15)',
      gTop: '#52c94d', gHi: '#c6ff9e', gEdge: '#1d5926', gBot: '#21140d', gMid: '#452b1a',
      trace: '#34d399', pulse: '#fffbe6', via: '#166534', gTex: 'meadow',
      dust: ['#56cf52', '#86efac', '#6b442a'],
      build(wc, s, v, step) {
        const nt = v === 1;
        if (step === 1) {
          const o = mkOff(LW1, LH, s), h1 = [[3, 22, 0.4], [6, 8, 1.7]];
          drawLayeredHill(o.g, LW1, 116, h1, nt ? '#233b61' : '#9edec1', nt ? '#15243d' : '#6ea88b', nt ? 'rgba(10,18,36,.25)' : 'rgba(46,112,78,.14)', nt ? '#38bdf8' : '#d8f7e4', null, null);
          [220, 690, 1020].forEach(cx0 => tileWrapW(o.g, cx0, 50, LW1, xx => drawCircuitCityCluster(o.g, xx, evalHill(116, h1, xx, LW1) + 4, nt ? '#14233d' : '#538e73', nt ? '#38bdf8' : '#a7f3d0')));
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s), h2 = [[2, 22, 0], [5, 8, 1.1]];
          drawLayeredHill(o.g, LW2, 140, h2, nt ? '#1d4a41' : '#7dd3a2', nt ? '#12312c' : '#52a375', nt ? 'rgba(10,25,24,.3)' : 'rgba(40,110,70,.16)', nt ? '#34d399' : '#bdf5cf', nt ? 'rgba(52,211,153,.45)' : 'rgba(16,185,129,.3)', nt ? '#a7f3d0' : '#34d399');
          [110, 410, 730, 960].forEach((x, i) => tileWrapW(o.g, x, 60, LW2, xx => drawDetailedTree(o.g, xx, evalHill(140, h2, xx, LW2) + 5, 0.52 + (i % 2) * 0.1, '#4d3624', '#664932', '#2e7d4b', '#48aa6b', '#7cd493', null, '#86efac', '#fef08a')));
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s), h3 = [[2, 18, 1.8], [5, 7, 0.4]];
          drawLayeredHill(o.g, LW3, 162, h3, nt ? '#195235' : '#54c450', nt ? '#0f3823' : '#2e8c3f', nt ? 'rgba(6,24,14,.3)' : 'rgba(24,88,36,.18)', nt ? '#6ee7b7' : '#b4fa98', nt ? 'rgba(167,243,208,.5)' : 'rgba(220,255,200,.42)', '#fef08a');
          [[80, 0.96], [245, 0.82], [430, 1.08], [610, 0.88], [795, 1.02]].forEach(([x, sc]) => {
            tileWrapW(o.g, x, 85, LW3, xx => drawDetailedTree(o.g, xx, evalHill(162, h3, xx, LW3) + 5, sc, '#5e3b22', '#7d5233', '#1d7a3c', '#44bd5a', '#7ae884', '#c6ff9e', '#86efac', '#fef08a'));
          });
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s), h4 = [[3, 7, 0.6]];
          drawLayeredHill(o.g, LW4, 196, h4, nt ? '#17452a' : '#42ad42', nt ? '#0c2a19' : '#26732f', null, nt ? '#34d399' : '#86efac', null, null);
          [65, 190, 335, 480, 625, 755].forEach((x, i) => {
            tileWrapW(o.g, x, 50, LW4, xx => {
              const by = evalHill(196, h4, xx, LW4) + 3;
              drawBush(o.g, xx, by, 0.9 + (i % 3) * 0.18, '#15592e', '#2da649', '#63e370', '#c6ff9e');
              drawFlowerCluster(o.g, xx + 18, by - 2, ['#ffffff', '#f472b6', '#7dd3fc', '#c4b5fd']);
            });
          });
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time, qlv } = state;
        const nt = v === 1;
        if (layer === 0) {
          if (!nt) c.drawImage(SPR.sun, W - 146, -oy + 8, 98, 98);
          const off = (scroll * 0.04 + time * 0.14) % TW;
          for (let k = 0; k <= Math.ceil(W / TW); k++) {
            const bx = -off + k * TW;
            drawCloudBank(c, bx + 165, 42 - Math.max(0, oy * 0.45), 1.0, nt ? '#334d7a' : '#ffffff', nt ? '#1d2e4f' : '#cbe9f7', nt ? '#64748b' : '#fff');
            drawCloudBank(c, bx + 525, 26 - Math.max(0, oy * 0.55), 1.2, nt ? '#334d7a' : '#ffffff', nt ? '#1d2e4f' : '#cbe9f7', nt ? '#64748b' : '#fff');
            drawCloudBank(c, bx + 835, 56 - Math.max(0, oy * 0.32), 0.85, nt ? '#334d7a' : '#ffffff', nt ? '#1d2e4f' : '#cbe9f7', nt ? '#64748b' : '#fff');
          }
        } else if (layer === 2 && qlv < 2) {
          const off2 = ((scroll * 0.12) % LW2 + LW2) % LW2, h2 = [[2, 22, 0], [5, 8, 1.1]];
          c.save();
          for (let k = 0; k <= Math.ceil((W + 40) / LW2); k++) {
            [260, 575].forEach(wx0 => {
              const x = -off2 + k * LW2 + wx0, y = evalHill(140, h2, wx0, LW2) + 4;
              if (x < -30 || x > W + 30) return;
              c.strokeStyle = nt ? '#64748b' : '#cbd5e1'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 30); c.stroke();
              c.save(); c.translate(x, y - 30); c.rotate(time * 0.04 + wx0);
              c.strokeStyle = nt ? '#94a3b8' : '#ffffff'; c.lineWidth = 1.5;
              for (let b = 0; b < 3; b++) { c.rotate(TAU / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -12); c.stroke(); }
              c.fillStyle = '#34d399'; c.beginPath(); c.arc(0, 0, 2.2, 0, TAU); c.fill(); c.restore();
            });
            // Distant assembly robotic arm on hill
            const ax = -off2 + k * LW2 + 825, ay = evalHill(140, h2, 825, LW2) + 4;
            if (ax > -30 && ax < W + 30) drawAnimRoboticArm(c, ax, ay, time * 0.03, nt ? '#1e3a5f' : '#25634b', '#34d399');
          }
          c.restore();
        } else if (layer === 4 && qlv < 2) {
          c.fillStyle = nt ? 'rgba(56,189,248,.6)' : 'rgba(255,255,255,.72)';
          for (let i = 0; i < 4; i++) {
            const sx = ((i * 190 + time * 0.45 - scroll * 0.4) % (W + 40) + W + 40) % (W + 40) - 20;
            const sy = 76 + (i * 23) % 70 + Math.sin(time * 0.06 + i) * 6;
            c.fillRect(sx, sy, 2.5, 2.5);
          }
        }
      }
    },
    { // 2: Low voltage (Misty Mountains)
      sky: [[0, '#379dd0'], [0.55, '#89dfd0'], [1, '#d9f7e4']],
      nightSky: [[0, '#060f24'], [0.55, '#112744'], [1, '#1e4259']],
      stormSky: [[0, '#132236'], [0.55, '#284259'], [1, '#496b7d']],
      vg: 'rgba(6,26,22,.17)',
      gTop: '#6bc439', gHi: '#cffc9c', gEdge: '#244f1c', gBot: '#1c1610', gMid: '#382c1e',
      trace: '#2dd4bf', pulse: '#ccfbf1', via: '#115e59', gTex: 'moss',
      dust: ['#84cc16', '#94a3b8', '#4d7c0f'],
      build(wc, s, v, step) {
        const nt = v === 1;
        const pkY = x => 114 - Math.abs(Math.sin(TAU * x / LW1 * 2.5 + 0.3)) * 64 - Math.sin(TAU * x / LW1 * 5) * 11;
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          drawMountainRange(o.g, LW1, pkY, nt ? '#162a3d' : '#62a896', nt ? '#284661' : '#88ccb8', nt ? '#102030' : '#52917f', nt ? '#5eead4' : '#bef5e2', nt ? '#cbd5e1' : '#f1f5f9');
          [145, 590, 940].forEach(tx => tileWrapW(o.g, tx, 40, LW1, xx => drawTowerDetailed(o.g, xx, pkY(xx) + 5, 38, nt ? '#476985' : '#437e6d', nt ? '#7dd3fc' : '#a7f3d0')));
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s), h2 = [[2, 17, 0.9], [4, 8, 2.1]];
          drawLayeredHill(o.g, LW2, 150, h2, nt ? '#1a403a' : '#3b8c6e', nt ? '#0f2926' : '#205946', nt ? 'rgba(8,20,20,.28)' : 'rgba(18,52,40,.2)', nt ? '#2dd4bf' : '#8ae3c2', nt ? 'rgba(45,212,191,.35)' : 'rgba(167,243,208,.28)', '#99f6e4');
          for (let x = 20; x < LW2; x += 48) tileWrapW(o.g, x, 36, LW2, xx => drawDetailedPine(o.g, xx, evalHill(150, h2, xx, LW2) + 5, 24 + (xx % 10), 42 + (xx % 14), nt ? '#184a3d' : '#287358', nt ? '#0f3028' : '#184d3a', null, null));
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s), h3 = [[2, 15, 0.8], [5, 6, 1.9]];
          drawLayeredHill(o.g, LW3, 166, h3, nt ? '#133329' : '#2e755a', nt ? '#0a1f19' : '#174535', null, nt ? '#5eead4' : '#78d9b4', null, null);
          [250, 730].forEach(tx => tileWrapW(o.g, tx, 40, LW3, xx => drawTowerDetailed(o.g, xx, evalHill(166, h3, xx, LW3) + 5, 74, '#16382d', '#5eead4')));
          [[80, 34, 62], [185, 28, 50], [380, 38, 68], [540, 32, 56], [665, 30, 52], [860, 36, 64]].forEach(([x, pw, ph]) => {
            tileWrapW(o.g, x, 60, LW3, xx => drawDetailedPine(o.g, xx, evalHill(166, h3, xx, LW3) + 5, pw, ph, '#1c664e', '#0e3b2c', '#6ee7b7', '#5eead4'));
          });
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          [95, 280, 465, 670].forEach((x, i) => tileWrapW(o.g, x, 40, LW4, xx => drawBush(o.g, xx, 194, 0.85 + (i % 2) * 0.2, '#113b2c', '#1e5e46', '#2f8564', '#6ee7b7')));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time, qlv } = state;
        const nt = v === 1;
        if (layer === 0) {
          const offC = (scroll * 0.04 + time * 0.12) % TW;
          for (let k = 0; k <= Math.ceil(W / TW); k++) {
            const bx = -offC + k * TW;
            drawCloudBank(c, bx + 200, 34 - Math.max(0, oy * 0.45), 1.05, nt ? '#273d5e' : 'rgba(255,255,255,.92)', nt ? '#172740' : 'rgba(195,238,228,.85)', null);
            drawCloudBank(c, bx + 680, 48 - Math.max(0, oy * 0.38), 0.9, nt ? '#273d5e' : 'rgba(255,255,255,.9)', nt ? '#172740' : 'rgba(195,238,228,.85)', null);
          }
          if (qlv < 2) {
            // Subtle oscilloscope carrier wave high in upper atmosphere
            c.strokeStyle = nt ? 'rgba(45,212,191,.16)' : 'rgba(255,255,255,.18)'; c.lineWidth = 1.2; c.beginPath();
            for (let x = 0; x <= W; x += 18) {
              const wy = -oy + 28 + Math.sin(x * 0.03 + time * 0.06) * 6;
              x === 0 ? c.moveTo(x, wy) : c.lineTo(x, wy);
            }
            c.stroke();
          }
        } else if (layer === 3) {
          const off3 = ((scroll * 0.24) % LW3 + LW3) % LW3, pulse = (time * 0.05) % 1, h3 = [[2, 15, 0.8], [5, 6, 1.9]];
          for (let k = 0; k <= Math.ceil((W + 40) / LW3); k++) {
            [250, 730].forEach(tx => {
              const bx = -off3 + k * LW3 + tx, by = evalHill(166, h3, tx, LW3) + 5 - 74 - 7;
              if (bx < -40 || bx > W + 40) return;
              c.drawImage(SPR.beacon, bx - 12, by - 12, 24, 24);
              c.strokeStyle = `rgba(45,212,191,${(1 - pulse) * 0.6})`; c.lineWidth = 1.5;
              c.beginPath(); c.arc(bx, by, 6 + pulse * 22, -2.5, -0.6); c.stroke();
            });
          }
        }
      }
    },
    { // 3: Current flow (Waterfall Cliff Valley)
      sky: [[0, '#308ce0'], [0.55, '#87d3fa'], [1, '#d5f2ff']],
      nightSky: [[0, '#08152e'], [0.55, '#152f59'], [1, '#295180']],
      stormSky: [[0, '#122238'], [0.55, '#253d5c'], [1, '#466587']],
      vg: 'rgba(8,22,36,.18)',
      gTop: '#36cc70', gHi: '#a5f3fc', gEdge: '#175436', gBot: '#381d12', gMid: '#6b3d28',
      trace: '#38bdf8', pulse: '#e0f2fe', via: '#0369a1', gTex: 'canyon',
      dust: ['#38bdf8', '#b36544', '#4ade80'],
      build(wc, s, v, step) {
        const nt = v === 1;
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          drawMountainRange(o.g, LW1, x => 116 - Math.abs(Math.sin(TAU * x / LW1 * 3 + 0.6)) * 62, nt ? '#1e3354' : '#5fa6da', nt ? '#2f4c75' : '#81bee8', nt ? '#162640' : '#4d8ec2', nt ? '#7dd3fc' : '#bae6fd', null);
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s);
          W3_CLIFFS.forEach(([cx0, cy0, cw, ch], idx) => {
            tileWrapW(o.g, cx0, 140, LW2, xx => {
              const cg = o.g.createLinearGradient(xx, cy0, xx + cw, cy0 + ch);
              cg.addColorStop(0, nt ? '#54372d' : '#c77550'); cg.addColorStop(1, nt ? '#36211b' : '#965035');
              o.g.fillStyle = cg; o.g.fillRect(xx, cy0, cw, ch);
              o.g.fillStyle = nt ? '#261612' : '#7a3c24'; o.g.fillRect(xx + cw * 0.64, cy0 + 8, cw * 0.36, ch - 8);
              o.g.fillStyle = nt ? '#1c6b42' : '#33b868'; o.g.fillRect(xx - 4, cy0 - 6, cw + 8, 9);
              o.g.fillStyle = '#0284c7'; o.g.fillRect(xx + cw * 0.36, cy0 - 2, 28, ch + 2);
              o.g.fillStyle = '#38bdf8'; o.g.fillRect(xx + cw * 0.36 + 5, cy0 - 2, 16, ch + 2);
              drawDetailedTree(o.g, xx + cw * 0.18, cy0 - 3, 0.86 + (idx % 2) * 0.14, '#593424', '#7a4a34', '#177542', '#34bd6b', '#6ee79c', '#a5f3fc', '#bae6fd', '#e0f2fe');
            });
          });
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s);
          [[190, 174, 0.92], [510, 172, 1.02], [820, 176, 0.88]].forEach(([x, y, sc]) => {
            tileWrapW(o.g, x, 80, LW3, xx => drawDetailedTree(o.g, xx, y, sc, '#5c3524', '#7d4b34', '#1a7a47', '#3cd178', '#7bf2ab', '#bae6fd', '#bae6fd', '#e0f2fe'));
          });
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          [85, 260, 440, 630, 785].forEach((x, i) => tileWrapW(o.g, x, 50, LW4, xx => drawBush(o.g, xx, 196, 0.95 + (i % 2) * 0.2, '#145233', '#289457', '#5ae08e', '#bae6fd')));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time } = state;
        const nt = v === 1;
        if (layer === 0) {
          const offC = (scroll * 0.04 + time * 0.14) % TW;
          for (let k = 0; k <= Math.ceil(W / TW); k++) {
            const bx = -offC + k * TW;
            drawCloudBank(c, bx + 145, 34 - Math.max(0, oy * 0.4), 1.0, nt ? '#273d5e' : '#fff5ea', nt ? '#172740' : '#d9ecfc', null);
            drawCloudBank(c, bx + 605, 46 - Math.max(0, oy * 0.32), 1.1, nt ? '#273d5e' : '#fff5ea', nt ? '#172740' : '#d9ecfc', null);
          }
        } else if (layer === 2) {
          const off2 = ((scroll * 0.12) % LW2 + LW2) % LW2, flow = (time * 2.5) % 28;
          c.save(); c.lineCap = 'round';
          for (let k = 0; k <= Math.ceil((W + 40) / LW2); k++) {
            W3_CLIFFS.forEach(([cx0, cy0, cw]) => {
              const lx = -off2 + k * LW2 + cx0, fx = lx + cw * 0.36 + 14;
              if (lx + cw < -40 || lx > W + 40) return;
              c.strokeStyle = '#e0f2fe'; c.lineWidth = 2.6; c.setLineDash([12, 16]); c.lineDashOffset = -flow;
              c.beginPath(); c.moveTo(fx - 4, cy0); c.lineTo(fx - 4, G); c.moveTo(fx + 5, cy0 + 6); c.lineTo(fx + 5, G); c.stroke();
              c.setLineDash([]);
              c.fillStyle = 'rgba(224,242,254,.72)';
              const r1 = 7 + Math.sin(time * 0.24 + cx0) * 2.2;
              c.beginPath(); c.arc(fx - 6, G - 4, r1, 0, TAU); c.arc(fx + 6, G - 3, r1 * 0.8, 0, TAU); c.fill();
            });
          }
          c.restore();
        }
      }
    },
    { // 4: Signal noise (Enchanted Fiber Forest)
      sky: [[0, '#041814'], [0.55, '#0b3e33'], [1, '#1c7c66']],
      nightSky: [[0, '#020c12'], [0.55, '#07272e'], [1, '#105259']],
      stormSky: [[0, '#041216'], [0.55, '#0b2c33'], [1, '#194c52']],
      vg: 'rgba(2,12,10,.36)',
      gTop: '#72d640', gHi: '#bef264', gEdge: '#1b4a23', gBot: '#09110e', gMid: '#162621',
      trace: '#2dd4bf', pulse: '#a7f3d0', via: '#0f766e', gTex: 'roots',
      dust: ['#bef264', '#2dd4bf', '#163b31'],
      build(wc, s, v, step) {
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          for (let x = 40; x < LW1; x += 80) { const w = 16 + (x % 17); tileWrapW(o.g, x, 50, LW1, xx => { o.g.fillStyle = '#13594a'; o.g.fillRect(xx, 0, w, LH); }); }
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s);
          for (let x = 55; x < LW2; x += 135) { const w = 24 + (x % 13); tileWrapW(o.g, x, 60, LW2, xx => drawCableRootTree(o.g, xx, 198, w, '#0a382e', '#15594a', 'rgba(45,212,191,.5)')); }
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s);
          [85, 295, 515, 725, 895].forEach((x, i) => tileWrapW(o.g, x, 60, LW3, xx => drawCableRootTree(o.g, xx, 202, 26 + (i % 2) * 8, '#05211b', '#0d3d33', '#2dd4bf')));
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          [60, 190, 330, 475, 620, 760].forEach((x, i) => tileWrapW(o.g, x, 40, LW4, xx => drawGlowFern(o.g, xx, 202, 0.85 + (i % 3) * 0.22, '#0c4536', '#5eead4')));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time, qlv } = state;
        const baseA = c.globalAlpha, topY = -oy - 20;
        if (layer === 1) {
          c.save(); c.fillStyle = 'rgba(110,231,183,.085)';
          for (let i = 0; i < 3; i++) {
            const x0 = 100 + i * 260 + Math.sin(time * 0.018 + i * 1.3) * 26;
            c.beginPath(); c.moveTo(x0, topY); c.lineTo(x0 + 58, topY); c.lineTo(x0 + 165, G); c.lineTo(x0 + 82, G); c.closePath(); c.fill();
          }
          c.restore();
        } else if (layer === 3 && qlv < 2) {
          // Rising optical data packets on cyber trunks
          const o3 = ((scroll * 0.24) % LW3 + LW3) % LW3;
          c.fillStyle = '#5eead4';
          [85, 295, 515, 725, 895].forEach((x, i) => {
            const py = G - ((time * 2.2 + i * 38) % 160);
            for (let k = 0; k <= Math.ceil((W + 40) / LW3); k++) {
              const tx = x - o3 + k * LW3 + 5;
              if (tx > -10 && tx < W + 10) c.fillRect(tx, py, 2.5, 8);
            }
          });
        } else if (layer === 4) {
          const fySpan = Math.max(135, G + oy - 55), nFly = qlv >= 1 ? 8 : 14;
          c.save();
          for (let i = 0; i < nFly; i++) {
            const fx = ((i * 97 - scroll * 0.28 + Math.sin(time * 0.035 + i * 1.7) * 22) % (W + 40) + W + 40) % (W + 40) - 20;
            const fy = -oy + 28 + ((i * 67) % fySpan) + Math.cos(time * 0.045 + i * 2.1) * 10;
            const sz = 12 + ((i % 3) * 5);
            c.globalAlpha = baseA * (0.45 + 0.45 * Math.sin(time * 0.08 + i * 1.3));
            c.drawImage(SPR.firefly, fx - sz / 2, fy - sz / 2, sz, sz);
          }
          c.restore();
        }
      }
    },
    { // 5: Overclock (Sunset Solar Desert)
      sky: [[0, '#b53b16'], [0.45, '#ea580c'], [0.78, '#f59e0b'], [1, '#fde068']],
      nightSky: [[0, '#110924'], [0.55, '#2e1745'], [1, '#61274a']],
      stormSky: [[0, '#261419'], [0.55, '#572723'], [1, '#964c26']],
      vg: 'rgba(36,10,2,.20)',
      gTop: '#e08c2b', gHi: '#fde68a', gEdge: '#3b1c0a', gBot: '#241005', gMid: '#4f270e',
      trace: '#fbbf24', pulse: '#fffbeb', via: '#92400e', gTex: 'ripples',
      dust: ['#fde68a', '#f59e0b', '#c26a1f'],
      build(wc, s, v, step) {
        const nt = v === 1;
        const h5a = [[2, 17, 1.9], [4, 6, 0.6]], h5b = [[3, 13, 0.4], [5, 5, 2.2]], h5c = [[3, 9, 1.1]];
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          drawLayeredHill(o.g, LW1, 130, [[2, 24, 0.4], [4, 9, 1.5]], nt ? '#492861' : '#f0a042', nt ? '#231230' : '#bf611d', nt ? 'rgba(20,10,34,.3)' : 'rgba(120,45,10,.22)', nt ? '#c084fc' : '#fde047', null, null);
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s);
          drawLayeredHill(o.g, LW2, 158, h5a, nt ? '#36214a' : '#b86d39', nt ? '#211330' : '#874821', nt ? 'rgba(14,8,24,.3)' : 'rgba(92,34,6,.2)', nt ? '#d8b4fe' : '#f6c96b', null, null);
          [140, 420, 700, 960].forEach(x => tileWrapW(o.g, x, 50, LW2, xx => drawSolarDetailed(o.g, xx, evalHill(158, h5a, xx, LW2) + 5, 0.82)));
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s);
          drawLayeredHill(o.g, LW3, 178, h5b, nt ? '#261636' : '#996242', nt ? '#180d24' : '#73442a', null, nt ? '#9333ea' : '#e0b26c', 'rgba(253,224,71,.16)', '#eab364');
          [240, 680].forEach(x => tileWrapW(o.g, x, 50, LW3, xx => drawSolarDetailed(o.g, xx, evalHill(178, h5b, xx, LW3) + 5, 0.96)));
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          drawLayeredHill(o.g, LW4, 198, h5c, nt ? '#1d1129' : '#7a4c34', nt ? '#12091c' : '#543220', null, null, null, null);
          [[90, 0.82], [295, 0.72], [510, 0.86], [715, 0.76]].forEach(([x, sc]) => {
            tileWrapW(o.g, x, 45, LW4, xx => drawCactusAnt(o.g, xx, evalHill(198, h5c, xx, LW4) + 5, sc, nt ? '#1e2b1b' : '#455837', nt ? '#10180d' : '#2c3b21', '#d6b35c'));
          });
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time } = state;
        const nt = v === 1;
        if (layer === 0) {
          if (!nt) c.drawImage(SPR.sun, 80, -oy + 6, 120, 120);
          const offC = (scroll * 0.04 + time * 0.1) % TW;
          for (let k = 0; k <= Math.ceil(W / TW); k++) {
            const bx = -offC + k * TW;
            drawCloudBank(c, bx + 240, 36 - Math.max(0, oy * 0.4), 1.15, nt ? '#472b61' : '#fde68a', nt ? '#28163b' : '#d97757', nt ? '#c084fc' : '#fffbeb');
            drawCloudBank(c, bx + 680, 48 - Math.max(0, oy * 0.3), 0.95, nt ? '#472b61' : '#fed7aa', nt ? '#28163b' : '#be533b', null);
          }
        } else if (layer === 4) {
          const off4 = ((scroll * 0.42) % LW4 + LW4) % LW4, p = (time * 0.045) % 1, h5c = [[3, 9, 1.1]];
          c.save(); c.strokeStyle = `rgba(253,224,71,${(1 - p) * 0.38})`; c.lineWidth = 1.4;
          for (let k = 0; k <= Math.ceil((W + 40) / LW4); k++) {
            [[90, 0.82], [295, 0.72], [510, 0.86], [715, 0.76]].forEach(([cx0, sc]) => {
              const ax = -off4 + k * LW4 + cx0, ay = evalHill(198, h5c, cx0, LW4) + 5 - 54 * sc;
              if (ax < -30 || ax > W + 30) return;
              c.beginPath(); c.arc(ax, ay, 5 + p * 14, -2.4, -0.7); c.stroke();
            });
          }
          c.restore();
        }
      }
    },
    { // 6: Power surge (Ancient Capacitor Pyramids)
      sky: [[0, '#cf953c'], [0.55, '#eec975'], [1, '#fbf0c4']],
      nightSky: [[0, '#0e1129'], [0.55, '#1d244d'], [1, '#383f73']],
      stormSky: [[0, '#3b2b18'], [0.55, '#6b502a'], [1, '#9c7a42']],
      vg: 'rgba(36,22,4,.15)',
      gTop: '#eab34d', gHi: '#fef3c7', gEdge: '#5c3814', gBot: '#42250b', gMid: '#82501e',
      trace: '#f59e0b', pulse: '#fef9c3', via: '#78350f', gTex: 'sandstone',
      dust: ['#fef3c7', '#eab34d', '#b87c2a'],
      build(wc, s, v, step) {
        const nt = v === 1;
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          drawLayeredHill(o.g, LW1, 148, [[2, 15, 0.2]], nt ? '#232952' : '#dfb05a', nt ? '#171a38' : '#c7923a', null, null, null, null);
          [[180, 162, 140, 96], [530, 164, 110, 76], [880, 162, 155, 106]].forEach(([x, y, pw, ph]) => {
            tileWrapW(o.g, x, 100, LW1, xx => drawGlowPyramid(o.g, xx, y, pw, ph, nt ? '#333a6e' : '#e0a546', nt ? '#202447' : '#b37825', nt ? '#818cf8' : '#fef08a', nt ? '#38bdf8' : '#fef08a'));
          });
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s), h2 = [[2, 18, 1.5], [4, 7, 0.4]];
          drawLayeredHill(o.g, LW2, 166, h2, nt ? '#272d54' : '#c79958', nt ? '#171b36' : '#a67b3f', null, nt ? '#6366f1' : '#f5df9c', 'rgba(254,240,138,.18)', '#ebd07c');
          [150, 480, 820].forEach((x, i) => tileWrapW(o.g, x, 50, LW2, xx => drawTempleRuin(o.g, xx, evalHill(166, h2, xx, LW2) + 5, 0.8 + (i % 2) * 0.12, nt ? '#3b4270' : '#cca05a', nt ? '#24294a' : '#946d34', '#2dd4bf')));
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s), h3 = [[3, 12, 0.9]];
          drawLayeredHill(o.g, LW3, 184, h3, nt ? '#1d2140' : '#ab844f', nt ? '#12152b' : '#856235', null, null, null, null);
          [220, 690].forEach(x => tileWrapW(o.g, x, 50, LW3, xx => drawTempleRuin(o.g, xx, evalHill(184, h3, xx, LW3) + 4, 0.9, nt ? '#444c80' : '#c79b5b', nt ? '#262b4d' : '#8c6632', '#38bdf8')));
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s), h4 = [[3, 8, 2.1]];
          drawLayeredHill(o.g, LW4, 198, h4, nt ? '#171a30' : '#8c6b45', nt ? '#0e1021' : '#684d2d', null, null, null, null);
          [110, 350, 570, 745].forEach(x => tileWrapW(o.g, x, 55, LW4, xx => drawCactusAnt(o.g, xx, evalHill(198, h4, xx, LW4) + 4, 0.72, '#495e38', '#2e3d21', '#d6b35c')));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time, qlv } = state;
        if (layer === 0 && v !== 1) c.drawImage(SPR.sun, W * 0.68, -oy + 8, 94, 94);
        if (layer === 4 && qlv < 2) {
          c.save(); c.strokeStyle = v === 1 ? 'rgba(148,163,184,.12)' : 'rgba(254,243,199,.15)'; c.lineWidth = 1.1; c.beginPath();
          for (let i = 0; i < 6; i++) {
            const sx = ((i * 139 - scroll * 0.85 - time * 3.2) % (W + 120) + W + 120) % (W + 120) - 60;
            const sy = 66 + ((i * 19) % 52);
            c.moveTo(sx, sy); c.quadraticCurveTo(sx + 26, sy - 3, sx + 52, sy);
          }
          c.stroke(); c.restore();
        }
      }
    },
    { // 7: Arc flash (HV Substation & Lightning Storm)
      sky: [[0, '#091021'], [0.55, '#192640'], [1, '#32486e']],
      nightSky: [[0, '#050814'], [0.55, '#111930'], [1, '#243254']],
      stormSky: [[0, '#060b14'], [0.55, '#131e30'], [1, '#293c59']],
      vg: 'rgba(4,8,18,.36)',
      gTop: '#334155', gHi: '#7dd3fc', gEdge: '#0f172a', gBot: '#070b12', gMid: '#141e2e',
      trace: '#38bdf8', pulse: '#e0f2fe', via: '#0284c7', gTex: 'asphalt',
      dust: ['#7dd3fc', '#94a3b8', '#334155'],
      build(wc, s, v, step) {
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          drawMountainRange(o.g, LW1, x => 132 - Math.abs(Math.sin(TAU * x / LW1 * 3 + 0.5)) * 46, '#101829', '#1d2a45', '#0b111f', '#334155', null);
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s), h2 = [[2, 16, 1.2]];
          drawLayeredHill(o.g, LW2, 162, h2, '#22304d', '#121a2c', null, '#475569', null, null);
          const xs = [135, 405, 675, 945], ys = xs.map(x => evalHill(162, h2, x, LW2) + 4);
          xs.forEach((x, i) => tileWrapW(o.g, x, 60, LW2, xx => drawTowerDetailed(o.g, xx, ys[i], 66, '#2b3c5e', '#475569')));
          drawCatenarySpans(o.g, xs, ys, [-56, -46], LW2, 'rgba(148,163,184,.36)');
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s), h3 = [[2, 12, 0.3]];
          drawLayeredHill(o.g, LW3, 182, h3, '#1a243b', '#0e1424', null, '#334155', null, null);
          const xs = [160, 480, 800], ys = xs.map(x => evalHill(182, h3, x, LW3) + 4);
          xs.forEach((x, i) => tileWrapW(o.g, x, 70, LW3, xx => drawPylonDetailed(o.g, xx, ys[i], 102, '#0f172a', '#334155', '#38bdf8')));
          drawCatenarySpans(o.g, xs, ys, [-90, -66], LW3, 'rgba(148,163,184,.58)');
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          [100, 320, 560, 760].forEach(x => tileWrapW(o.g, x, 40, LW4, xx => drawBush(o.g, xx, 202, 0.85, '#0b1120', '#162138', '#243554', '#38bdf8')));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time, qlv, onBolt } = state;
        if (layer === 0) {
          const b = boltState(time);
          if (b && b.f > 0) {
            if (onBolt) onBolt(b.slot);
            c.save(); c.fillStyle = `rgba(186,230,253,${b.f * 0.19})`;
            c.fillRect(-20, -oy - 20, W + 40, G + oy + 20);
            const lx = ((b.slot * 271) % Math.max(180, W - 120)) + 60;
            c.strokeStyle = `rgba(224,242,254,${b.f * 0.88})`; c.lineWidth = 2.3;
            c.beginPath(); c.moveTo(lx, -oy + 10); c.lineTo(lx - 16, 42); c.lineTo(lx + 10, 70); c.lineTo(lx - 12, 118); c.stroke();
            c.restore();
          }
          const offC = (scroll * 0.07 + time * 0.24) % TW;
          for (let k = 0; k <= Math.ceil(W / TW); k++) {
            const bx = -offC + k * TW;
            drawCloudBank(c, bx + 160, 26 - Math.max(0, oy * 0.45), 1.3, '#2a3a59', '#141d2e', '#475569');
            drawCloudBank(c, bx + 540, 18 - Math.max(0, oy * 0.55), 1.45, '#2a3a59', '#141d2e', '#475569');
          }
        } else if (layer === 4) {
          c.save(); c.strokeStyle = 'rgba(148,197,255,.18)'; c.lineWidth = 1; c.beginPath();
          const nRain = qlv >= 1 ? 10 : 18;
          for (let i = 0; i < nRain; i++) {
            const rx = ((i * 79 - scroll * 0.65 - time * 4.5) % (W + 40) + W + 40) % (W + 40) - 20;
            const ry = (((i * 43 + time * 9) % (G + oy + 20)) + G + oy + 20) % (G + oy + 20) - oy;
            if (ry > G - 70 && i % 2) continue;
            c.moveTo(rx, ry); c.lineTo(rx - 3, ry + 10);
          }
          c.stroke(); c.restore();
        }
      }
    },
    { // 8: Meltdown (Automated Solder Foundry)
      sky: [[0, '#140709'], [0.55, '#3d0f12'], [1, '#8c2414']],
      nightSky: [[0, '#090306'], [0.55, '#26090e'], [1, '#5e1714']],
      stormSky: [[0, '#12080a'], [0.55, '#301114'], [1, '#6e2116']],
      vg: 'rgba(14,3,2,.38)',
      gTop: '#40221d', gHi: '#ff8a33', gEdge: '#170807', gBot: '#0c0404', gMid: '#210c0a',
      trace: '#ff6b2b', pulse: '#fde047', via: '#9a3412', gTex: 'basalt',
      dust: ['#ff6b2b', '#fde047', '#40221d'],
      build(wc, s, v, step) {
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          [[180, 178, 200, 118], [580, 178, 230, 130], [960, 178, 195, 112]].forEach(([vx, vy, vw, vh]) => {
            tileWrapW(o.g, vx, 130, LW1, xx => drawVolcano(o.g, xx, vy, vw, vh, '#240b0d', '#3b1214', '#ff6b2b'));
          });
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s);
          drawLayeredHill(o.g, LW2, 162, [[2, 18, 0.6], [5, 7, 1.7]], '#240d0d', '#120606', null, 'rgba(255,107,43,.35)', null, null);
          const rg = o.g.createLinearGradient(0, 174, 0, 204); rg.addColorStop(0, '#ea580c'); rg.addColorStop(0.5, '#ff8a24'); rg.addColorStop(1, '#facc15');
          o.g.fillStyle = rg; o.g.fillRect(0, 176, LW2, 24);
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s);
          [120, 440, 760].forEach(ax => tileWrapW(o.g, ax, 75, LW3, xx => {
            drawFoundryArch(o.g, xx, 196, 74, 76, '#170a0a', '#fb923c');
            o.g.drawImage(SPR.lavaGlow, xx - 50, 152, 100, 60);
          }));
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          [95, 305, 535, 730].forEach((x, i) => tileWrapW(o.g, x, 40, LW4, xx => {
            o.g.fillStyle = '#140808'; o.g.beginPath(); o.g.moveTo(xx - 22, 208); o.g.lineTo(xx - 8, 180 - (i % 2) * 10); o.g.lineTo(xx + 8, 184); o.g.lineTo(xx + 24, 208); o.g.closePath(); o.g.fill();
          }));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time, qlv } = state;
        const baseA = c.globalAlpha;
        if (layer === 2) {
          const flow = (time * 1.8) % 48;
          c.save(); c.fillStyle = 'rgba(255,115,30,.22)'; c.fillRect(-20, 168, W + 40, 14);
          c.strokeStyle = 'rgba(255,250,200,.82)'; c.lineWidth = 2; c.setLineDash([16, 28]); c.lineDashOffset = -flow;
          c.beginPath(); c.moveTo(-20, 184); c.lineTo(W + 40, 184); c.stroke(); c.setLineDash([]);
          if (qlv < 2) {
            const off2 = ((scroll * 0.12) % LW2 + LW2) % LW2;
            for (let k = 0; k <= Math.ceil((W + 40) / LW2); k++) {
              [310, 790].forEach((ax, i) => {
                const x = -off2 + k * LW2 + ax;
                if (x > -40 && x < W + 40) drawAnimRoboticArm(c, x, 174, time * 0.035 + i, '#3b1214', '#fb923c');
              });
            }
          }
          c.restore();
        } else if (layer === 4) {
          const nE = qlv >= 1 ? 8 : 14;
          c.save();
          for (let i = 0; i < nE; i++) {
            const ex = ((i * 83 - scroll * 0.32 + Math.sin(time * 0.04 + i) * 15) % (W + 40) + W + 40) % (W + 40) - 20;
            const ey = G - (((i * 37 + time * 1.4) % (185 + oy)));
            const sz = 8 + (i % 3) * 4;
            c.globalAlpha = baseA * (0.5 + 0.4 * Math.sin(time * 0.1 + i));
            c.drawImage(SPR.ember, ex - sz / 2, ey - sz / 2, sz, sz);
          }
          c.restore();
        }
      }
    },
    { // 9: Superconductor (Cryo Crystal Land)
      sky: [[0, '#09142c'], [0.55, '#193860'], [1, '#4c82ad']],
      nightSky: [[0, '#040a1a'], [0.55, '#0e2342'], [1, '#274d75']],
      stormSky: [[0, '#0b1629'], [0.55, '#1d3554'], [1, '#426487']],
      vg: 'rgba(6,14,28,.22)',
      gTop: '#d8f3ff', gHi: '#ffffff', gEdge: '#0369a1', gBot: '#0c233a', gMid: '#1e4e73',
      trace: '#22d3ee', pulse: '#f9a8d4', via: '#0284c7', gTex: 'snow',
      dust: ['#ffffff', '#bae6fd', '#f9a8d4'],
      build(wc, s, v, step) {
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          drawMountainRange(o.g, LW1, x => 124 - Math.abs(Math.sin(TAU * x / LW1 * 2.5 + 0.4)) * 64, '#3c73a3', '#7cb8e3', '#3d76a6', '#e0f2fe', '#f8fafc');
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s), h2 = [[2, 17, 1.1], [4, 8, 2.2]];
          drawLayeredHill(o.g, LW2, 158, h2, '#93d4f5', '#3e7aa8', null, '#e0f2fe', 'rgba(244,114,182,.35)', '#f9a8d4');
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s), h3 = [[2, 11, 2.0]];
          drawLayeredHill(o.g, LW3, 178, h3, '#bae6fd', '#4f91bd', null, '#ffffff', null, null);
          [[95, 1.0], [290, 0.82], [485, 1.15], [685, 0.88], [865, 1.02]].forEach(([x, sc]) => {
            tileWrapW(o.g, x, 60, LW3, xx => drawCrystalCluster(o.g, xx, evalHill(178, h3, xx, LW3) + 5, sc, '#e0f2fe', '#38bdf8', '#ffffff', '#f472b6'));
          });
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          [110, 360, 610, 790].forEach((x, i) => tileWrapW(o.g, x, 45, LW4, xx => drawCrystalCluster(o.g, xx, 202, 0.52 + (i % 2) * 0.14, '#bae6fd', '#0284c7', '#e0f2fe', '#f9a8d4')));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state) {
        const { W, oy, scroll, time, qlv } = state;
        if (layer === 0) {
          c.save();
          const baseTop = Math.max(-oy + 16, 12 - oy * 0.45);
          for (let band = 0; band < 2; band++) {
            c.fillStyle = band === 0 ? 'rgba(244,114,182,.24)' : 'rgba(103,232,249,.18)';
            c.beginPath(); c.moveTo(-20, baseTop + 44);
            for (let x = -20; x <= W + 40; x += 28) c.lineTo(x, baseTop + 14 + band * 14 + Math.sin(x * 0.012 + time * 0.025 + band * 2) * 14);
            for (let x = W + 40; x >= -20; x -= 28) c.lineTo(x, baseTop + 50 + band * 14 + Math.sin(x * 0.012 + time * 0.025 + band * 2) * 10);
            c.closePath(); c.fill();
          }
          c.restore();
        } else if (layer === 4) {
          c.fillStyle = 'rgba(255,255,255,.78)';
          for (let i = 0; i < (qlv >= 1 ? 10 : 16); i++) {
            const sx = ((i * 67 - scroll * 0.28 + Math.sin(time * 0.035 + i) * 14) % (W + 20) + W + 20) % (W + 20) - 10;
            const sy = (((i * 47 + time * 1.45) % (G + oy + 10)) + G + oy + 10) % (G + oy + 10) - oy;
            c.beginPath(); c.arc(sx, sy, 1.7 + (i % 2) * 0.8, 0, TAU); c.fill();
          }
        }
      }
    },
    { // 10: Singularity (Starry Cosmos & Mirror Lake)
      sky: [[0, '#050314'], [0.55, '#140e38'], [1, '#2c1f69']],
      stormSky: [[0, '#08061a'], [0.55, '#1a1540'], [1, '#362870']],
      vg: 'rgba(4,3,14,.36)',
      gTop: '#1b1640', gHi: '#7dd3fc', gEdge: '#0c0922', gBot: '#060412', gMid: '#110d2b',
      trace: '#38bdf8', pulse: '#e879f9', via: '#6d28d9', gTex: 'obsidian',
      dust: ['#a5f3fc', '#e879f9', '#6366f1'],
      build(wc, s, v, step) {
        if (step === 1) {
          const o = mkOff(LW1, LH, s);
          drawMountainRange(o.g, LW1, x => 128 - Math.abs(Math.sin(TAU * x / LW1 * 3 + 0.8)) * 54, '#0c0924', '#17123d', '#09061a', 'rgba(129,140,248,.32)', null);
          [50, 180, 310, 450, 590, 730, 870, 1040].forEach((px, i) => tileWrapW(o.g, px, 40, LW1, xx => drawDetailedPine(o.g, xx, 150, 24 + (i % 3) * 7, 58 + (i % 2) * 16, '#141038', '#0b0821', null, null)));
          wc.l1 = o.cv;
        } else if (step === 2) {
          const o = mkOff(LW2, LH, s);
          drawLayeredHill(o.g, LW2, 150, [[2, 9, 0.5]], '#2a2461', '#1e1a4a', null, '#6366f1', null, null);
          const lg = o.g.createLinearGradient(0, 154, 0, 206); lg.addColorStop(0, '#172254'); lg.addColorStop(0.5, '#273a7a'); lg.addColorStop(1, '#18204d');
          o.g.fillStyle = lg; o.g.fillRect(0, 154, LW2, 54);
          wc.l2 = o.cv;
        } else if (step === 3) {
          const o = mkOff(LW3, LH, s);
          [170, 490, 790].forEach((px, i) => tileWrapW(o.g, px, 40, LW3, xx => drawDetailedPine(o.g, xx, 158, 28 + (i % 2) * 6, 62, '#100d30', '#07051a', '#6366f1', null)));
          wc.l3 = o.cv;
        } else if (step === 4) {
          const o = mkOff(LW4, LH, s);
          [95, 330, 585, 785].forEach((x, i) => tileWrapW(o.g, x, 75, LW4, xx => drawDetailedTree(o.g, xx, 194, 1.02 - (i % 2) * 0.14, '#070517', '#151136', '#0a081f', '#120e33', '#1e184f', '#38bdf8', '#38bdf8', '#a5f3fc')));
          wc.l4 = o.cv;
        }
      },
      anim(c, layer, v, state, wc2) {
        const { W, oy, scroll, time, qlv } = state;
        const baseA = c.globalAlpha, mx = W * 0.35, my = -oy + 48;
        if (layer === 0) {
          c.save();
          c.drawImage(SPR.neb1, W * 0.12, -oy - 16, 180, 140);
          c.drawImage(SPR.neb2, W * 0.52, -oy - 6, 150, 130);
          c.fillStyle = '#ffffff';
          for (let i = 0; i < (qlv >= 1 ? 18 : 30); i++) {
            const sx = ((i * 107 - scroll * 0.03) % (W + 20) + W + 20) % (W + 20) - 10;
            const sy = -oy + 10 + ((i * 59) % Math.max(90, 115 + oy));
            c.globalAlpha = baseA * (0.3 + 0.65 * Math.abs(Math.sin(time * 0.04 + i * 1.7)));
            c.fillRect(sx, sy, 1.6, 1.6);
          }
          const bhx = W * 0.72, bhy = -oy + 52;
          c.globalAlpha = baseA * 0.85; c.drawImage(SPR.gViolet, bhx - 36, bhy - 36, 72, 72);
          c.fillStyle = '#020108'; c.beginPath(); c.arc(bhx, bhy, 12, 0, TAU); c.fill();
          c.strokeStyle = '#e879f9'; c.lineWidth = 2.2; c.beginPath(); c.ellipse(bhx, bhy, 26, 7, -0.25, time * 0.06, time * 0.06 + 4.8); c.stroke();
          c.globalAlpha = baseA; c.drawImage(SPR.moon, mx - 54, my - 54, 108, 108);
          c.fillStyle = '#f8fafc'; c.beginPath(); c.arc(mx, my, 25, 0, TAU); c.fill();
          c.restore();
        } else if (layer === 2 && wc2 && wc2.l1 && qlv < 2) {
          c.save(); c.globalAlpha = baseA * 0.45; c.fillStyle = 'rgba(224,231,255,.36)';
          for (let row = 0; row < 8; row++) {
            const wy = 157 + row * 5, rw = Math.max(8, 36 - row * 2.5 + Math.sin(time * 0.1 + row * 1.2) * 7);
            c.fillRect(mx - rw / 2 + Math.sin(time * 0.08 + row * 1.6) * 4, wy, rw, 2.2);
          }
          c.restore();
        }
      }
    }
  ];

  // ---------------- INCREMENTAL 6-STEP WORLD CACHE ----------------

  function buildWorldGroundTile(w, isNt) {
    const o = mkOff(64, 64, 1), g = o.g;
    g.fillStyle = isNt ? '#182238' : w.gMid; g.fillRect(0, 0, 64, 64);
    let sd = 101 + WORLDS.indexOf(w) * 7919;
    const rnd = () => ((sd = (sd * 48271) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 16; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.14)';
      g.beginPath(); g.ellipse(rnd() * 58, rnd() * 58, 3 + rnd() * 6, 1.5 + rnd() * 2, 0, 0, TAU); g.fill();
    }
    g.strokeStyle = w.trace; g.globalAlpha = 0.2; g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(0, 18); g.lineTo(24, 18); g.lineTo(32, 26); g.lineTo(64, 26); g.moveTo(0, 48); g.lineTo(42, 48); g.stroke();
    return o.cv;
  }

  function buildWorldPitTex(w, idx, varId) {
    const o = mkOff(256, 96, 1), g = o.g, nt = varId === 1;
    const gr = g.createLinearGradient(0, 0, 0, 96);
    gr.addColorStop(0, nt ? '#0d1526' : w.gEdge); gr.addColorStop(0.55, nt ? '#060a14' : w.gBot); gr.addColorStop(1, '#020305');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 96);
    g.strokeStyle = w.trace; g.globalAlpha = nt ? 0.28 : 0.2; g.lineWidth = 1.2;
    for (let x = 16; x < 256; x += 48) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x, 42); g.lineTo(x + 14, 56); g.lineTo(x + 14, 88); g.stroke(); }
    return o.cv;
  }

  function softenFarLayer(cv0, tw, h, s) {
    if (!cv0 || s < 1) return cv0;
    try {
      const ds = Math.max(0.55, s * 0.55), t = mkOff(tw, h, ds);
      t.g.imageSmoothingEnabled = true; t.g.imageSmoothingQuality = 'high';
      t.g.drawImage(cv0, 0, 0, tw, h);
      const out = mkOff(tw, h, s);
      out.g.imageSmoothingEnabled = true; out.g.imageSmoothingQuality = 'high';
      out.g.drawImage(t.cv, 0, 0, tw, h);
      cv0.width = 0; cv0.height = 0; t.cv.width = 0; t.cv.height = 0;
      return out.cv;
    } catch (e) { return cv0; }
  }

  function createWorldCacheManager(mainCtxProvider) {
    let cacheSlots = [], warmJob = null, compCv = null, compCtx = null;

    function initEmptyCache(key, builtScale) {
      const wi = worldInfo(key), w = WORLDS[wi.idx];
      const o = mkOff(4, 128, 1), gr = o.g.createLinearGradient(0, G - 42, 0, G + 120);
      gr.addColorStop(0, wi.varId === 1 ? (wi.idx < 6 ? '#1b2540' : w.gMid) : w.gMid);
      gr.addColorStop(1, wi.varId === 1 ? (wi.idx < 6 ? '#0b1020' : w.gBot) : w.gBot);
      return { id: key, idx: wi.idx, varId: wi.varId, s: builtScale, step: 0, ready: false, skyTex: null, vgTex: null, laneHaze: null, groundGrad: gr, groundTile: null, groundPat: null, pitTex: null, l1: null, l2: null, l3: null, l4: null };
    }

    function runCacheStep(wc) {
      const w = WORLDS[wc.idx], v = wc.varId;
      if (wc.step === 0) {
        const sky = skyFor(w, v);
        wc.skyTex = makeSkyTex(sky); wc.vgTex = makeVgTex(v === 1 ? 'rgba(2,5,16,.28)' : v === 2 ? 'rgba(5,10,18,.26)' : w.vg);
        const hz = mkOff(4, 112, 1), hg = hz.g.createLinearGradient(0, 0, 0, 112);
        const hzCol = v === 1 ? 'rgba(10,14,34,.30)' : v === 2 ? 'rgba(14,22,38,.26)' : sky[sky.length - 1][1];
        hg.addColorStop(0, 'rgba(0,0,0,0)');
        if (v === 0) { hz.g.globalAlpha = 0.28; hg.addColorStop(0.55, hzCol); hg.addColorStop(1, hzCol); }
        else { hg.addColorStop(0.55, hzCol); hg.addColorStop(1, hzCol); }
        hz.g.fillStyle = hg; hz.g.fillRect(0, 0, 4, 112);
        wc.laneHaze = hz.cv;
      } else if (wc.step >= 1 && wc.step <= 4) {
        w.build(wc, wc.s, v, wc.step);
        if (wc.step === 1 && wc.l1 && wc.s >= 1) wc.l1 = softenFarLayer(wc.l1, LW1, LH, wc.s);
      } else if (wc.step === 5) {
        wc.groundTile = buildWorldGroundTile(w, v === 1 && wc.idx < 6);
        try { wc.groundPat = mainCtxProvider().createPattern(wc.groundTile, 'repeat'); } catch (e) {}
        wc.pitTex = buildWorldPitTex(w, wc.idx, v);
      }
      wc.step++;
      if (wc.step >= 6) wc.ready = true;
    }

    function finishWorldCache(wc) { while (!wc.ready) runCacheStep(wc); return wc; }
    function releaseWorldCache(wc) {
      if (!wc) return;
      [wc.skyTex, wc.vgTex, wc.laneHaze, wc.groundTile, wc.pitTex, wc.l1, wc.l2, wc.l3, wc.l4].forEach(cv0 => { if (cv0) { cv0.width = 0; cv0.height = 0; } });
      wc.groundPat = null;
    }

    return {
      sync(keyA, keyB, builtScale) {
        const keep = keyA === keyB ? [keyA] : [keyA, keyB];
        const next = [];
        for (const slot of cacheSlots) {
          if (keep.includes(slot.id)) next.push(slot);
          else releaseWorldCache(slot);
        }
        if (!next.some(s => s.id === keyA)) {
          if (warmJob && warmJob.id === keyA) { next.push(finishWorldCache(warmJob)); warmJob = null; }
          else next.push(finishWorldCache(initEmptyCache(keyA, builtScale)));
        }
        cacheSlots = next;
        if (keyB !== keyA) this.queueWarm(keyB, builtScale);
      },
      queueWarm(targetKey, builtScale) {
        if (cacheSlots.some(s => s.id === targetKey && s.ready)) return;
        if (warmJob && warmJob.id === targetKey) return;
        if (warmJob) releaseWorldCache(warmJob);
        warmJob = initEmptyCache(targetKey, builtScale);
      },
      stepWarm(bgCur, bgPrev) {
        if (!warmJob) return;
        runCacheStep(warmJob);
        if (warmJob.ready) {
          if (cacheSlots.length >= 2) {
            const drop = cacheSlots.findIndex(s => s.id !== bgCur && s.id !== bgPrev);
            if (drop >= 0) releaseWorldCache(cacheSlots.splice(drop, 1)[0]);
          }
          cacheSlots.push(warmJob);
          warmJob = null;
        }
      },
      hasWarmJob: () => !!warmJob,
      get(key, builtScale, bgCur, bgPrev) {
        let wc = cacheSlots.find(s => s.id === key);
        if (!wc) {
          if (warmJob && warmJob.id === key) { wc = finishWorldCache(warmJob); warmJob = null; }
          else wc = finishWorldCache(initEmptyCache(key, builtScale));
          if (cacheSlots.length >= 2) {
            const drop = cacheSlots.findIndex(s => s.id !== bgCur && s.id !== bgPrev);
            if (drop >= 0) releaseWorldCache(cacheSlots.splice(drop, 1)[0]);
          }
          cacheSlots.push(wc);
        }
        return wc;
      },
      rebuildAll(curId, nextId, builtScale, wPx, hPx) {
        cacheSlots.forEach(releaseWorldCache); cacheSlots = [];
        if (warmJob) { releaseWorldCache(warmJob); warmJob = null; }
        if (compCv) { compCv.width = wPx; compCv.height = hPx; }
        this.sync(curId, nextId, builtScale);
      },
      ensureCompCv(wPx, hPx) {
        if (!compCv) { compCv = document.createElement('canvas'); compCtx = compCv.getContext('2d', { alpha: true }); }
        if (compCv.width !== wPx || compCv.height !== hPx) { compCv.width = wPx; compCv.height = hPx; }
        return { compCv, compCtx };
      }
    };
  }

  const WORLDS_MOD = {
    NAMES,
    HUES,
    VAR_NAMES,
    TW, LW1, LW2, LW3, LW4, LH,
    SPR,
    WORLDS,
    worldForLv,
    worldInfo,
    boltState,
    createWorldCacheManager
  };

  root.RN = root.RN || {};
  root.RN.WORLDS = WORLDS_MOD;
})(typeof window !== 'undefined' ? window : globalThis);
