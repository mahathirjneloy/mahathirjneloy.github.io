/**
 * js/config.js
 * Central tunable configuration for MOJA - Spark Runner.
 * Shared by the browser game runtime and tools/fairness-sim.js.
 */
(function (root) {
  'use strict';

  const CONFIG = {
    // Core coordinate space & timestep
    world: {
      H: 260,
      G: 208,
      PX: 92,
      LVSEC: 25,
      MAX_ZOOM_OUT: 1.35,
      HEADROOM_PAD: 76, // guarantees oy >= ~53px above y=0 on shortest landscape viewports
      STEP: 0.5,        // fixed physics substep (frame-units; 1.0 = 16.667ms)
      TAU: Math.PI * 2
    },

    // Player physics & new jump / air-boost specification (all timers in game frame-units unless noted)
    physics: {
      baseGravity: 0.62,
      riseGravMul: 1.0,
      apexThresholdVy: 2.3,
      apexGravMul: 0.54,      // crisp "hang time" near apex
      fallGravMul: 1.38,      // snappier descent after apex
      fastFallGravMul: 2.35,  // desktop ArrowDown / S fast fall
      releaseGravMul: 2.35,   // variable jump cut when releasing jump early (both jumps!)
      releaseCutMinJt: 2.0,   // min frames before variable cut engages
      releaseCutMinVy: -1.5,
      maxFallVy: 17.5,

      jumpVy: -12.0,          // tuned so single jump peak ~116.5px (matches original ~117px)
      jumpBufferFrames: 6.5,  // ~108ms input buffer before landing
      coyoteFrames: 6.5,      // ~108ms coyote time after pit lip
      pitLipCatchPx: 11,      // catch far pit lip within 11px
      pitDeathDepth: 64,      // fall distance below G before open circuit

      // Air jump (2x Boost)
      boostDebounceFrames: 1.5,    // 3 substeps (~25ms) after takeoff before boost triggers
      boostQueueFrames: 11.0,      // buffered pre-takeoff double tap hold window (~183ms)
      boostFixedVy: -12.0,         // base air boost impulse
      boostTargetApexPx: 206,      // guaranteed min peak above G when boosted while rise >= boostLowCutoffPx
      boostMaxApexPx: 222,         // cap apex so early/apex taps stay comfortably inside screen
      boostLowCutoffPx: 8,         // below this height during late descent, uses boostMaxVy instead of huge rocket
      boostMinHeightPx: 4,         // min height above G during descent where air tap boosts instead of buffering land jump
      boostMaxVy: -15.8,           // max upward velocity boost can impart
      boostCdBaseSec: 0.55,        // base cooldown after landing (Quick Recharge upgrade reduces to 0.20s)
      boostSlowTicks: 3,           // subtle apex hang dilation
      boostSlowScale: 0.62,

      // Player hitbox (standing only — duck removed!)
      playerHalfW: 9,
      playerHeight: 46,
      playerTopPad: 7,
      playerBottomPad: 3,

      // Wheeled robot secondary feel (suspension, slope momentum, pitch)
      suspStiffness: 0.28,
      suspDamping: 0.72,
      suspLandScale: 0.9,
      slopeAccelWeight: 0.7,
      slopeMomentumLerp: 0.14,  // continuous slope momentum smoothing
      pitchLerpGround: 0.22,
      pitchLerpAir: 0.14,
      wheelAirFreeSpin: 1.25
    },

    // Speed progression & visibility cap (kept aligned with original SPEED_CFG)
    speed: {
      base: 5,
      maxMult: 4.0,
      points: [
        [0, 1.0],
        [90, 2.5],
        [180, 3.0],
        [300, 3.5]
      ],
      minVisSec: 0.5,
      visPadSec: 0.03,
      slopeMax: 1.142,
      slopeMin: 0.86,
      maxVx: 2.4
    },

    // Spawner & fairness constants
    spawner: {
      reactSec: 0.24,
      pitWarnBase: 132,
      pitFlatPad: 90,
      pitMinW: 64,
      pitMaxWRatio: 0.40,
      pitMinRatio: 0.42,
      pitMaxRatio: 0.62,
      pitRunwayMin: 155,
      pitRunwaySp: 14.5,
      bridgeTicks: 90,
      // Difficulty director safe gap modulation bounds [0.88..1.25] around fair minimum
      directorMinScale: 1.0,
      directorMaxScale: 1.32
    },

    // Fairness simulator acceptance targets (Section 6)
    fairness: {
      minFirstJumpWindowMs: 220,
      minSecondTapWindowMs: 180,
      minTimeAboveTicks: 14,
      minBoostMarginPx: 55
    },

    // Camera, VFX, particles & quality tiers
    vfx: {
      superZoomKick: 0.05,
      ptPoolMax: 500,
      ptCaps: [260, 160, 90, 40],
      hitStopMs: 90,
      deathSlowScale: 0.30,
      chromTicks: 12,
      bloomAlpha: [0.58, 0.36, 0, 0],
      lowTierRenderScale: 0.78, // last-resort render scale in Low quality when FPS < 30
      debrisLifeTicks: 190
    },

    // Audio defaults (overridden by persisted settings in moja-runner-cfg)
    audio: {
      masterVol: 0.8,
      sfxVol: 0.85,
      musicVol: 0.28,
      ambientVol: 0.5
    },

    // Worlds metadata (10 worlds x 3 variants preserved)
    worlds: {
      names: [
        'Boot sequence', 'Low voltage', 'Current flow', 'Signal noise', 'Overclock',
        'Power surge', 'Arc flash', 'Meltdown', 'Superconductor', 'Singularity'
      ],
      hues: [152, 162, 180, 196, 44, 32, 18, 4, 330, 285],
      variants: ['', 'Night shift', 'Ion storm']
    }
  };

  /**
   * Computes Fritsch-Carlson monotone cubic speed multiplier for active run time `rt` (seconds).
   */
  CONFIG.speedMult = (function () {
    const pts = CONFIG.speed.points;
    const n = pts.length;
    const h = [];
    const d = [];
    for (let i = 0; i < n - 1; i++) {
      h[i] = pts[i + 1][0] - pts[i][0];
      d[i] = (pts[i + 1][1] - pts[i][1]) / h[i];
    }
    const m = new Array(n);
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    const xN = pts[n - 1][0];
    const yN = pts[n - 1][1];
    const mN = m[n - 1];
    const head = CONFIG.speed.maxMult - yN;
    return function (rt) {
      if (rt <= pts[0][0]) return pts[0][1];
      if (rt >= xN) {
        return head <= 0 || mN <= 0 ? yN : CONFIG.speed.maxMult - head / (1 + (mN * (rt - xN)) / head);
      }
      let i = 0;
      while (i < n - 2 && rt >= pts[i + 1][0]) i++;
      const s = (rt - pts[i][0]) / h[i];
      const s2 = s * s;
      const s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * pts[i][1] +
        (s3 - 2 * s2 + s) * h[i] * m[i] +
        (-2 * s3 + 3 * s2) * pts[i + 1][1] +
        (s3 - s2) * h[i] * m[i + 1];
    };
  })();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONFIG;
  } else {
    root.RN = root.RN || {};
    root.RN.CONFIG = CONFIG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
