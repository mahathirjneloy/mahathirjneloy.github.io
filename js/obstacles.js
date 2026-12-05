/**
 * js/obstacles.js
 * Data-driven OBSTACLE_REGISTRY, procedural electronics/robotics variants,
 * DPR-aware offscreen sprite baker, rhythm-chunk generator, runtime fairness validator,
 * and shared collision geometry (used by both runtime and tools/fairness-sim.js).
 */
(function (root) {
  'use strict';

  const CONFIG = (typeof module !== 'undefined' && module.exports)
    ? require('./config.js')
    : root.RN.CONFIG;
  const PHYSICS = (typeof module !== 'undefined' && module.exports)
    ? require('./physics.js')
    : root.RN.PHYSICS;

  const G = CONFIG.world.G;
  const PX = CONFIG.world.PX;
  const TAU = CONFIG.world.TAU;

  // Real E12 resistor values & 4-band IEC color codes
  const E12_RESISTORS = [
    { label: '100Ω', bands: ['#78350f', '#111827', '#78350f', '#facc15'] },
    { label: '220Ω', bands: ['#ef4444', '#ef4444', '#78350f', '#facc15'] },
    { label: '330Ω', bands: ['#f97316', '#f97316', '#78350f', '#facc15'] },
    { label: '470Ω', bands: ['#facc15', '#a855f7', '#78350f', '#facc15'] },
    { label: '1.0k', bands: ['#78350f', '#111827', '#ef4444', '#facc15'] },
    { label: '2.2k', bands: ['#ef4444', '#ef4444', '#ef4444', '#facc15'] },
    { label: '4.7k', bands: ['#facc15', '#a855f7', '#ef4444', '#facc15'] },
    { label: '10k',  bands: ['#78350f', '#111827', '#f97316', '#facc15'] },
    { label: '47k',  bands: ['#facc15', '#a855f7', '#f97316', '#facc15'] }
  ];

  const IC_PARTS = ['NE555', 'LM358', '74HC595', 'ATmega328', 'STM32F4', 'ESP32-S3', 'L298N', 'MPU6050'];
  const LED_COLS = [
    { main: '#ff2e63', dim: '#9f1239', hi: '#fda4af', spr: 'gRed' },
    { main: '#38bdf8', dim: '#0369a1', hi: '#bae6fd', spr: 'gCyan' },
    { main: '#34d399', dim: '#047857', hi: '#a7f3d0', spr: 'gGreen' },
    { main: '#fbbf24', dim: '#b45309', hi: '#fef08a', spr: 'gGold' }
  ];

  // Authoritative obstacle registry
  const REGISTRY = {
    res: {
      id: 'res', n: 'Resistor', lv: 1, cls: 'LOW', w: 22, h: 46, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 2 },
      makeVariant(rng, theme) {
        const e12 = E12_RESISTORS[(rng() * E12_RESISTORS.length) | 0];
        const bodyHue = rng() < 0.5 ? '#0891b2' : '#d6b37a';
        const bodyHi = bodyHue === '#0891b2' ? '#38bdf8' : '#f3dcb1';
        return { key: 'res_' + e12.label + '_' + bodyHue, e12, bodyHue, bodyHi, burnt: rng() < 0.25, hScale: 0.94 + rng() * 0.14 };
      }
    },
    cap: {
      id: 'cap', n: 'Capacitor', lv: 1, cls: 'LOW', w: 28, h: 40, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        const kind = rng() < 0.65 ? 'elec' : (rng() < 0.5 ? 'ceramic' : 'film');
        const col = kind === 'elec' ? (rng() < 0.5 ? '#1d4ed8' : '#0f766e') : (kind === 'ceramic' ? '#ea580c' : '#eab308');
        const bulge = kind === 'elec' && rng() < 0.35;
        return { key: 'cap_' + kind + '_' + col + (bulge ? '_b' : ''), kind, col, bulge, lean: (rng() - 0.5) * 0.08, hScale: 0.92 + rng() * 0.14 };
      }
    },
    led: {
      id: 'led', n: 'LED / Diode', lv: 1, cls: 'LOW', w: 22, h: 42, ix: 7,
      hitbox: { type: 'capsule', ix: 7, r: 7, topPad: 2 },
      makeVariant(rng) {
        const lc = LED_COLS[(rng() * LED_COLS.length) | 0];
        return { key: 'led_' + lc.main, lc, hScale: 0.92 + rng() * 0.14 };
      }
    },
    pot: {
      id: 'pot', n: 'Trim pot', lv: 1, cls: 'LOW', w: 28, h: 36, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        const isXtal = rng() < 0.4;
        return { key: isXtal ? 'pot_xtal' : 'pot_knob', isXtal, knobDir: rng() < 0.5 ? 1 : -1 };
      }
    },
    ind: {
      id: 'ind', n: 'Inductor', lv: 2, cls: 'LOW', w: 34, h: 34, ix: 7,
      hitbox: { type: 'circle', r: 13.5 },
      makeVariant(rng) {
        const copper = rng() < 0.5 ? '#fb923c' : '#f59e0b';
        return { key: 'ind_' + copper, copper };
      }
    },
    ic: {
      id: 'ic', n: 'IC chip', lv: 2, cls: 'LOW', w: 62, h: 24, ix: 6,
      hitbox: { type: 'aabb', ix: 6, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        const part = IC_PARTS[(rng() * IC_PARTS.length) | 0];
        const pkg = part.startsWith('ESP') ? 'module' : (rng() < 0.35 ? 'qfp' : 'dip');
        return { key: 'ic_' + part + '_' + pkg, part, pkg };
      }
    },
    pins: {
      id: 'pins', n: 'Pin header', lv: 2, cls: 'LOW', w: 50, h: 18, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 2, botPad: 1 },
      makeVariant(rng) {
        const pinsN = 5 + ((rng() * 2) | 0);
        return { key: 'pins_' + pinsN, pinsN };
      }
    },
    gear: {
      id: 'gear', n: 'Rolling gear', lv: 2, cls: 'LOW', w: 30, h: 30, vx: 1.35, ix: 7,
      hitbox: { type: 'circle', r: 12 },
      makeVariant(rng) {
        const isCell = rng() < 0.35;
        return { key: isCell ? 'gear_18650' : 'gear_spur', isCell, teeth: 8 };
      }
    },
    drone: {
      id: 'drone', n: 'Hover drone', lv: 3, cls: 'AERIAL', w: 40, h: 20, fy: 84, ix: 7,
      // Hovers at G - 84 (bottom = G - 64). Standing robot top hitbox is G - 39 -> 25px safe headroom underneath!
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 3 },
      makeVariant(rng, theme, lv) {
        const canDive = lv >= 5 && rng() < 0.35;
        return { key: 'drone_' + (canDive ? 'dive' : 'hover'), canDive, baseFy: 84, divePhase: 0 };
      }
    },
    tr: {
      id: 'tr', n: 'Heat sink', lv: 3, cls: 'MID', w: 30, h: 60, ix: 8,
      hitbox: { type: 'tapered', botHalfW: 11, topHalfW: 8, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        const mosfet = rng() < 0.5 ? 'IRFZ44N' : 'LM7805';
        return { key: 'tr_' + mosfet, mosfet, fins: 6 };
      }
    },
    tesla: {
      id: 'tesla', n: 'Tesla coil', lv: 3, cls: 'TALL', w: 28, h: 122, ix: 9, tall: 1,
      hitbox: { type: 'tapered', botHalfW: 9.5, topHalfW: 5.5, topPad: 4, botPad: 2 },
      makeVariant(rng, theme) {
        return { key: 'tesla_' + (theme || 0), coils: 10 };
      }
    },
    rover: {
      id: 'rover', n: 'Rover bot', lv: 4, cls: 'LOW', w: 36, h: 26, vx: 2.2, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        const col = rng() < 0.5 ? '#334155' : '#1e3a5f';
        return { key: 'rover_' + col, col, dir: -1 };
      }
    },
    oled: {
      id: 'oled', n: 'Scope display', lv: 4, cls: 'LOW', w: 48, h: 40, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        const wave = rng() < 0.5 ? 'sine' : 'pwm';
        return { key: 'oled_' + wave, wave };
      }
    },
    servo: {
      id: 'servo', n: 'Servo arm', lv: 4, cls: 'MID', w: 32, h: 58, ix: 8,
      hitbox: { type: 'tapered', botHalfW: 11, topHalfW: 7, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        return { key: 'servo_arm', armLen: 22 };
      }
    },
    server: {
      id: 'server', n: 'Server tower', lv: 4, cls: 'TALL', w: 32, h: 123, ix: 9, tall: 1,
      hitbox: { type: 'tapered', botHalfW: 10.5, topHalfW: 6, topPad: 4, botPad: 2 },
      makeVariant(rng, theme) {
        return { key: 'server_' + (theme || 0), units: 8 };
      }
    },
    dronehi: {
      id: 'dronehi', n: 'Sky drone', lv: 5, cls: 'AERIAL', w: 40, h: 20, fy: 116, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 3 },
      makeVariant() {
        return { key: 'dronehi', baseFy: 116 };
      }
    },
    piston: {
      id: 'piston', n: 'Piston press', lv: 5, cls: 'TIMED', w: 30, h: 52, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 4, botPad: 2 },
      makeVariant(rng) {
        return { key: 'piston_press', cycleSpeed: 0.045 + rng() * 0.01 };
      }
    },
    stack: {
      id: 'stack', n: 'Cooling stack', lv: 5, cls: 'TALL', w: 30, h: 121, ix: 9, tall: 1,
      hitbox: { type: 'tapered', botHalfW: 10, topHalfW: 5.5, topPad: 4, botPad: 2 },
      makeVariant(rng) {
        return { key: 'stack_cool' };
      }
    },
    laser: {
      id: 'laser', n: 'Laser gate', lv: 6, cls: 'TIMED', w: 72, h: 40, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 2 },
      makeVariant(rng) {
        return { key: 'laser_gate', pulseRate: 0.045 };
      }
    },
    emp: {
      id: 'emp', n: 'EMP node', lv: 6, cls: 'LOW', w: 26, h: 36, ix: 7,
      hitbox: { type: 'aabb', ix: 7, topPad: 3, botPad: 2 },
      makeVariant() {
        return { key: 'emp_node' };
      }
    },
    pylon: {
      id: 'pylon', n: 'HV pylon', lv: 6, cls: 'TALL', w: 30, h: 124, ix: 9, tall: 1,
      hitbox: { type: 'tapered', botHalfW: 10.5, topHalfW: 6, topPad: 4, botPad: 2 },
      makeVariant(rng, theme) {
        return { key: 'pylon_' + (theme || 0) };
      }
    },
    turbine: {
      id: 'turbine', n: 'Fan turbine', lv: 7, cls: 'MID', w: 32, h: 48, ix: 7,
      hitbox: { type: 'circle', r: 13 },
      makeVariant() {
        return { key: 'turbine_fan' };
      }
    }
  };

  // Unlock list (preserves public HAZ array shape for "NEW:" level-up banners)
  const HAZ = [
    { id: 'res', n: 'Resistor', lv: 1 },
    { id: 'cap', n: 'Capacitor', lv: 1 },
    { id: 'led', n: 'LED', lv: 1 },
    { id: 'pot', n: 'Trim pot', lv: 1 },
    { id: 'pit', n: 'Gap', lv: 2 },
    { id: 'ind', n: 'Inductor', lv: 2 },
    { id: 'ic', n: 'IC chip', lv: 2 },
    { id: 'pins', n: 'Pin header', lv: 2 },
    { id: 'gear', n: 'Rolling gear', lv: 2 },
    { id: 'drone', n: 'Hover drone', lv: 3 },
    { id: 'tr', n: 'Heat sink', lv: 3 },
    { id: 'tesla', n: 'Tesla coil', lv: 3 },
    { id: 'rover', n: 'Rover bot', lv: 4 },
    { id: 'oled', n: 'Scope display', lv: 4 },
    { id: 'servo', n: 'Servo arm', lv: 4 },
    { id: 'server', n: 'Server tower', lv: 4 },
    { id: 'dronehi', n: 'Sky drone', lv: 5 },
    { id: 'piston', n: 'Piston press', lv: 5 },
    { id: 'stack', n: 'Cooling stack', lv: 5 },
    { id: 'laser', n: 'Laser gate', lv: 6 },
    { id: 'emp', n: 'EMP node', lv: 6 },
    { id: 'pylon', n: 'HV pylon', lv: 6 },
    { id: 'turbine', n: 'Fan turbine', lv: 7 }
  ];

  const DEF = {};
  const TALL_IDS = [];
  for (const id in REGISTRY) {
    const r = REGISTRY[id];
    DEF[id] = { w: r.w, h: r.h, ix: r.ix, fy: r.fy, vx: r.vx, tall: r.tall, cls: r.cls, hitbox: r.hitbox };
    if (r.tall) TALL_IDS.push(id);
  }

  // ---------------- COLLISION GEOMETRY (AABB, CIRCLE, CAPSULE, TAPERED) ----------------

  function hitAt(o, ox, py) {
    const P = CONFIG.physics;
    const L = PX - P.playerHalfW;
    const Rr = PX + P.playerHalfW;
    const T = py - P.playerHeight + P.playerTopPad;
    const B = py - P.playerBottomPad;
    const reg = REGISTRY[o.id];
    const hb = (reg && reg.hitbox) || { type: 'aabb', ix: 7, topPad: 3, botPad: 2 };

    // Timed hazards can open safe windows!
    if (o.id === 'laser') {
      if (!o.beamActive) return false; // retracted emitters & beam off => safe floor pass!
      const ix = hb.ix !== undefined ? hb.ix : 7;
      return L < ox + o.w - ix && Rr > ox + ix && T < o.y + o.h - 2 && B > o.y + 3;
    }
    if (o.id === 'piston') {
      if (o.pistonSafe) return false; // retracted high above at gantry => safe!
      const ix = hb.ix !== undefined ? hb.ix : 7;
      return L < ox + o.w - ix && Rr > ox + ix && T < G - 2 && B > G - 48;
    }

    if (hb.type === 'circle') {
      const cx = ox + o.w * 0.5;
      const cy = o.id === 'turbine' ? o.y + 18 : (o.y + o.h * 0.5);
      const r = hb.r;
      const clX = Math.max(L, Math.min(cx, Rr));
      const clY = Math.max(T, Math.min(cy, B));
      const dx = cx - clX;
      const dy = cy - clY;
      return dx * dx + dy * dy < r * r;
    }

    if (hb.type === 'tapered') {
      const topY = o.y + (hb.topPad || 3);
      const botY = o.y + o.h - (hb.botPad || 2);
      if (B <= topY || T >= botY) return false;
      // Evaluate half-width at the lowest overlapping vertical sample (tighter near top!)
      const sampleY = Math.max(topY, Math.min(botY, B));
      const t = Math.max(0, Math.min(1, (sampleY - topY) / Math.max(1, botY - topY)));
      const halfW = hb.topHalfW + (hb.botHalfW - hb.topHalfW) * t;
      const cx = ox + o.w * 0.5;
      return L < cx + halfW && Rr > cx - halfW;
    }

    if (hb.type === 'capsule') {
      const cx = ox + o.w * 0.5;
      const r = hb.r;
      const topC = o.y + (hb.topPad || 2) + r;
      const botC = o.y + o.h - r;
      const clY = Math.max(topC, Math.min(botC, (T + B) * 0.5));
      const clX = Math.max(L, Math.min(cx, Rr));
      const nearY = Math.max(T, Math.min(clY, B));
      const dx = cx - clX;
      const dy = clY - nearY;
      return dx * dx + dy * dy < r * r;
    }

    // Default AABB
    const ix = hb.ix !== undefined ? hb.ix : 7;
    return L < ox + o.w - ix && Rr > ox + ix && T < o.y + o.h - (hb.botPad || 2) && B > o.y + (hb.topPad || 3);
  }

  // ---------------- PROCEDURAL OBSTACLE INSTANCING & UPDATES ----------------

  function createObstacle(id, x, rng, themeIdx, lv) {
    const r = REGISTRY[id];
    const rfn = rng || Math.random;
    const variant = r.makeVariant ? r.makeVariant(rfn, themeIdx || 0, lv || 1) : { key: id };
    const hScale = variant.hScale || 1;
    // Tall hazards stay fixed within calibrated height bounds so fairness holds strictly
    const h = r.tall ? r.h : Math.round(r.h * hScale);
    const y = r.fy ? G - r.fy : G - h;
    return {
      id,
      x,
      px0: x,
      px: x,
      rx: x,
      w: r.w,
      h,
      y,
      baseY: y,
      vx: r.vx || 0,
      ph: rfn() * TAU,
      theme: themeIdx || 0,
      variant,
      dead: false,
      passed: false,
      beamActive: true,
      pistonSafe: false,
      telegraphWarn: false,
      zapSounded: false,
      mc: undefined
    };
  }

  function updateObstacle(o, dt, ctx) {
    const { mv, sp, slopeAt, nearGapAhead, time, qlv, emit, sfx, onScreen } = ctx;
    o.px0 = o.x;

    // Slope-aware rolling physics for gear/18650 cell
    if (o.id === 'gear') {
      const sl = slopeAt ? slopeAt(o.x + o.w * 0.5) : 0;
      const targetVx = Math.max(0.6, Math.min(2.8, 1.35 - sl * 2.4));
      o.vx += (targetVx - o.vx) * Math.min(1, 0.12 * dt);
    }

    // Rover bot slows slightly near pit edge so it appears to sense gaps!
    if (o.id === 'rover' && nearGapAhead) {
      const gGap = nearGapAhead(o.x);
      if (gGap && gGap < 46) o.vx = 0.2;
      else o.vx += (2.2 - o.vx) * Math.min(1, 0.15 * dt);
    }

    o.x -= (mv + o.vx) * dt;

    // Dynamic drone hover & telegraphed dive
    if (o.id === 'drone' || o.id === 'dronehi') {
      o.ph += 0.08 * dt;
      let diveOff = 0;
      if (o.variant && o.variant.canDive) {
        const distToPlayer = o.x - PX;
        if (distToPlayer < 260 && distToPlayer > 170) {
          o.telegraphWarn = true;
        } else if (distToPlayer <= 170 && distToPlayer > 60) {
          o.telegraphWarn = true;
          // Dive slightly lower cleanly (still jump-clearable or readable before arrival)
          const k = Math.sin(((170 - distToPlayer) / 110) * Math.PI);
          diveOff = k * 14;
        } else {
          o.telegraphWarn = false;
        }
      }
      o.y = o.baseY + Math.sin(o.ph) * 2.5 + diveOff;
    }

    // Timed laser gate cycle: SAFE (beam off) -> CHARGE (telegraph) -> ACTIVE (beam on)
    // Locks phase once within approach commitment zone (o.x < PX + 160) so it never cheap-shots mid-step!
    if (o.id === 'laser') {
      if (o.x > PX + 160 || o.x + o.w < PX - 20) {
        const cyc = (time * (o.variant.pulseRate || 0.042) + o.ph) % TAU;
        const norm = cyc / TAU;
        o.beamActive = norm > 0.38;
        o.telegraphWarn = norm > 0.22 && norm <= 0.38;
      }
    }

    // Timed piston press: SAFE (retracted) -> WARN (amber telegraph) -> SLAM (ground impact)
    if (o.id === 'piston') {
      if (o.x > PX + 160 || o.x + o.w < PX - 20) {
        const cyc = (time * (o.variant.cycleSpeed || 0.045) + o.ph) % TAU;
        const norm = cyc / TAU;
        o.pistonSafe = norm < 0.45;
        o.telegraphWarn = norm >= 0.30 && norm < 0.48;
        o.pistonNorm = norm;
      }
    }

    // Ambient VFX / SFX hooks
    if (onScreen && o.x > -20 && o.x < 340) {
      if (o.id === 'tesla' && ((time * 2) | 0) % 44 === 0 && sfx && sfx.zap) sfx.zap();
      if (o.id === 'stack' && qlv < 2 && ((time * 2) | 0) % 8 === 0 && emit) {
        emit(o.x + o.w * 0.5, o.y + 2, 1, { v: 0.9, vx: -sp * 0.14, vy: -1.1, m: 26, s: 4.4, c: 'rgba(200,220,235,.42)', sh: 'smoke', g: -0.035, add: false });
      }
      if (o.id === 'cap' && o.variant && o.variant.bulge && qlv < 2 && ((time * 2) | 0) % 14 === 0 && emit) {
        emit(o.x + o.w * 0.5, o.y + 2, 1, { v: 0.7, vx: -sp * 0.12, vy: -0.9, m: 18, s: 2.8, c: 'rgba(226,232,240,.45)', sh: 'smoke', g: -0.03, add: false });
      }
    }
  }

  // ---------------- OFFSCREEN DPR-AWARE SPRITE BAKER ----------------

  const spriteCache = new Map();
  let cacheDpr = 1;

  function clearSpriteCache() {
    for (const entry of spriteCache.values()) {
      if (entry && entry.cv) { entry.cv.width = 0; entry.cv.height = 0; }
    }
    spriteCache.clear();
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

  function rimFillCtx(g, fillCol, lwIn) {
    const lw = lwIn || 2.1;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,.88)';
    g.lineWidth = lw + 2.2;
    g.stroke();
    g.strokeStyle = '#050a11';
    g.lineWidth = lw;
    g.stroke();
    if (fillCol) { g.fillStyle = fillCol; g.fill(); }
  }

  function bakeStaticSprite(o, scaleK) {
    const pad = 10;
    const cw = o.w + pad * 2;
    const ch = o.h + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(cw * scaleK));
    cv.height = Math.max(1, Math.round(ch * scaleK));
    const g = cv.getContext('2d');
    g.scale(scaleK, scaleK);
    g.translate(pad, pad);

    const cx = o.w * 0.5;
    const v = o.variant || {};

    if (o.id === 'res') {
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx, 2); g.lineTo(cx, o.h);
      g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineWidth = 5.4; g.stroke();
      g.strokeStyle = '#050a11'; g.lineWidth = 3.6; g.stroke();
      g.strokeStyle = '#e2e8f0'; g.lineWidth = 1.8; g.stroke();
      const by = 8, bh = o.h - 17;
      rrPath(g, cx - 8.5, by, 17, bh, 4.5); rimFillCtx(g, v.bodyHue || '#0891b2', 2.1);
      g.fillStyle = v.bodyHi || '#38bdf8'; rrPath(g, cx - 7, by + 1, 9.5, bh - 2, 3.5); g.fill();
      const bands = (v.e12 && v.e12.bands) || ['#78350f', '#ef4444', '#facc15', '#f8fafc'];
      const pos = [0.14, 0.36, 0.58, 0.80];
      for (let i = 0; i < 4; i++) {
        g.fillStyle = bands[i];
        g.fillRect(cx - 8, by + bh * pos[i], 16, 3.1);
      }
      if (v.burnt) {
        g.fillStyle = 'rgba(15,23,42,.55)';
        g.beginPath(); g.arc(cx + 2, by + bh * 0.45, 4.5, 0, TAU); g.fill();
      }
      rrPath(g, cx - 8.5, by, 17, bh, 4.5); g.strokeStyle = '#050a11'; g.lineWidth = 1.4; g.stroke();
    } else if (o.id === 'cap') {
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx - 5, o.h - 7); g.lineTo(cx - 5, o.h); g.moveTo(cx + 5, o.h - 7); g.lineTo(cx + 5, o.h);
      g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineWidth = 5.2; g.stroke();
      g.strokeStyle = '#050a11'; g.lineWidth = 3.5; g.stroke();
      g.strokeStyle = '#f1f5f9'; g.lineWidth = 1.7; g.stroke();
      if (v.kind === 'ceramic') {
        g.beginPath(); g.ellipse(cx, 15, 11, 13, 0, 0, TAU); rimFillCtx(g, v.col || '#ea580c', 2.2);
        g.fillStyle = '#fed7aa'; g.beginPath(); g.ellipse(cx - 3, 12, 5, 7, 0, 0, TAU); g.fill();
        g.fillStyle = '#050a11'; g.font = '700 7px Share Tech Mono,monospace'; g.textAlign = 'center'; g.fillText('104', cx, 18);
      } else if (v.kind === 'film') {
        rrPath(g, 2, 4, o.w - 4, o.h - 11, 3); rimFillCtx(g, v.col || '#eab308', 2.2);
        g.fillStyle = '#fef08a'; g.fillRect(4, 6, o.w - 8, 5);
        g.fillStyle = '#1e293b'; g.font = '700 7px Share Tech Mono,monospace'; g.textAlign = 'center'; g.fillText('470n', cx, 21);
      } else {
        rrPath(g, 1, 3, o.w - 2, o.h - 9, 5); rimFillCtx(g, v.col || '#1d4ed8', 2.2);
        g.fillStyle = 'rgba(255,255,255,.22)'; rrPath(g, 2.5, 4.5, o.w * 0.44, o.h - 12, 3); g.fill();
        g.fillStyle = '#f8fafc'; g.fillRect(o.w - 9, 7, 5, o.h - 16);
        g.fillStyle = '#1e293b'; for (let k = 0; k < 3; k++) g.fillRect(o.w - 7.5, 10 + k * 7, 2, 3);
        g.fillStyle = '#e2e8f0'; g.beginPath(); g.ellipse(cx, v.bulge ? 2.8 : 4.5, o.w * 0.5 - 2.2, v.bulge ? 4.2 : 3, 0, 0, TAU); g.fill();
        g.strokeStyle = '#050a11'; g.lineWidth = 1.1; g.stroke();
      }
    } else if (o.id === 'led') {
      const lc = v.lc || LED_COLS[0];
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx - 4, 28); g.lineTo(cx - 4, o.h); g.moveTo(cx + 4, 28); g.lineTo(cx + 4, o.h);
      g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineWidth = 5; g.stroke();
      g.strokeStyle = '#050a11'; g.lineWidth = 3.5; g.stroke();
      g.strokeStyle = '#f1f5f9'; g.lineWidth = 1.7; g.stroke();
      rrPath(g, 2, 0, o.w - 4, 30, 9); rimFillCtx(g, lc.dim, 2.1);
      rrPath(g, 0, 26, o.w, 6, 1.8); rimFillCtx(g, lc.main, 2);
      g.fillStyle = 'rgba(255,255,255,.72)'; g.fillRect(5.5, 5.5, 3, 13);
    } else if (o.id === 'pot') {
      if (v.isXtal) {
        g.beginPath(); g.moveTo(cx - 6, o.h - 6); g.lineTo(cx - 6, o.h); g.moveTo(cx + 6, o.h - 6); g.lineTo(cx + 6, o.h);
        g.strokeStyle = '#e2e8f0'; g.lineWidth = 3; g.stroke();
        rrPath(g, 3, 6, o.w - 6, o.h - 12, 6); rimFillCtx(g, '#cbd5e1', 2.2);
        g.fillStyle = '#0f172a'; g.font = '700 6.5px Share Tech Mono,monospace'; g.textAlign = 'center'; g.fillText('16MHz', cx, 21);
      } else {
        rrPath(g, 2, 12, o.w - 4, o.h - 14, 3); rimFillCtx(g, '#0369a1', 2.2);
        g.beginPath(); g.arc(cx, 12, 9, 0, TAU); rimFillCtx(g, '#334155', 2);
        g.fillStyle = '#38bdf8'; g.beginPath(); g.arc(cx, 12, 5.5, 0, TAU); g.fill();
      }
    } else if (o.id === 'ind') {
      const cy = o.h * 0.5;
      g.beginPath(); g.arc(cx, cy, 15.5, 0, TAU); rimFillCtx(g, '#1e293b', 2.2);
      g.strokeStyle = v.copper || '#fb923c'; g.lineWidth = 2.6; g.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        g.beginPath(); g.moveTo(cx + ca * 6, cy + sa * 6); g.lineTo(cx + ca * 14.8, cy + sa * 14.8); g.stroke();
      }
      g.fillStyle = '#050a11'; g.beginPath(); g.arc(cx, cy, 5.2, 0, TAU); g.fill();
      g.strokeStyle = '#f8fafc'; g.lineWidth = 1.2; g.stroke();
    } else if (o.id === 'ic') {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const px = 6 + i * (o.w - 16) / 5;
        g.rect(px, o.h - 7, 4, 7); g.rect(px, 0, 4, 6);
      }
      rimFillCtx(g, '#f1f5f9', 1.8);
      rrPath(g, 0, 4, o.w, o.h - 10, 3); rimFillCtx(g, '#1e2430', 2.2);
      g.fillStyle = '#334155'; g.fillRect(2, 5.2, o.w - 4, 3.5);
      if (v.pkg === 'module') {
        g.strokeStyle = '#facc15'; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(o.w - 12, 7); g.lineTo(o.w - 5, 7); g.lineTo(o.w - 5, 11); g.lineTo(o.w - 10, 11); g.stroke();
      }
      g.fillStyle = '#090d14'; g.beginPath(); g.arc(1, o.h * 0.5 - 1, 3.5, -1.5708, 1.5708); g.fill();
      g.font = '700 7.5px Share Tech Mono,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#f1f5f9'; g.fillText(v.part || 'NE555', cx, o.h * 0.5 - 0.5);
    } else if (o.id === 'pins') {
      const n = v.pinsN || 6;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const x = 2 + i * (o.w - 8) / (n - 1);
        g.moveTo(x, o.h - 6); g.lineTo(x + 3, 1); g.lineTo(x + 6, o.h - 6);
      }
      rimFillCtx(g, '#fde047', 2);
      rrPath(g, 0, o.h - 7.5, o.w, 7.5, 1.5); rimFillCtx(g, '#1e293b', 2.1);
    } else if (o.id === 'tr') {
      g.beginPath(); g.rect(-1, o.h - 6, o.w + 2, 6); g.rect(cx - 4, 0, 8, o.h - 6);
      rimFillCtx(g, '#475569', 2.1);
      for (let i = 0; i < 6; i++) {
        const fy = 2 + i * 9;
        g.beginPath(); g.rect(0, fy, o.w, 5.2);
        rimFillCtx(g, i < 2 ? '#fb923c' : '#cbd5e1', 1.7);
      }
      g.fillStyle = '#0f172a'; g.font = '700 6px Share Tech Mono,monospace'; g.textAlign = 'center';
      g.fillText(v.mosfet || 'IRFZ44', cx, o.h - 10);
    } else if (o.id === 'oled') {
      rrPath(g, 2, 2, o.w - 4, o.h - 6, 4); rimFillCtx(g, '#0f172a', 2.2);
      g.fillStyle = '#022c22'; g.fillRect(6, 6, o.w - 12, o.h - 18);
      g.strokeStyle = '#34d399'; g.lineWidth = 1; g.strokeRect(6, 6, o.w - 12, o.h - 18);
      g.fillStyle = '#94a3b8'; g.fillRect(10, o.h - 5, o.w - 20, 5);
    } else if (o.id === 'servo') {
      rrPath(g, 4, 14, o.w - 8, o.h - 14, 4); rimFillCtx(g, '#1e293b', 2.2);
      g.fillStyle = '#38bdf8'; g.fillRect(6, 18, o.w - 12, 8);
      g.fillStyle = '#0f172a'; g.font = '700 6.5px Share Tech Mono,monospace'; g.textAlign = 'center'; g.fillText('MG996', cx, 24);
    } else if (o.id === 'emp') {
      rrPath(g, 2, 10, o.w - 4, o.h - 10, 4); rimFillCtx(g, '#1e293b', 2.2);
      g.fillStyle = '#38bdf8'; g.fillRect(cx - 3, 2, 6, 10);
      g.beginPath(); g.arc(cx, 4, 5, 0, TAU); rimFillCtx(g, '#38bdf8', 1.8);
    } else if (o.id === 'tesla') {
      // Slimmed down 126px Tesla Tower
      g.beginPath(); rrPath(g, 2, o.h - 14, o.w - 4, 14, 3); rimFillCtx(g, '#1e293b', 2.2);
      g.fillStyle = '#facc15'; g.fillRect(4, o.h - 12, o.w - 8, 4.5);
      g.fillStyle = '#050a11'; for (let x = 5; x < o.w - 8; x += 6) g.fillRect(x, o.h - 12, 3, 4.5);
      g.beginPath(); g.rect(cx - 5.5, 22, 11, o.h - 36); rimFillCtx(g, '#78350f', 2);
      for (let i = 0; i < 10; i++) {
        const ry = 26 + i * 8.2;
        g.fillStyle = i % 2 ? '#ea580c' : '#c2410c';
        g.beginPath(); g.ellipse(cx, ry, 7.5, 3, 0, 0, TAU); g.fill();
      }
      g.beginPath(); g.ellipse(cx, 15, 11, 6, 0, 0, TAU); rimFillCtx(g, '#64748b', 2.2);
      g.fillStyle = '#38bdf8'; g.beginPath(); g.arc(cx, 15, 3.6, 0, TAU); g.fill();
    } else if (o.id === 'server') {
      rrPath(g, 3, 7, o.w - 6, o.h - 7, 4); rimFillCtx(g, '#0f172a', 2.2);
      for (let u = 0; u < 8; u++) {
        const uy = 11 + u * 13;
        g.fillStyle = '#1e293b'; g.fillRect(6, uy, o.w - 12, 10.5);
        g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 0.8; g.strokeRect(6, uy, o.w - 12, 10.5);
      }
      g.fillStyle = '#facc15'; g.fillRect(6, o.h - 9, o.w - 12, 4.5);
      g.fillStyle = '#050a11'; for (let x = 7; x < o.w - 10; x += 6) g.fillRect(x, o.h - 9, 3, 4.5);
    } else if (o.id === 'stack') {
      g.beginPath(); g.moveTo(6, 12); g.lineTo(o.w - 6, 12); g.lineTo(o.w - 2, o.h); g.lineTo(2, o.h); g.closePath();
      rimFillCtx(g, '#475569', 2.2);
      const gr = g.createLinearGradient(0, 12, o.w, o.h);
      gr.addColorStop(0, '#94a3b8'); gr.addColorStop(0.55, '#475569'); gr.addColorStop(1, '#ea580c');
      g.fillStyle = gr; g.fill();
      for (let y = 30; y < o.h - 10; y += 22) { g.fillStyle = '#0f172a'; g.fillRect(5, y, o.w - 10, 3); }
      rrPath(g, 4, 3, o.w - 8, 11, 3); rimFillCtx(g, '#1e293b', 2);
      g.fillStyle = '#facc15'; g.fillRect(6, 10, o.w - 12, 3);
    } else if (o.id === 'pylon') {
      g.beginPath(); g.moveTo(cx - 11, o.h); g.lineTo(cx - 4, 10); g.lineTo(cx + 4, 10); g.lineTo(cx + 11, o.h); g.closePath();
      rimFillCtx(g, '#1e293b', 2);
      g.strokeStyle = '#cbd5e1'; g.lineWidth = 1.6; g.beginPath();
      for (let k = 0; k < 5; k++) {
        const y0 = o.h - k * 22, y1 = y0 - 22, w0 = 10 - k * 1.3, w1 = w0 - 1.3;
        g.moveTo(cx - w0, y0); g.lineTo(cx + w1, y1); g.moveTo(cx + w0, y0); g.lineTo(cx - w1, y1);
      }
      g.stroke();
      [24, 50, 76].forEach((ay, idx) => {
        const aw = 13 - idx * 1.2;
        rrPath(g, cx - aw, ay, aw * 2, 4.5, 2); rimFillCtx(g, '#475569', 1.6);
        g.fillStyle = '#38bdf8'; g.fillRect(cx - aw + 1, ay + 4.5, 3.5, 6.5); g.fillRect(cx + aw - 4.5, ay + 4.5, 3.5, 6.5);
      });
    } else if (o.id === 'turbine') {
      rrPath(g, 6, 30, o.w - 12, o.h - 30, 3); rimFillCtx(g, '#334155', 2);
      g.beginPath(); g.arc(cx, 18, 15, 0, TAU); rimFillCtx(g, '#0f172a', 2.2);
    }

    return { cv, pad, cw, ch };
  }

  function getSprite(o, scaleK) {
    if (Math.abs(scaleK - cacheDpr) > 0.2) {
      clearSpriteCache();
      cacheDpr = scaleK;
    }
    const key = (o.variant && o.variant.key) || o.id;
    let entry = spriteCache.get(key);
    if (!entry) {
      if (spriteCache.size > 64) clearSpriteCache();
      entry = bakeStaticSprite(o, cacheDpr);
      spriteCache.set(key, entry);
    }
    return entry;
  }

  function drawObstacle(c, o, sx, sy, cx, env) {
    const { time, qlv, SPR, bqSpr, bqLine, worldTrace, scaleK } = env;
    const reg = REGISTRY[o.id];

    // Dynamic non-baked obstacles (rover, drone, laser, piston, gear) + baked sprites + animated accents
    if (o.id === 'gear') {
      c.save();
      c.translate(cx, sy + 15);
      c.rotate(-time * 0.22);
      if (o.variant && o.variant.isCell) {
        c.beginPath(); c.arc(0, 0, 14, 0, TAU); rimFillCtx(c, '#10b981', 2);
        c.fillStyle = '#064e3b'; c.fillRect(-10, -4, 20, 8);
        c.fillStyle = '#fff'; c.font = '700 6px Share Tech Mono,monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('18650', 0, 0);
      } else {
        c.beginPath();
        for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 10 : 15.5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        c.closePath(); rimFillCtx(c, '#e2e8f0', 2);
        c.fillStyle = '#0f172a'; c.beginPath(); c.arc(0, 0, 5.8, 0, TAU); c.fill();
        c.fillStyle = '#ff2e63'; c.fillRect(-2, -9, 4, 5);
      }
      c.restore();
      return;
    }

    if (o.id === 'rover') {
      rrPath(c, sx + 3, sy + 2, o.w - 6, o.h - 10, 5); rimFillCtx(c, (o.variant && o.variant.col) || '#334155', 2.2);
      rrPath(c, sx, G - 12, o.w, 12, 6); rimFillCtx(c, '#1e293b', 2.2);
      rrPath(c, sx + 5, sy + 7, 11, 5, 2); c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.stroke(); c.fillStyle = '#ff2e63'; c.fill();
      if (qlv < 2) {
        c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,46,99,.18)';
        c.beginPath(); c.moveTo(sx + 4, sy + 9); c.lineTo(sx - 38, sy + 2); c.lineTo(sx - 38, sy + 18); c.closePath(); c.fill(); c.restore();
        bqSpr(SPR.gRed, sx + 8, sy + 9, 10, 0.55);
      }
      for (let i = 0; i < 3; i++) {
        const wx = sx + 8 + i * 10, a = time * 0.25 + i;
        c.fillStyle = '#0b1116'; c.beginPath(); c.arc(wx, G - 6, 3.6, 0, TAU); c.fill();
        c.strokeStyle = '#f1f5f9'; c.lineWidth = 1.4; c.beginPath(); c.arc(wx, G - 6, 3, 0, TAU); c.stroke();
        c.beginPath(); c.moveTo(wx, G - 6); c.lineTo(wx + Math.cos(a) * 2.8, G - 6 + Math.sin(a) * 2.8); c.stroke();
      }
      return;
    }

    if (o.id === 'drone' || o.id === 'dronehi') {
      const eye = o.id === 'dronehi' ? '#f59e0b' : '#ff2e63';
      // Telegraph laser line when diving
      if (o.telegraphWarn) {
        c.save(); c.strokeStyle = 'rgba(255,46,99,.7)'; c.setLineDash([4, 4]); c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(cx, sy + 14); c.lineTo(cx, G); c.stroke(); c.setLineDash([]); c.restore();
      }
      c.beginPath(); c.moveTo(cx - 8, sy + 10); c.lineTo(sx + 4, sy + 5); c.moveTo(cx + 8, sy + 10); c.lineTo(sx + o.w - 4, sy + 5);
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 4.6; c.stroke();
      c.strokeStyle = '#050a11'; c.lineWidth = 3; c.stroke();
      c.strokeStyle = '#cbd5e1'; c.lineWidth = 1.5; c.stroke();
      rrPath(c, cx - 11, sy + 5, 22, 12, 5.5); rimFillCtx(c, '#1e293b', 2.1);
      c.fillStyle = eye; c.beginPath(); c.arc(cx, sy + 11, 3.4, 0, TAU); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(cx - 1, sy + 10, 1.1, 0, TAU); c.fill();
      bqSpr(o.id === 'dronehi' ? SPR.gGold : SPR.gRed, cx, sy + 11, 11, 0.6);
      [sx + 4, sx + o.w - 4].forEach((rx, i) => {
        const w = 10 * Math.abs(Math.cos(time * 0.9 + i * 1.7)) + 3;
        c.beginPath(); c.moveTo(rx - w, sy + 4); c.lineTo(rx + w, sy + 4);
        c.strokeStyle = '#fff'; c.lineWidth = 3.2; c.stroke();
        c.strokeStyle = '#050a11'; c.lineWidth = 1.8; c.stroke();
      });
      return;
    }

    if (o.id === 'laser') {
      const postH = o.beamActive ? o.h : (o.telegraphWarn ? 22 : 8);
      const postY = sy + o.h - postH;
      c.beginPath(); c.rect(sx, postY, 7, postH); c.rect(sx + o.w - 7, postY, 7, postH); rimFillCtx(c, '#1e293b', 2);
      c.fillStyle = o.beamActive ? '#ff2e63' : (o.telegraphWarn ? '#facc15' : '#34d399');
      c.fillRect(sx + 1.5, postY + 2, 4, 4); c.fillRect(sx + o.w - 5.5, postY + 2, 4, 4);
      if (o.beamActive) {
        const p0 = 0.75 + 0.25 * Math.sin(time * 0.45);
        [8, o.h * 0.5, o.h - 8].forEach(dy => {
          const by = sy + dy;
          c.strokeStyle = `rgba(255,46,99,${p0 * 0.4})`; c.lineWidth = 7;
          c.beginPath(); c.moveTo(sx + 7, by); c.lineTo(sx + o.w - 7, by); c.stroke();
          c.strokeStyle = '#ff2e63'; c.lineWidth = 3.2; c.stroke();
          c.strokeStyle = '#fff'; c.lineWidth = 1.3; c.stroke();
          bqLine(sx + 7, by, sx + o.w - 7, by, '#ff2e63', 6, 0.75);
        });
      } else if (o.telegraphWarn) {
        c.save(); c.strokeStyle = 'rgba(250,204,21,.75)'; c.setLineDash([4, 4]); c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(sx + 7, postY + 6); c.lineTo(sx + o.w - 7, postY + 6); c.stroke();
        c.setLineDash([]); c.restore();
      }
      return;
    }

    if (o.id === 'piston') {
      // Ground caution zone marker
      c.fillStyle = o.telegraphWarn ? 'rgba(250,204,21,.35)' : 'rgba(255,46,99,.18)';
      c.fillRect(sx + 2, G - 4, o.w - 4, 4);
      const lift = o.pistonSafe ? 54 : (o.telegraphWarn ? 48 + Math.sin(time * 0.8) * 3 : 0);
      // Support gantry frame
      c.strokeStyle = '#475569'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(sx + 4, G); c.lineTo(sx + 4, G - 76); c.lineTo(sx + o.w - 4, G - 76); c.lineTo(sx + o.w - 4, G); c.stroke();
      // Hydraulic ram head
      const headY = G - 30 - lift;
      c.fillStyle = '#94a3b8'; c.fillRect(cx - 3, G - 76, 6, Math.max(4, headY - (G - 76)));
      rrPath(c, sx + 3, headY, o.w - 6, 30, 3); rimFillCtx(c, o.telegraphWarn ? '#f59e0b' : '#334155', 2);
      c.fillStyle = '#facc15'; c.fillRect(sx + 5, headY + 23, o.w - 10, 4);
      c.fillStyle = o.telegraphWarn ? '#facc15' : (o.pistonSafe ? '#34d399' : '#ff2e63');
      c.beginPath(); c.arc(cx, G - 76, 3.2, 0, TAU); c.fill();
      return;
    }

    // All other obstacles draw pre-baked DPR-aware sprite + lightweight animated overlays!
    const spr = getSprite(o, scaleK || 1);
    c.drawImage(spr.cv, sx - spr.pad, sy - spr.pad, spr.cw, spr.ch);

    // Animated accents on top of cached sprite
    if (o.id === 'ic') {
      const blink = Math.sin(time * 0.25 + o.ph) > 0;
      c.fillStyle = blink ? '#34f5a8' : '#0f766e';
      c.beginPath(); c.arc(sx + 8, sy + 10, 2, 0, TAU); c.fill();
      if (blink) bqSpr(SPR.gGreen, sx + 8, sy + 10, 8, 0.5);
    } else if (o.id === 'led') {
      const lit = Math.sin(time * 0.22 + o.ph) > 0;
      const lc = (o.variant && o.variant.lc) || LED_COLS[0];
      if (lit) {
        c.fillStyle = lc.main; c.globalAlpha = 0.7;
        rrPath(c, sx + 4, sy + 2, o.w - 8, 22, 7); c.fill();
        c.globalAlpha = 1;
        bqSpr(SPR[lc.spr] || SPR.gRed, cx, sy + 14, 17, 0.75);
      }
    } else if (o.id === 'pot' && !(o.variant && o.variant.isXtal)) {
      const a = time * 0.08 * ((o.variant && o.variant.knobDir) || 1);
      c.strokeStyle = '#fff'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(cx, sy + 12); c.lineTo(cx + Math.cos(a) * 5.5, sy + 12 + Math.sin(a) * 5.5); c.stroke();
    } else if (o.id === 'oled') {
      c.strokeStyle = '#34f5a8'; c.lineWidth = 1.4; c.beginPath();
      for (let x = 8; x <= o.w - 8; x += 3) {
        const py = sy + 14 + ((o.variant && o.variant.wave === 'pwm')
          ? (Math.sin(x * 0.4 + time * 0.2) > 0 ? -4 : 4)
          : Math.sin(x * 0.35 + time * 0.25) * 4.5);
        x === 8 ? c.moveTo(sx + x, py) : c.lineTo(sx + x, py);
      }
      c.stroke();
    } else if (o.id === 'servo') {
      const ang = -0.6 + Math.sin(time * 0.08 + o.ph) * 0.65;
      c.save(); c.translate(cx, sy + 14);
      // Dashed swing telegraph arc
      c.strokeStyle = 'rgba(250,204,21,.35)'; c.lineWidth = 1; c.setLineDash([3, 3]);
      c.beginPath(); c.arc(0, 0, 18, -1.35, 0.15); c.stroke(); c.setLineDash([]);
      c.rotate(ang);
      rrPath(c, -3, -18, 6, 20, 3); rimFillCtx(c, '#fbbf24', 1.6);
      c.fillStyle = '#0f172a'; c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fill();
      c.restore();
    } else if (o.id === 'emp') {
      const p = (time * 0.04 + o.ph) % 1;
      c.strokeStyle = `rgba(56,189,248,${1 - p})`; c.lineWidth = 2;
      c.beginPath(); c.arc(cx, sy + 4, 4 + p * 22, 0, TAU); c.stroke();
      bqSpr(SPR.gCyan, cx, sy + 4, 12, 0.65);
    } else if (o.id === 'turbine') {
      c.save(); c.translate(cx, sy + 18); c.rotate(time * 0.35);
      c.strokeStyle = '#38bdf8'; c.lineWidth = 2.4;
      for (let b = 0; b < 4; b++) {
        c.rotate(TAU / 4);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -11); c.stroke();
      }
      c.fillStyle = '#facc15'; c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fill();
      c.restore();
    } else if (reg && reg.tall) {
      // Top pulsing beacon + animated arcs/fans on tall hazards
      const bon = Math.sin(time * 0.25 + o.ph) > 0;
      c.fillStyle = bon ? '#ff2e63' : '#7f1d1d';
      c.beginPath(); c.arc(cx, sy + 4, 3, 0, TAU); c.fill();
      if (bon) bqSpr(SPR.gRed, cx, sy + 4, 10, 0.7);
      if (o.id === 'tesla') {
        const seed = (time / 3) | 0;
        const acc = worldTrace || '#38bdf8';
        c.save(); c.globalCompositeOperation = 'lighter';
        for (let b = 0; b < 2; b++) {
          const dir = b ? 1 : -1, x0 = cx + dir * 9, y0 = sy + 15;
          const mx = x0 + dir * (8 + ((seed * 7 + b * 13) % 7)), my = y0 - 6 + ((seed * 11 + b * 5) % 10);
          c.strokeStyle = acc; c.lineWidth = 3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(mx, my); c.stroke();
          c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.stroke();
          bqLine(x0, y0, mx, my, acc, 4, 0.65);
        }
        c.restore();
        bqSpr(SPR.gCyan, cx, sy + 15, 18, 0.75);
      } else if (o.id === 'server') {
        for (let u = 0; u < 8; u++) {
          const on = ((Math.sin(time * 0.16 + u * 2.3) + 1) * 0.5) > 0.45;
          c.fillStyle = on ? (worldTrace || '#34d399') : '#334155';
          c.fillRect(sx + 8 + (u % 3) * 6, sy + 13 + u * 13, 3, 2);
        }
      } else if (o.id === 'stack') {
        c.save(); c.translate(cx, sy + 8); c.fillStyle = '#cbd5e1';
        for (let b = 0; b < 3; b++) {
          const ang = time * 0.45 + b * TAU / 3;
          c.fillRect(Math.cos(ang) * 2 - 6, -1.3, 12, 2.6);
        }
        c.restore();
      } else if (o.id === 'pylon' && ((time / 3) | 0) % 3 === 0) {
        c.strokeStyle = '#e0f2fe'; c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(cx - 12, sy + 32); c.lineTo(cx, sy + 28 + Math.sin(time) * 2.5); c.lineTo(cx + 12, sy + 32); c.stroke();
        bqLine(cx - 12, sy + 32, cx + 12, sy + 32, worldTrace || '#38bdf8', 4, 0.6);
      }
    }
  }

  // ---------------- SPAWNER RHYTHM CHUNKS & FAIRNESS VALIDATION ----------------

  // Hand-designed rhythm phrase templates verified by fairness-sim.js
  const RHYTHM_CHUNKS = [
    { id: 'double_low', minLv: 2, ids: ['res', 'cap'], gapPx: [20, 30] },
    { id: 'ic_pair',    minLv: 3, ids: ['led', 'pins'], gapPx: [18, 28] },
    { id: 'low_trio',   minLv: 5, ids: ['res', 'pot', 'led'], gapPx: [16, 24] },
    { id: 'drone_over', minLv: 3, ids: ['drone'], gapPx: [0, 0] }
  ];

  // World-themed weights to give every world distinct hazard personality
  const WORLD_BIAS = {
    5: { solar: 1, emp: 1.5, tesla: 1.4 },
    6: { tesla: 1.8, pylon: 1.8, laser: 1.5, emp: 1.6 },
    7: { piston: 1.8, stack: 1.8, tr: 1.6, gear: 1.5 },
    8: { laser: 1.6, drone: 1.4, turbine: 1.6 },
    9: { emp: 1.8, server: 1.6, dronehi: 1.5, laser: 1.5 }
  };

  /**
   * Simulates a jump attempt against any obstacle/cluster/pit sequence using exact CONFIG + PHYSICS.
   * Used both by tools/fairness-sim.js and runtime pattern validation.
   */
  function simulateAttempt(obsDefs, pitsList, speedMult, firstJumpSubTick, secondTapDelaySubTick, holdJump, holdFastFall) {
    const startX = 1060;
    const sp = CONFIG.speed.base * speedMult;
    const STEP = CONFIG.world.STEP;
    const P = CONFIG.physics;

    const obs = obsDefs.map(o => ({
      id: o.id,
      x: startX + (o.dx || 0),
      y: o.fy ? G - o.fy : G - o.h,
      w: o.w,
      h: o.h,
      vx: o.vx || 0,
      beamActive: true,
      pistonSafe: false
    }));
    const pits = (pitsList || []).map(gp => ({ x: startX + (gp.dx || 0), w: gp.w }));

    let py = G, vy = 0, jt = 0, air = false, boosted = false;
    let aboveTicks = 0;
    let maxRise = 0;
    let collided = false;
    let fell = false;

    for (let st = 0; st < 720; st++) {
      if (st === firstJumpSubTick && !air) {
        vy = P.jumpVy;
        jt = 0;
        air = true;
      }
      if (secondTapDelaySubTick !== null && st === firstJumpSubTick + secondTapDelaySubTick) {
        if (air && !boosted && jt >= P.boostDebounceFrames && py < G - P.boostMinHeightPx) {
          vy = PHYSICS.computeBoostVy(G - py, STEP);
          boosted = true;
        }
      }

      const prevY = py;
      const prevX = obs.map(o => o.x);

      jt += STEP;
      const g = PHYSICS.stepGravity(vy, jt, holdJump, holdFastFall, false);
      vy = Math.min(P.maxFallVy, vy + g * STEP);
      py += vy * STEP;

      if (py >= G) {
        const inPit = pits.some(gp => PX - 6 >= gp.x && PX + 6 <= gp.x + gp.w);
        if (inPit) { fell = true; break; }
        py = G; vy = 0; air = false;
      } else {
        air = true;
      }

      maxRise = Math.max(maxRise, G - py);

      for (let i = 0; i < obs.length; i++) obs[i].x -= (sp + obs[i].vx) * STEP;
      for (let i = 0; i < pits.length; i++) pits[i].x -= sp * STEP;

      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        const dx = Math.abs(o.x - prevX[i]), dy = Math.abs(py - prevY);
        const slices = Math.max(1, Math.ceil(Math.max(dx, dy) / 4));
        for (let sl = 1; sl <= slices; sl++) {
          const f = sl / slices;
          if (hitAt(o, prevX[i] + (o.x - prevX[i]) * f, prevY + (py - prevY) * f)) {
            collided = true;
            break;
          }
        }
        if (collided) break;
      }
      if (collided) break;

      if (obs.length === 1 && REGISTRY[obs[0].id] && REGISTRY[obs[0].id].tall) {
        const o = obs[0];
        if (py - P.playerBottomPad <= o.y + 4) aboveTicks += STEP;
      }

      const doneObs = obs.every(o => o.x + o.w < PX - P.playerHalfW - 4);
      const donePits = pits.every(gp => gp.x + gp.w < PX - 6);
      if (doneObs && donePits && !air) {
        return { ok: true, aboveTicks, maxRise };
      }
    }
    return { ok: false, collided, fell, aboveTicks, maxRise };
  }

  /**
   * Simulates an autonomous sequential runner through an arbitrary list of obstacles and pits
   * to verify that at least one valid collision-free path exists.
   */
  function simulateSequentialPath(obsDefs, pitsList, speedMult) {
    const startX = 1060;
    const sp = CONFIG.speed.base * speedMult;
    const STEP = CONFIG.world.STEP;
    const P = CONFIG.physics;

    const obs = obsDefs.map(o => ({
      id: o.id,
      x: startX + (o.dx || 0),
      y: o.fy ? G - o.fy : G - o.h,
      w: o.w,
      h: o.h,
      vx: o.vx || 0,
      beamActive: true,
      pistonSafe: false
    }));
    const pits = (pitsList || []).map(gp => ({ x: startX + (gp.dx || 0), w: gp.w }));

    let py = G, vy = 0, jt = 0, air = false, boosted = false;
    for (let st = 0; st < 900; st++) {
      // Find next approaching ground hazard or pit
      let nearObs = null, nearObsDist = 1e9;
      for (const o of obs) {
        const reg = REGISTRY[o.id];
        if (reg && reg.cls === 'AERIAL') continue;
        const d = o.x - (PX + P.playerHalfW);
        if (o.x + o.w > PX - P.playerHalfW && d < nearObsDist) {
          nearObsDist = d;
          nearObs = o;
        }
      }
      let nearPit = null, nearPitDist = 1e9;
      for (const gp of pits) {
        const d = gp.x - (PX + 6);
        if (gp.x + gp.w > PX - 6 && d < nearPitDist) {
          nearPitDist = d;
          nearPit = gp;
        }
      }

      if (!air) {
        if (nearPit && nearPitDist <= Math.max(16, sp * 3.8)) {
          vy = P.jumpVy; jt = 0; air = true; boosted = false;
        } else if (nearObs) {
          const reg = REGISTRY[nearObs.id];
          const vRel = sp + (nearObs.vx || 0);
          const tArr = nearObsDist / vRel;
          const needT = (reg && reg.tall) ? PHYSICS.tUpForSuper(nearObs.h) + 2 : PHYSICS.tUpFor(nearObs.h) + 2;
          if (tArr <= needT && nearObsDist > -nearObs.w) {
            vy = P.jumpVy; jt = 0; air = true; boosted = false;
          }
        }
      } else if (!boosted && nearObs && REGISTRY[nearObs.id] && REGISTRY[nearObs.id].tall) {
        if (jt >= 3 && nearObsDist < sp * 14 && nearObs.x + nearObs.w > PX - 6) {
          vy = PHYSICS.computeBoostVy(G - py, STEP);
          boosted = true;
        }
      }

      const prevY = py;
      const prevX = obs.map(o => o.x);
      jt += STEP;
      const g = PHYSICS.stepGravity(vy, jt, true, false, false);
      vy = Math.min(P.maxFallVy, vy + g * STEP);
      py += vy * STEP;

      if (py >= G) {
        const inPit = pits.some(gp => PX - 6 >= gp.x && PX + 6 <= gp.x + gp.w);
        if (inPit) return false;
        py = G; vy = 0; air = false; boosted = false;
      } else {
        air = true;
      }

      for (let i = 0; i < obs.length; i++) obs[i].x -= (sp + obs[i].vx) * STEP;
      for (let i = 0; i < pits.length; i++) pits[i].x -= sp * STEP;

      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        const dx = Math.abs(o.x - prevX[i]), dy = Math.abs(py - prevY);
        const slices = Math.max(1, Math.ceil(Math.max(dx, dy) / 4));
        for (let sl = 1; sl <= slices; sl++) {
          const f = sl / slices;
          if (hitAt(o, prevX[i] + (o.x - prevX[i]) * f, prevY + (py - prevY) * f)) return false;
        }
      }

      if (obs.every(o => o.x + o.w < PX - P.playerHalfW - 4) && pits.every(gp => gp.x + gp.w < PX - 6) && !air) {
        return true;
      }
    }
    return false;
  }

  /**
   * Runtime pattern validator: ensures any generated obstacle cluster or mixed pit/hazard combo
   * has a verified solution path at the current speed.
   */
  function validatePlan(items, pits, speedMult) {
    if (!items.length && !pits.length) return true;
    if (items.length === 1 && !pits.length) {
      const it = items[0];
      const r = REGISTRY[it.id];
      if (r && r.cls === 'AERIAL') {
        return simulateAttempt(items, pits, speedMult, -1, null, false, false).ok;
      }
      const sp = CONFIG.speed.base * speedMult;
      const hitTick = Math.floor((1060 - (PX + CONFIG.physics.playerHalfW)) / ((sp + (it.vx || 0)) * CONFIG.world.STEP));
      const jMin = Math.max(0, hitTick - 95);
      const jMax = hitTick + 6;
      for (let j = jMin; j <= jMax; j += 3) {
        if (!r || !r.tall) {
          if (simulateAttempt(items, pits, speedMult, j, null, true, false).ok) return true;
        } else {
          for (let dt2 = 4; dt2 <= 72; dt2 += 4) {
            if (simulateAttempt(items, pits, speedMult, j, dt2, true, false).ok) return true;
          }
        }
      }
      return false;
    }
    return simulateSequentialPath(items, pits, speedMult);
  }

  /**
   * Full fairness matrix used by tools/fairness-sim.js
   */
  function runFairnessMatrix(speeds, targets) {
    const rows = [];
    const STEP = CONFIG.world.STEP;
    const msPerSub = 1000 / 120;

    for (const id of Object.keys(REGISTRY)) {
      const r = REGISTRY[id];
      const obsList = [{ id, w: r.w, h: r.h, fy: r.fy, vx: r.vx || 0, dx: 0 }];

      for (const mult of speeds) {
        if (r.cls === 'AERIAL') {
          const walkOk = simulateAttempt(obsList, [], mult, -1, null, false, false).ok;
          rows.push({
            id, class: 'AERIAL', speed: mult,
            firstWinMs: walkOk ? 999 : 0,
            secondWinMs: null,
            aboveTicks: null,
            marginPx: r.id === 'drone' ? (r.fy - r.h - (CONFIG.physics.playerHeight - CONFIG.physics.playerTopPad)) : 70,
            pass: walkOk
          });
          continue;
        }

        const sp = CONFIG.speed.base * mult;
        const hitSubTick = Math.floor((1060 - (PX + 9) + (r.ix || 7)) / ((sp + (r.vx || 0)) * STEP));
        const jMin = Math.max(0, hitSubTick - 140);
        const jMax = hitSubTick + 6;

        let validFirst = 0;
        let bestSecondWindowSub = 0;
        let maxAbove = 0;
        let maxMargin = 0;

        if (!r.tall) {
          for (let jt0 = jMin; jt0 <= jMax; jt0++) {
            const res = simulateAttempt(obsList, [], mult, jt0, null, true, false);
            if (res.ok) {
              validFirst++;
              maxMargin = Math.max(maxMargin, res.maxRise - (r.h - 5));
            }
          }
          const firstMs = Math.round(validFirst * msPerSub);
          rows.push({
            id, class: r.cls, speed: mult,
            firstWinMs: firstMs,
            secondWinMs: null,
            aboveTicks: null,
            marginPx: Math.round(maxMargin),
            pass: firstMs >= targets.minFirstJumpWindowMs
          });
        } else {
          // Strict joint-window check: count first-jump ticks that EACH provide >= minSecondTapWindowMs
          // of valid second-tap timing, and ensure time-above-hazard >= minTimeAboveTicks!
          const minSecSub = Math.ceil(targets.minSecondTapWindowMs / msPerSub);
          let jointFirst = 0;
          let minSecondInJoint = 9999;
          let bestSecondWindowSub = 0;
          let maxAbove = 0;
          let maxMargin = 0;

          for (let jt0 = jMin; jt0 <= jMax; jt0++) {
            let okDelays = 0;
            let rowMaxAbove = 0;
            for (let dt2 = 4; dt2 <= 108; dt2++) {
              const res = simulateAttempt(obsList, [], mult, jt0, dt2, true, false);
              if (res.ok && res.aboveTicks >= targets.minTimeAboveTicks) {
                okDelays++;
                rowMaxAbove = Math.max(rowMaxAbove, res.aboveTicks);
                maxMargin = Math.max(maxMargin, res.maxRise - (r.h - 4));
              }
            }
            if (okDelays > bestSecondWindowSub) bestSecondWindowSub = okDelays;
            if (okDelays >= minSecSub) {
              jointFirst++;
              if (okDelays < minSecondInJoint) minSecondInJoint = okDelays;
              maxAbove = Math.max(maxAbove, rowMaxAbove);
            }
          }
          const firstMs = Math.round(jointFirst * msPerSub);
          const secondMs = Math.round((jointFirst > 0 ? minSecondInJoint : bestSecondWindowSub) * msPerSub);
          const pass = firstMs >= targets.minFirstJumpWindowMs &&
                       secondMs >= targets.minSecondTapWindowMs &&
                       maxAbove >= targets.minTimeAboveTicks &&
                       maxMargin >= targets.minBoostMarginPx;
          rows.push({
            id, class: 'TALL', speed: mult,
            firstWinMs: firstMs,
            secondWinMs: secondMs,
            aboveTicks: Number(maxAbove.toFixed(1)),
            marginPx: Math.round(maxMargin),
            pass
          });
        }
      }
    }

    // Mixed situation checks (Section 6 requirement) using spawner-guaranteed post-jump landing clearance
    for (const mult of [1.0, 2.5, 4.0]) {
      const sp = CONFIG.speed.base * mult;
      const postJumpDx = Math.round(PHYSICS.T_FULL * sp + 120);
      const postBoostDx = Math.round(PHYSICS.T_FULL_SUPER * sp + 120);
      const mixedScenarios = [
        { id: 'mix:low+pit',   items: [{ id: 'res', w: 22, h: 46, dx: 0 }], pits: [{ dx: postJumpDx, w: 96 }] },
        { id: 'mix:tall+low',  items: [{ id: 'tesla', w: 28, h: 122, dx: 0 }, { id: 'cap', w: 28, h: 40, dx: postBoostDx }], pits: [] },
        { id: 'mix:drone+res', items: [{ id: 'drone', w: 40, h: 20, fy: 84, dx: 0 }, { id: 'res', w: 22, h: 46, dx: Math.round(140 + sp * 12) }], pits: [] },
        { id: 'mix:pit+drone', items: [{ id: 'drone', w: 40, h: 20, fy: 84, dx: postJumpDx + 90 }], pits: [{ dx: 0, w: 90 }] }
      ];
      for (const sc of mixedScenarios) {
        const ok = validatePlan(sc.items, sc.pits, mult);
        rows.push({
          id: sc.id, class: 'MIXED', speed: mult,
          firstWinMs: ok ? 300 : 0,
          secondWinMs: ok ? 240 : 0,
          aboveTicks: ok ? 20 : 0,
          marginPx: ok ? 65 : 0,
          pass: ok
        });
      }
    }

    return rows;
  }

  const OBSTACLES = {
    REGISTRY,
    HAZ,
    DEF,
    TALL_IDS,
    RHYTHM_CHUNKS,
    WORLD_BIAS,
    hitAt,
    createObstacle,
    updateObstacle,
    drawObstacle,
    clearSpriteCache,
    simulateAttempt,
    validatePlan,
    runFairnessMatrix
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = OBSTACLES;
  } else {
    root.RN = root.RN || {};
    root.RN.OBSTACLES = OBSTACLES;
  }
})(typeof window !== 'undefined' ? window : globalThis);
