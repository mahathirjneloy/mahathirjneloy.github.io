/**
 * js/rng.js
 * Deterministic seeded PRNG (alea) & Simplex 2D / curl turbulence wrapper.
 */
(function (root) {
  'use strict';

  let aleaFn = root.alea;
  let createNoise2DFn = null;

  if (typeof module !== 'undefined' && module.exports) {
    aleaFn = require('../vendor/seedrandom/alea.min.js');
    createNoise2DFn = require('../vendor/simplex-noise/simplex-noise.js').createNoise2D;
  } else if (root.exports && root.exports.createNoise2D) {
    createNoise2DFn = root.exports.createNoise2D;
    root.SimplexNoise = root.exports;
    try { delete root.exports; } catch (e) { root.exports = undefined; }
  } else if (root.SimplexNoise && root.SimplexNoise.createNoise2D) {
    createNoise2DFn = root.SimplexNoise.createNoise2D;
  }

  function createRng(seed) {
    const s = seed === undefined || seed === null ? String(Date.now()) : String(seed);
    if (typeof aleaFn === 'function') return aleaFn(s);
    // Deterministic fallback LCG if alea unavailable
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return function () {
      h = (Math.imul(1664525, h) + 1013904223) >>> 0;
      return h / 4294967296;
    };
  }

  function createNoise(seed) {
    const prng = createRng(seed || 'spark-noise');
    if (typeof createNoise2DFn === 'function') {
      const n2 = createNoise2DFn(prng);
      return {
        noise2D: n2,
        // 2D curl-like divergence-free velocity field for smoke/wind turbulence
        curl(x, y, out) {
          const eps = 0.05;
          const n1 = n2(x, y + eps);
          const n2y = n2(x, y - eps);
          const n3 = n2(x + eps, y);
          const n4 = n2(x - eps, y);
          out.x = (n1 - n2y) / (2 * eps);
          out.y = -(n3 - n4) / (2 * eps);
          return out;
        }
      };
    }
    return {
      noise2D: (x, y) => Math.sin(x * 1.3 + y * 0.7) * Math.cos(x * 0.4 - y * 1.1),
      curl(x, y, out) {
        out.x = Math.cos(y * 1.1) * 0.5;
        out.y = Math.sin(x * 1.1) * 0.5;
        return out;
      }
    };
  }

  const RNG = {
    createRng,
    createNoise,
    pick(rng, arr) {
      return arr[(rng() * arr.length) | 0];
    },
    range(rng, min, max) {
      return min + rng() * (max - min);
    }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RNG;
  } else {
    root.RN = root.RN || {};
    root.RN.RNG = RNG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
