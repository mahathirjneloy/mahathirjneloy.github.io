/**
 * js/physics.js
 * Deterministic custom kinematic player controller, spring suspension, slope momentum,
 * Verlet cable solver, and Matter.js secondary rigid-body physics (ragdoll & debris).
 */
(function (root) {
  'use strict';

  const CONFIG = (typeof module !== 'undefined' && module.exports)
    ? require('./config.js')
    : root.RN.CONFIG;

  const MatterLib = (typeof window !== 'undefined' && window.Matter) ? window.Matter : null;

  // ---------------- PURE KINEMATIC JUMP & ARC HELPERS (shared with fairness-sim.js) ----------------

  function stepGravity(vy, jt, heldJump, fastFall, isPitFall) {
    const P = CONFIG.physics;
    if (isPitFall) return P.baseGravity * 1.15;
    if (Math.abs(vy) <= P.apexThresholdVy && !fastFall) {
      return P.baseGravity * P.apexGravMul;
    }
    if (vy < 0) {
      const cutActive = !heldJump && jt >= P.releaseCutMinJt && vy < P.releaseCutMinVy;
      return P.baseGravity * (cutActive ? P.releaseGravMul : P.riseGravMul);
    }
    return P.baseGravity * (fastFall ? P.fastFallGravMul : P.fallGravMul);
  }

  function simulateRiseFrom(vy0, dtStep) {
    const P = CONFIG.physics;
    let y = 0;
    let v = vy0;
    let jt = 0;
    for (let i = 0; i < 180; i++) {
      const g = stepGravity(v, jt, true, false, false);
      v += g * dtStep;
      if (v >= 0) break;
      y -= v * dtStep;
      jt += dtStep;
    }
    return y;
  }

  /**
   * Hybrid air-boost velocity solver:
   * - Uses boostFixedVy (-11.6) as baseline feel.
   * - Guarantees >= boostTargetApexPx (198px) when triggered above boostLowCutoffPx (24px),
   *   clamped to boostMaxApexPx (214px) and capped by boostMaxVy (-14.6).
   * - Below boostLowCutoffPx (late descent panic tap), applies strong fixed boostMaxVy.
   */
  function computeBoostVy(riseNow, dtStep) {
    const P = CONFIG.physics;
    const step = dtStep || CONFIG.world.STEP;
    if (riseNow < P.boostLowCutoffPx) {
      return P.boostMaxVy;
    }
    const fixedGain = simulateRiseFrom(P.boostFixedVy, step);
    const rawPeak = riseNow + fixedGain;
    const targetPeak = Math.max(P.boostTargetApexPx, Math.min(P.boostMaxApexPx, rawPeak));
    const neededGain = Math.max(18, targetPeak - riseNow);

    let lo = P.boostMaxVy;
    let hi = -4.0;
    for (let k = 0; k < 16; k++) {
      const mid = (lo + hi) * 0.5;
      const gain = simulateRiseFrom(mid, step);
      if (gain < neededGain) hi = mid;
      else lo = mid;
    }
    return Math.max(P.boostMaxVy, (lo + hi) * 0.5);
  }

  function buildSingleJumpLUT() {
    const G = CONFIG.world.G;
    const STEP = CONFIG.world.STEP;
    const P = CONFIG.physics;
    let y = G;
    let vy = P.jumpVy;
    let jt = 0;
    const out = [];
    for (let t = 0; t < 160; t += STEP) {
      const g = stepGravity(vy, jt, true, false, false);
      vy = Math.min(P.maxFallVy, vy + g * STEP);
      y += vy * STEP;
      jt += STEP;
      if (y >= G) {
        out.push({ t: t + STEP, y: G });
        break;
      }
      out.push({ t: t + STEP, y });
    }
    return out;
  }

  function buildBoostLUT(triggerAtTime) {
    const G = CONFIG.world.G;
    const STEP = CONFIG.world.STEP;
    const P = CONFIG.physics;
    let y = G;
    let vy = P.jumpVy;
    let jt = 0;
    let boosted = false;
    const out = [];
    const trig = triggerAtTime === undefined ? 10 : triggerAtTime;
    for (let t = 0; t < 240; t += STEP) {
      if (!boosted && t >= trig) {
        vy = computeBoostVy(G - y, STEP);
        boosted = true;
      }
      const g = stepGravity(vy, jt, true, false, false);
      vy = Math.min(P.maxFallVy, vy + g * STEP);
      y += vy * STEP;
      jt += STEP;
      if (y >= G) {
        out.push({ t: t + STEP, y: G });
        break;
      }
      out.push({ t: t + STEP, y });
    }
    return out;
  }

  const JUMP_LUT = buildSingleJumpLUT();
  const T_FULL = JUMP_LUT[JUMP_LUT.length - 1].t;
  const JUMP_PEAK = CONFIG.world.G - JUMP_LUT.reduce((m, q) => Math.min(m, q.y), CONFIG.world.G);

  const BOOST_LUT = buildBoostLUT(10);
  const T_FULL_SUPER = BOOST_LUT[BOOST_LUT.length - 1].t;
  const BOOST_PEAK = CONFIG.world.G - BOOST_LUT.reduce((m, q) => Math.min(m, q.y), CONFIG.world.G);

  function tUpFor(h) {
    const req = CONFIG.world.G - h + 6;
    for (let i = 0; i < JUMP_LUT.length; i++) if (JUMP_LUT[i].y <= req) return JUMP_LUT[i].t;
    return 7;
  }
  function tClearFor(h) {
    const req = CONFIG.world.G - h + 6;
    let a = -1, b = -1;
    for (let i = 0; i < JUMP_LUT.length; i++) {
      if (JUMP_LUT[i].y <= req) {
        if (a < 0) a = JUMP_LUT[i].t;
        b = JUMP_LUT[i].t;
      }
    }
    return a < 0 ? 26 : b - a;
  }
  function tUpForSuper(h) {
    const req = CONFIG.world.G - h + 6;
    for (let i = 0; i < BOOST_LUT.length; i++) if (BOOST_LUT[i].y <= req) return BOOST_LUT[i].t;
    return 14;
  }

  // ---------------- VERLET CABLE / ANTENNA SOLVER (~55 lines) ----------------

  function createVerletChain(n, segLen, x0, y0) {
    const nodes = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ x: x0 - i * segLen * 0.25, y: y0 - i * segLen, ox: x0 - i * segLen * 0.25, oy: y0 - i * segLen });
    }
    return { nodes, segLen };
  }

  function stepVerletChain(chain, anchorX, anchorY, windX, gravityY, dt) {
    const nodes = chain.nodes;
    const n = nodes.length;
    if (!n) return;
    const damp = Math.pow(0.86, dt);
    nodes[0].x = nodes[0].ox = anchorX;
    nodes[0].y = nodes[0].oy = anchorY;
    for (let i = 1; i < n; i++) {
      const p = nodes[i];
      const vx = (p.x - p.ox) * damp;
      const vy = (p.y - p.oy) * damp;
      p.ox = p.x;
      p.oy = p.y;
      p.x += vx + windX * dt;
      p.y += vy + gravityY * dt;
    }
    const seg = chain.segLen;
    for (let iter = 0; iter < 4; iter++) {
      nodes[0].x = anchorX;
      nodes[0].y = anchorY;
      for (let i = 0; i < n - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const diff = (dist - seg) / dist;
        if (i === 0) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.5;
          a.y += dy * diff * 0.5;
          b.x -= dx * diff * 0.5;
          b.y -= dy * diff * 0.5;
        }
      }
    }
  }

  // ---------------- MATTER.JS SECONDARY RIGID-BODY SANDBOX ----------------

  function createSecondaryPhysics(hyFn) {
    const enabled = !!MatterLib;
    let engine = null;
    let floorSegments = [];
    let ragdoll = null; // { bodies: [...], constraints: [...], ttl: number }
    const debris = [];  // { body, w, h, col, rim, ttl, shape }

    function init() {
      if (!enabled) return;
      engine = MatterLib.Engine.create({ gravity: { x: 0, y: 1.05 } });
      // Build 5 overlapping static ground slabs across play area updated to hy()
      floorSegments = [];
      for (let i = 0; i < 6; i++) {
        const seg = MatterLib.Bodies.rectangle(i * 180, CONFIG.world.G + 30, 190, 60, {
          isStatic: true,
          friction: 0.65,
          restitution: 0.38
        });
        floorSegments.push(seg);
        MatterLib.Composite.add(engine.world, seg);
      }
    }

    function clear() {
      if (!enabled || !engine) return;
      if (ragdoll) {
        MatterLib.Composite.remove(engine.world, ragdoll.bodies);
        MatterLib.Composite.remove(engine.world, ragdoll.constraints);
        ragdoll = null;
      }
      while (debris.length) {
        const d = debris.pop();
        MatterLib.Composite.remove(engine.world, d.body);
      }
    }

    function spawnRagdoll(px, py, sp, skin, tyre) {
      if (!enabled || !engine) return false;
      if (ragdoll) {
        MatterLib.Composite.remove(engine.world, ragdoll.bodies);
        MatterLib.Composite.remove(engine.world, ragdoll.constraints);
      }
      const gy = hyFn ? hyFn(px) : 0;
      const baseY = py + gy;
      const wheel = MatterLib.Bodies.circle(px, baseY - 8, 9, { restitution: 0.48, friction: 0.6, density: 0.0025 });
      const torso = MatterLib.Bodies.rectangle(px, baseY - 22, 22, 16, { restitution: 0.35, friction: 0.55, density: 0.003 });
      const head = MatterLib.Bodies.rectangle(px, baseY - 38, 18, 14, { restitution: 0.42, friction: 0.5, density: 0.002 });
      const ant = MatterLib.Bodies.rectangle(px + 4, baseY - 49, 4, 10, { restitution: 0.5, friction: 0.4, density: 0.001 });

      MatterLib.Body.setVelocity(wheel, { x: sp * 0.38, y: -4.2 });
      MatterLib.Body.setAngularVelocity(wheel, 0.35);
      MatterLib.Body.setVelocity(torso, { x: -sp * 0.14, y: -6.5 });
      MatterLib.Body.setAngularVelocity(torso, -0.14);
      MatterLib.Body.setVelocity(head, { x: sp * 0.18, y: -8.2 });
      MatterLib.Body.setAngularVelocity(head, 0.22);
      MatterLib.Body.setVelocity(ant, { x: -sp * 0.22, y: -9.5 });
      MatterLib.Body.setAngularVelocity(ant, -0.35);

      const c1 = MatterLib.Constraint.create({ bodyA: wheel, bodyB: torso, stiffness: 0.22, damping: 0.08, length: 16 });
      const c2 = MatterLib.Constraint.create({ bodyA: torso, bodyB: head, stiffness: 0.35, damping: 0.1, length: 16 });

      const bodies = [wheel, torso, head, ant];
      const constraints = [c1, c2];
      MatterLib.Composite.add(engine.world, [...bodies, ...constraints]);

      ragdoll = {
        bodies,
        constraints,
        snapTimer: 16,
        ttl: CONFIG.vfx.debrisLifeTicks,
        skin,
        tyre
      };
      return true;
    }

    function spawnDebrisBurst(x, y, w, h, sp, col, rimCol, count) {
      if (!enabled || !engine) return;
      const n = Math.min(8, count || 6);
      const gy = hyFn ? hyFn(x) : 0;
      for (let i = 0; i < n; i++) {
        if (debris.length >= 24) {
          const oldest = debris.shift();
          MatterLib.Composite.remove(engine.world, oldest.body);
        }
        const pw = 5 + (i % 3) * 3;
        const ph = 4 + ((i + 1) % 3) * 2.5;
        const bx = x + (Math.random() - 0.5) * Math.max(12, w * 0.6);
        const by = y + gy + (Math.random() - 0.5) * Math.max(12, h * 0.5);
        const body = MatterLib.Bodies.rectangle(bx, by, pw, ph, {
          restitution: 0.45,
          friction: 0.55,
          frictionAir: 0.015
        });
        MatterLib.Body.setVelocity(body, {
          x: -sp * 0.2 + (Math.random() - 0.4) * 6.5,
          y: -3.5 - Math.random() * 5.5
        });
        MatterLib.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.45);
        MatterLib.Composite.add(engine.world, body);
        debris.push({
          body,
          w: pw,
          h: ph,
          col: i % 2 === 0 ? col : (rimCol || '#34f5a8'),
          ttl: CONFIG.vfx.debrisLifeTicks
        });
      }
    }

    function step(dt, mv) {
      if (!enabled || !engine) return;
      if (!ragdoll && !debris.length) return;

      // Keep floor slabs aligned to terrain under active bodies
      for (let i = 0; i < floorSegments.length; i++) {
        const fx = i * 180;
        const fy = CONFIG.world.G + (hyFn ? hyFn(fx) : 0) + 30;
        MatterLib.Body.setPosition(floorSegments[i], { x: fx, y: fy });
      }

      if (ragdoll) {
        if (ragdoll.snapTimer > 0) {
          ragdoll.snapTimer -= dt;
          if (ragdoll.snapTimer <= 0 && ragdoll.constraints.length) {
            // Snap joints for dramatic breakup
            MatterLib.Composite.remove(engine.world, ragdoll.constraints);
            ragdoll.constraints.length = 0;
          }
        }
        ragdoll.ttl -= dt;
        if (ragdoll.ttl <= 0) {
          MatterLib.Composite.remove(engine.world, ragdoll.bodies);
          MatterLib.Composite.remove(engine.world, ragdoll.constraints);
          ragdoll = null;
        }
      }

      for (let i = debris.length - 1; i >= 0; i--) {
        const d = debris[i];
        d.ttl -= dt;
        MatterLib.Body.translate(d.body, { x: -mv * 0.35 * dt, y: 0 });
        if (d.ttl <= 0 || d.body.position.x < -60) {
          MatterLib.Composite.remove(engine.world, d.body);
          debris.splice(i, 1);
        }
      }

      MatterLib.Engine.update(engine, dt * 16.667);
    }

    return {
      enabled,
      init,
      clear,
      spawnRagdoll,
      spawnDebrisBurst,
      step,
      getRagdoll: () => ragdoll,
      getDebris: () => debris
    };
  }

  const PHYSICS = {
    stepGravity,
    simulateRiseFrom,
    computeBoostVy,
    buildSingleJumpLUT,
    buildBoostLUT,
    JUMP_LUT,
    BOOST_LUT,
    T_FULL,
    JUMP_PEAK,
    T_FULL_SUPER,
    BOOST_PEAK,
    tUpFor,
    tClearFor,
    tUpForSuper,
    createVerletChain,
    stepVerletChain,
    createSecondaryPhysics
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PHYSICS;
  } else {
    root.RN = root.RN || {};
    root.RN.PHYSICS = PHYSICS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
