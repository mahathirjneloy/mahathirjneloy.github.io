/**
 * js/audio.js
 * Synchronized WebAudio BGM engine, multi-bus SFX mixer, pre-baked buffers,
 * sample-accurate lookahead scheduler, OfflineAudioContext test harness,
 * and live scheduler diagnostics.
 */
(function (root) {
  'use strict';

  const CONFIG = root.RN.CONFIG;

  const AMB_CFG = [
    { f: 520, q: 0.7, tp: 'lowpass',  nv: 0.016, n1: 196, n2: 294, pv: 0.005, rootHz: 110,   scale: [0, 3, 5, 7, 10, 12], arpWave: 'triangle', bassWave: 'sawtooth', bpm: 108 },
    { f: 760, q: 1.3, tp: 'bandpass', nv: 0.020, n1: 147, n2: 220, pv: 0.006, rootHz: 146.8, scale: [0, 2, 3, 7, 9, 12],  arpWave: 'sine',     bassWave: 'triangle', bpm: 112 },
    { f: 1050, q: 0.8, tp: 'bandpass', nv: 0.022, n1: 165, n2: 247, pv: 0.005, rootHz: 164.8, scale: [0, 2, 4, 7, 9, 12], arpWave: 'triangle', bassWave: 'triangle', bpm: 114 },
    { f: 420, q: 1.1, tp: 'lowpass',  nv: 0.014, n1: 131, n2: 196, pv: 0.008, rootHz: 130.8, scale: [0, 3, 5, 7, 11, 12], arpWave: 'sine',     bassWave: 'sawtooth', bpm: 110 },
    { f: 600, q: 1.5, tp: 'bandpass', nv: 0.018, n1: 110, n2: 165, pv: 0.006, rootHz: 110,   scale: [0, 1, 4, 5, 7, 10],  arpWave: 'square',   bassWave: 'sawtooth', bpm: 118 },
    { f: 480, q: 1.8, tp: 'bandpass', nv: 0.019, n1: 98,  n2: 147, pv: 0.006, rootHz: 98,    scale: [0, 1, 4, 7, 8, 12],  arpWave: 'triangle', bassWave: 'sawtooth', bpm: 120 },
    { f: 360, q: 0.9, tp: 'lowpass',  nv: 0.024, n1: 82,  n2: 123, pv: 0.005, rootHz: 82.4,  scale: [0, 3, 5, 6, 7, 10],  arpWave: 'sawtooth', bassWave: 'sawtooth', bpm: 124 },
    { f: 260, q: 1.2, tp: 'lowpass',  nv: 0.022, n1: 73,  n2: 110, pv: 0.006, rootHz: 73.4,  scale: [0, 1, 3, 6, 7, 10],  arpWave: 'square',   bassWave: 'sawtooth', bpm: 128 },
    { f: 1400, q: 1.6, tp: 'bandpass', nv: 0.014, n1: 262, n2: 392, pv: 0.006, rootHz: 196,  scale: [0, 2, 5, 7, 9, 12],  arpWave: 'sine',     bassWave: 'triangle', bpm: 122 },
    { f: 340, q: 0.8, tp: 'lowpass',  nv: 0.012, n1: 110, n2: 165, pv: 0.008, rootHz: 110,   scale: [0, 2, 4, 6, 9, 11],  arpWave: 'sine',     bassWave: 'sawtooth', bpm: 116 }
  ];

  const LOOKAHEAD_SEC = 0.135;
  const POLL_MS = 20;
  const MAX_VOICES = 16;
  const ARP_PATTERN = [0, 2, 4, 2, 5, 4, 2, 1, 0, 3, 5, 3, 4, 2, 1, 2];

  let ac = null;
  let masterLimiter = null;
  let masterGain = null;
  let sfxGain = null;
  let musicGain = null;
  let musicFadeGain = null;
  let musicDuck = null;
  let ambGain = null;
  let amb = null;
  let bufs = null;

  const state = {
    muted: false,
    masterVol: CONFIG.audio.masterVol,
    sfxVol: CONFIG.audio.sfxVol,
    musicVol: CONFIG.audio.musicVol,
    ambientVol: CONFIG.audio.ambientVol,
    haptics: true,
    activeRun: false,
    gamePaused: false,
    bgCur: 0,
    speedMult: 1,
    sparksCount: 0
  };

  // Singleton sample-accurate BGM scheduler state
  const m = {
    playing: false,
    paused: false,
    seqTimer: 0,
    activeSchedulers: 0,
    curBgCur: 0,
    targetBgCur: 0,
    curBpm: 108,
    targetBpm: 108,
    stepDur: 60 / 108 / 4,
    epochStartTime: 0,
    epochStep: 0,
    totalStep: 0,
    barStep: 0,          // 0..15 within current bar
    lastScheduledTotal: -1,
    liveVoices: 0,
    lastPollExpected: 0,
    lastLatenessMs: 0,
    maxLatenessMs: 0,
    latenessRing: new Float32Array(128),
    latenessLen: 0,
    latenessIdx: 0,
    skippedSteps: 0,
    duplicateSteps: 0,
    pastNotes: 0,
    maxGridErrMs: 0,
    fadeUntil: 0,
    events: []           // bounded diagnostic trace in live/test mode
  };

  function calcTargetBpm(bgCur, speedMult) {
    const wIdx = ((bgCur % 10) + 10) % 10;
    const varId = Math.floor(bgCur / 10) % 3;
    const cfg = AMB_CFG[wIdx];
    const raw = cfg.bpm + Math.max(0, (speedMult || 1) - 1) * 9 + (varId === 2 ? 4 : 0);
    return Math.round(Math.min(144, raw) * 2) / 2;
  }

  function createBakedBuffers(ctx) {
    const sr = ctx.sampleRate;
    // 1s white noise for general sweeps
    const noiseLen = sr;
    const noiseBuf = ctx.createBuffer(1, noiseLen, sr);
    const nData = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) nData[i] = Math.random() * 2 - 1;

    // 45ms crisp hi-hat burst (highpass shaped)
    const hatLen = Math.max(128, Math.floor(sr * 0.045));
    const hatBuf = ctx.createBuffer(1, hatLen, sr);
    const hData = hatBuf.getChannelData(0);
    let prevW = 0;
    for (let i = 0; i < hatLen; i++) {
      const w = Math.random() * 2 - 1;
      const hp = w - prevW * 0.85;
      prevW = w;
      const env = Math.pow(1 - i / hatLen, 2.2);
      hData[i] = hp * env * 0.45;
    }

    // 110ms electronic snare burst (tone punch + filtered snap)
    const snrLen = Math.max(256, Math.floor(sr * 0.11));
    const snareBuf = ctx.createBuffer(1, snrLen, sr);
    const sData = snareBuf.getChannelData(0);
    let lpSnr = 0;
    for (let i = 0; i < snrLen; i++) {
      const t = i / sr;
      const toneEnv = Math.exp(-t * 36);
      const nEnv = Math.exp(-t * 24);
      const w = Math.random() * 2 - 1;
      lpSnr = lpSnr * 0.35 + w * 0.65;
      sData[i] = (Math.sin(Math.PI * 2 * (185 - t * 650) * t) * toneEnv * 0.4 + lpSnr * nEnv * 0.35);
    }

    // 2s brownian ambient noise bed
    const ambLen = sr * 2;
    const ambBuf = ctx.createBuffer(1, ambLen, sr);
    const aData = ambBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < ambLen; i++) {
      const w = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * w) / 1.04;
      aData[i] = lastOut * 3.0;
    }

    return { noiseBuf, hatBuf, snareBuf, ambBuf };
  }

  function trackVoice(srcNode, nodesToDisconnect, voiceCounter) {
    voiceCounter.inc();
    let cleaned = false;
    srcNode.onended = () => {
      if (cleaned) return;
      cleaned = true;
      voiceCounter.dec();
      for (let i = 0; i < nodesToDisconnect.length; i++) {
        try { nodesToDisconnect[i].disconnect(); } catch (e) {}
      }
    };
  }

  function stepAtTime(ctx, dest, bSet, bgCur, step16, absStep, t, stepDur, voiceCounter, recordEvent) {
    const wIdx = ((bgCur % 10) + 10) % 10;
    const varId = Math.floor(bgCur / 10) % 3;
    const cfg = AMB_CFG[wIdx];
    const rootHz = cfg.rootHz * (varId === 1 ? 0.944 : 1);
    const sc = cfg.scale;
    const voicesAtStep = [];

    // 1. Kick on quarter beats 0, 4, 8, 12
    if (step16 % 4 === 0 && voiceCounter.get() < MAX_VOICES) {
      const kOsc = ctx.createOscillator();
      const kGain = ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(118, t);
      kOsc.frequency.exponentialRampToValueAtTime(42, t + 0.085);
      kGain.gain.setValueAtTime(0.085, t);
      kGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
      kOsc.connect(kGain);
      kGain.connect(dest);
      trackVoice(kOsc, [kOsc, kGain], voiceCounter);
      kOsc.start(t);
      kOsc.stop(t + 0.12);
      voicesAtStep.push('kick');
    }

    // 2. Driving synth bassline on 8th-note steps
    if (step16 % 2 === 0 && voiceCounter.get() < MAX_VOICES) {
      const bassDeg = step16 >= 12 ? sc[3 % sc.length] : (step16 >= 8 ? sc[2 % sc.length] : 0);
      const hz = rootHz * Math.pow(2, bassDeg / 12);
      const o = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = cfg.bassWave;
      o.frequency.setValueAtTime(hz, t);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(step16 % 4 === 0 ? 700 : 430, t);
      g.gain.setValueAtTime(0.056, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + stepDur * 1.45);
      o.connect(f); f.connect(g); g.connect(dest);
      trackVoice(o, [o, f, g], voiceCounter);
      o.start(t);
      o.stop(t + stepDur * 1.55);
      voicesAtStep.push('bass');
    }

    // 3. Synchronized arpeggio motif on shared step counter
    if ((step16 % 2 === 1 || step16 === 0 || step16 === 6) && voiceCounter.get() < MAX_VOICES - 1) {
      const deg = sc[ARP_PATTERN[step16] % sc.length];
      const hz = rootHz * 2 * Math.pow(2, deg / 12);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = cfg.arpWave;
      o.frequency.setValueAtTime(hz, t);
      g.gain.setValueAtTime(0.026, t);
      g.gain.exponentialRampToValueAtTime(0.0006, t + stepDur * 1.5);
      o.connect(g); g.connect(dest);
      trackVoice(o, [o, g], voiceCounter);
      o.start(t);
      o.stop(t + stepDur * 1.6);
      voicesAtStep.push('arp');
    }

    // 4. Snare (backbeats 4 & 12) and pre-baked hi-hat percussion
    if (bSet && (step16 === 4 || step16 === 12) && bSet.snareBuf && voiceCounter.get() < MAX_VOICES) {
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = bSet.snareBuf;
      g.gain.setValueAtTime(0.085, t);
      s.connect(g); g.connect(dest);
      trackVoice(s, [s, g], voiceCounter);
      s.start(t);
      voicesAtStep.push('snare');
    } else if (bSet && bSet.hatBuf && (step16 % 4 === 2 || (step16 % 2 === 1 && varId === 2)) && voiceCounter.get() < MAX_VOICES - 2) {
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = bSet.hatBuf;
      g.gain.setValueAtTime(varId === 2 ? 0.055 : 0.042, t);
      s.connect(g); g.connect(dest);
      trackVoice(s, [s, g], voiceCounter);
      s.start(t);
      voicesAtStep.push('hat');
    }

    if (recordEvent) {
      recordEvent(absStep, step16, t, voicesAtStep);
    }
  }

  function syncBuses() {
    if (!ac || !masterGain) return;
    const now = ac.currentTime;
    masterGain.gain.setTargetAtTime(state.muted ? 0 : state.masterVol, now, 0.025);
    sfxGain.gain.setTargetAtTime(state.sfxVol, now, 0.025);
    const runAudible = state.activeRun && !state.gamePaused && !state.muted && m.playing && !m.paused;
    const fadeRem = (!runAudible && !state.muted && m.fadeUntil > now) ? Math.max(0.06, (m.fadeUntil - now) / 3) : 0;
    musicGain.gain.setTargetAtTime(runAudible ? state.musicVol : 0, now, runAudible ? 0.06 : (fadeRem || 0.04));
    if (amb) {
      const ambAudible = state.activeRun && !state.gamePaused && !state.muted;
      amb.mGain.gain.setTargetAtTime(ambAudible ? state.ambientVol : 0, now, 0.14);
    }
  }

  function duckMusic(amount, holdSec) {
    if (!ac || !musicDuck) return;
    const now = ac.currentTime;
    musicDuck.gain.cancelScheduledValues(now);
    musicDuck.gain.setTargetAtTime(Math.max(0.28, 1 - amount), now, 0.02);
    musicDuck.gain.setTargetAtTime(1, now + (holdSec || 0.22), 0.16);
  }

  function initAmbient() {
    if (!ac || amb || !bufs) return;
    try {
      const src = ac.createBufferSource();
      src.buffer = bufs.ambBuf;
      src.loop = true;

      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 520;
      flt.Q.value = 0.8;

      const nGain = ac.createGain();
      nGain.gain.value = 0.016;

      const o1 = ac.createOscillator();
      const o2 = ac.createOscillator();
      const pGain = ac.createGain();
      o1.type = 'sine';
      o2.type = 'triangle';
      o1.frequency.value = 196;
      o2.frequency.value = 294;
      pGain.gain.value = 0.005;

      const mGain = ac.createGain();
      mGain.gain.value = 0;

      src.connect(flt);
      flt.connect(nGain);
      nGain.connect(mGain);
      o1.connect(pGain);
      o2.connect(pGain);
      pGain.connect(mGain);
      mGain.connect(ambGain);

      src.start();
      o1.start();
      o2.start();
      amb = { flt, nGain, o1, o2, pGain, mGain, key: -1 };
    } catch (e) {}
  }

  const liveVoiceCounter = {
    get: () => m.liveVoices,
    inc: () => { m.liveVoices++; },
    dec: () => { m.liveVoices = Math.max(0, m.liveVoices - 1); }
  };

  function recordEvent(absStep, step16, t, layers) {
    const idealT = m.epochStartTime + (absStep - (m.totalStep - m.epochStep)) * m.stepDur;
    const errMs = Math.abs(t - idealT) * 1000;
    if (errMs > m.maxGridErrMs) m.maxGridErrMs = errMs;
    m.events.push({ absStep, step16, t, idealT, errMs, bpm: m.curBpm, bg: m.curBgCur, layers });
    if (m.events.length > 256) m.events.shift();
  }

  function clearSchedulerTimer() {
    if (m.seqTimer) {
      clearInterval(m.seqTimer);
      m.seqTimer = 0;
    }
    m.activeSchedulers = 0;
    m.lastPollExpected = 0;
  }

  function ensureSingleSchedulerTimer() {
    if (!m.playing || m.paused || state.muted || state.musicVol <= 0.01) {
      clearSchedulerTimer();
      return;
    }
    if (!m.seqTimer || m.activeSchedulers !== 1) {
      clearSchedulerTimer();
      m.lastPollExpected = (ac ? ac.currentTime : 0) + POLL_MS / 1000;
      m.seqTimer = setInterval(schedulerTick, POLL_MS);
      m.activeSchedulers = 1;
    }
  }

  function reanchorNow(alignToBeat, resetBar) {
    if (!ac) return;
    const now = ac.currentTime;
    m.curBgCur = m.targetBgCur;
    m.curBpm = m.targetBpm;
    m.stepDur = 60 / m.curBpm / 4;
    if (resetBar) {
      m.barStep = 0;
    } else if (alignToBeat) {
      m.barStep = ((m.barStep + 3) & ~3) & 15;
    }
    m.epochStartTime = now + 0.045;
    m.epochStep = 0;
  }

  function schedulerTick() {
    if (!ac || !m.playing || m.paused || state.muted || state.musicVol <= 0.01) return;
    if (ac.state !== 'running') return;

    const now = ac.currentTime;
    if (m.lastPollExpected > 0) {
      const lateness = Math.max(0, (now - m.lastPollExpected) * 1000);
      m.lastLatenessMs = lateness;
      if (lateness > m.maxLatenessMs) m.maxLatenessMs = lateness;
      m.latenessRing[m.latenessIdx] = lateness;
      m.latenessIdx = (m.latenessIdx + 1) & 127;
      if (m.latenessLen < 128) m.latenessLen++;
    }
    m.lastPollExpected = now + POLL_MS / 1000;

    let t = m.epochStartTime + m.epochStep * m.stepDur;

    // Catch-up guard: never burst notes into the past; skip integer steps keeping exact phase
    if (t < now + 0.002) {
      const skip = Math.max(1, Math.ceil((now + 0.018 - t) / m.stepDur));
      m.epochStep += skip;
      m.totalStep += skip;
      m.barStep = (m.barStep + skip) & 15;
      m.skippedSteps += skip;
      t = m.epochStartTime + m.epochStep * m.stepDur;
    }

    while (t < now + LOOKAHEAD_SEC) {
      // Bar boundary: apply quantized tempo & world changes cleanly without mid-bar shift
      if ((m.barStep & 15) === 0) {
        const bgChanged = m.targetBgCur !== m.curBgCur;
        const bpmChanged = Math.abs(m.targetBpm - m.curBpm) >= 0.25;
        if (bgChanged || bpmChanged) {
          if (bgChanged && musicFadeGain) {
            musicFadeGain.gain.cancelScheduledValues(t);
            musicFadeGain.gain.setValueAtTime(0.68, t);
            musicFadeGain.gain.linearRampToValueAtTime(1.0, Math.min(t + 1.2, t + m.stepDur * 8));
          }
          m.curBgCur = m.targetBgCur;
          m.curBpm = m.targetBpm;
          m.epochStartTime = t;
          m.epochStep = 0;
          m.stepDur = 60 / m.curBpm / 4;
        }
      }

      if (m.totalStep <= m.lastScheduledTotal) {
        m.duplicateSteps++;
        m.epochStep++;
        m.totalStep++;
        m.barStep = (m.barStep + 1) & 15;
        t = m.epochStartTime + m.epochStep * m.stepDur;
        continue;
      }
      if (t < now - 0.001) m.pastNotes++;

      m.lastScheduledTotal = m.totalStep;
      stepAtTime(ac, musicFadeGain, bufs, m.curBgCur, m.barStep & 15, m.totalStep, t, m.stepDur, liveVoiceCounter, recordEvent);

      m.epochStep++;
      m.totalStep++;
      m.barStep = (m.barStep + 1) & 15;
      t = m.epochStartTime + m.epochStep * m.stepDur;
    }
  }

  const music = {
    start(bgCur, speedMult, resetDownbeat) {
      if (bgCur !== undefined) state.bgCur = bgCur;
      if (speedMult !== undefined) state.speedMult = speedMult;
      m.targetBgCur = state.bgCur;
      m.targetBpm = calcTargetBpm(state.bgCur, state.speedMult);

      const wasPlaying = m.playing && !m.paused;
      m.fadeUntil = 0;
      m.playing = true;
      m.paused = false;
      state.activeRun = true;
      state.gamePaused = false;

      if (!ac) return;
      if (resetDownbeat || !wasPlaying) {
        reanchorNow(false, true);
      }
      if (musicGain) {
        const now = ac.currentTime;
        musicGain.gain.cancelScheduledValues(now);
      }
      if (musicFadeGain) {
        const now = ac.currentTime;
        musicFadeGain.gain.cancelScheduledValues(now);
        musicFadeGain.gain.setValueAtTime(1, now);
      }
      syncBuses();
      ensureSingleSchedulerTimer();
    },

    pause() {
      m.paused = true;
      state.gamePaused = true;
      clearSchedulerTimer();
      if (ac && musicGain) {
        const now = ac.currentTime;
        musicGain.gain.cancelScheduledValues(now);
        musicGain.gain.setTargetAtTime(0, now, 0.025);
      }
      syncBuses();
    },

    resume() {
      if (!m.playing) return;
      m.paused = false;
      state.gamePaused = false;
      m.targetBgCur = state.bgCur;
      m.targetBpm = calcTargetBpm(state.bgCur, state.speedMult);
      if (ac) {
        if (ac.state === 'suspended' || ac.state === 'interrupted') {
          ac.resume().catch(() => {});
        }
        reanchorNow(true, false);
        ensureSingleSchedulerTimer();
      }
      syncBuses();
    },

    stop(fadeSec) {
      m.playing = false;
      m.paused = false;
      state.activeRun = false;
      clearSchedulerTimer();
      if (ac && musicGain) {
        const now = ac.currentTime;
        const dur = fadeSec !== undefined ? fadeSec : 0.14;
        m.fadeUntil = now + dur;
        musicGain.gain.cancelScheduledValues(now);
        musicGain.gain.setTargetAtTime(0, now, Math.max(0.02, dur / 3));
      }
      syncBuses();
    },

    fadeOutGameOver() {
      const barSec = Math.min(2.2, Math.max(1.2, (60 / m.curBpm) * 4));
      this.stop(barSec);
    },

    setWorld(bgCur) {
      state.bgCur = bgCur;
      m.targetBgCur = bgCur;
      m.targetBpm = calcTargetBpm(bgCur, state.speedMult);
    },

    setIntensity(speedMult) {
      state.speedMult = speedMult;
      m.targetBpm = calcTargetBpm(m.targetBgCur, speedMult);
    }
  };

  function ensureAudio() {
    if (!ac) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        try { ac = new Ctx({ latencyHint: 'interactive' }); } catch (e) { ac = new Ctx(); }

        masterLimiter = ac.createDynamicsCompressor();
        masterLimiter.threshold.value = -8;
        masterLimiter.knee.value = 10;
        masterLimiter.ratio.value = 6;
        masterLimiter.attack.value = 0.003;
        masterLimiter.release.value = 0.14;

        masterGain = ac.createGain();
        sfxGain = ac.createGain();
        musicDuck = ac.createGain();
        musicGain = ac.createGain();
        musicFadeGain = ac.createGain();
        ambGain = ac.createGain();

        sfxGain.connect(masterGain);
        musicFadeGain.connect(musicGain);
        musicGain.connect(musicDuck);
        musicDuck.connect(masterGain);
        ambGain.connect(masterGain);
        masterGain.connect(masterLimiter);
        masterLimiter.connect(ac.destination);

        bufs = createBakedBuffers(ac);
        initAmbient();

        ac.onstatechange = () => {
          if (!ac) return;
          if (ac.state === 'running' && m.playing && !m.paused && !state.muted) {
            reanchorNow(true, false);
            ensureSingleSchedulerTimer();
          }
          syncBuses();
        };
      } catch (e) {}
    }
    if (ac && (ac.state === 'suspended' || ac.state === 'interrupted')) {
      ac.resume().catch(() => {});
    }
    syncBuses();
    if (ac && m.playing && !m.paused && !state.muted) ensureSingleSchedulerTimer();
  }

  function tick() {
    if (ac && m.playing && !m.paused && !state.muted && ac.state === 'running') {
      schedulerTick();
    }
  }

  function resetStats() {
    m.lastLatenessMs = 0;
    m.maxLatenessMs = 0;
    m.latenessLen = 0;
    m.latenessIdx = 0;
    m.latenessRing.fill(0);
    m.skippedSteps = 0;
    m.duplicateSteps = 0;
    m.pastNotes = 0;
    m.maxGridErrMs = 0;
  }

  function ambSync(bgKey, activeRun, forceTune) {
    state.bgCur = bgKey;
    state.activeRun = !!activeRun;
    music.setWorld(bgKey);

    if (activeRun && !state.gamePaused) {
      if (!m.playing) music.start(bgKey, state.speedMult, true);
      else if (m.paused) music.resume();
      else ensureSingleSchedulerTimer();
    } else if (!activeRun && m.playing && !state.gamePaused) {
      music.stop(0.25);
    }

    if (!ac) return;
    if (!amb) initAmbient();
    syncBuses();
    if (!amb) return;

    const wIdx = ((bgKey % 10) + 10) % 10;
    const varId = Math.floor(bgKey / 10) % 3;
    const now = ac.currentTime;
    if (forceTune || amb.key !== bgKey) {
      amb.key = bgKey;
      const cfg = AMB_CFG[wIdx];
      const fMul = varId === 2 ? 1.22 : (varId === 1 ? 0.86 : 1);
      amb.flt.type = cfg.tp;
      amb.flt.frequency.setTargetAtTime(cfg.f * fMul, now, 0.45);
      amb.flt.Q.setTargetAtTime(cfg.q, now, 0.45);
      amb.nGain.gain.setTargetAtTime(cfg.nv * (varId === 2 ? 1.25 : 1), now, 0.45);
      amb.o1.frequency.setTargetAtTime(cfg.n1 * (varId === 1 ? 0.94 : 1), now, 0.5);
      amb.o2.frequency.setTargetAtTime(cfg.n2 * (varId === 1 ? 0.94 : 1), now, 0.5);
      amb.pGain.gain.setTargetAtTime(cfg.pv, now, 0.5);
    }
  }

  function connectOut(node, panVal) {
    if (panVal && ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, panVal));
      node.connect(p);
      p.connect(sfxGain);
      return [p];
    }
    node.connect(sfxGain);
    return [];
  }

  function tone(f1, f2, d, type, v, delay, pan) {
    if (!ac || state.muted || ac.state !== 'running') return;
    try {
      const t = ac.currentTime + (delay || 0);
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(Math.max(25, f1), t);
      o.frequency.exponentialRampToValueAtTime(Math.max(25, f2), t + d);
      g.gain.setValueAtTime(v || 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g);
      const extra = connectOut(g, pan);
      o.onended = () => {
        try { o.disconnect(); g.disconnect(); extra.forEach(n => n.disconnect()); } catch (e) {}
      };
      o.start(t);
      o.stop(t + d + 0.02);
    } catch (e) {}
  }

  function noiseSweep(f1, f2, d, v, pan) {
    if (!ac || state.muted || !bufs || !bufs.noiseBuf || ac.state !== 'running') return;
    try {
      const t = ac.currentTime;
      const s = ac.createBufferSource();
      const f = ac.createBiquadFilter();
      const g = ac.createGain();
      s.buffer = bufs.noiseBuf;
      s.loop = true;
      f.type = 'bandpass';
      f.Q.value = 2.4;
      f.frequency.setValueAtTime(Math.max(40, f1), t);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + d);
      g.gain.setValueAtTime(v || 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f);
      f.connect(g);
      const extra = connectOut(g, pan);
      s.onended = () => {
        try { s.disconnect(); f.disconnect(); g.disconnect(); extra.forEach(n => n.disconnect()); } catch (e) {}
      };
      s.start(t);
      s.stop(t + d + 0.02);
    } catch (e) {}
  }

  function hap(pat, reducedMotion) {
    if (!state.haptics || state.muted || reducedMotion || !navigator.vibrate) return;
    try { navigator.vibrate(pat); } catch (e) {}
  }

  const sfx = {
    jump: () => { tone(310, 720, 0.11, 'square', 0.042); tone(210, 480, 0.08, 'triangle', 0.03); },
    land: () => { tone(135, 65, 0.065, 'triangle', 0.05); tone(210, 110, 0.04, 'sine', 0.025); },
    super: () => { duckMusic(0.35, 0.2); noiseSweep(440, 2600, 0.22, 0.07); tone(480, 1480, 0.14, 'triangle', 0.05, 0.015); tone(960, 2100, 0.09, 'sine', 0.03, 0.05); },
    ready: () => { tone(1040, 1320, 0.045, 'sine', 0.03); tone(1480, 1760, 0.055, 'sine', 0.028, 0.055); },
    denied: () => { tone(200, 145, 0.045, 'sawtooth', 0.022); tone(150, 115, 0.04, 'square', 0.016, 0.045); },
    superLand: () => { tone(110, 44, 0.12, 'triangle', 0.065); noiseSweep(700, 180, 0.09, 0.03); },
    pitWarn: (pan) => { tone(980, 980, 0.028, 'sine', 0.016, 0, pan); tone(1280, 1280, 0.028, 'sine', 0.015, 0.055, pan); },
    fall: () => { duckMusic(0.6, 0.5); tone(520, 82, 0.58, 'sine', 0.065); },
    zap: (pan) => { tone(1600, 380, 0.036, 'sawtooth', 0.014, 0, pan); tone(820, 1850, 0.024, 'square', 0.01, 0.02, pan); },
    relay: (pan) => { tone(900, 340, 0.02, 'square', 0.014, 0, pan); },
    step: () => { tone(118, 76, 0.016, 'triangle', 0.008); },
    ui: () => { tone(760, 980, 0.032, 'triangle', 0.025); },
    tick: () => { tone(660, 880, 0.045, 'sine', 0.035); },
    buy: () => { tone(880, 1320, 0.065, 'triangle', 0.055); tone(1320, 1760, 0.085, 'triangle', 0.05, 0.065); tone(1760, 2200, 0.1, 'sine', 0.04, 0.13); },
    coin: (cm) => {
      const p = 680 + ((state.sparksCount % 12) * 45) + Math.min(4, cm || 1) * 45;
      tone(p, p * 1.55, 0.072, 'triangle', 0.05);
      if ((cm || 1) >= 2) tone(p * 1.5, p * 2, 0.078, 'sine', 0.03, 0.035);
    },
    close: () => { noiseSweep(600, 1900, 0.1, 0.03); tone(860, 1520, 0.08, 'triangle', 0.05); },
    pick: () => { tone(600, 1200, 0.1, 'triangle', 0.06); tone(900, 1500, 0.12, 'triangle', 0.05, 0.075); },
    pb: () => { duckMusic(0.5, 0.4); [523, 659, 784, 1046].forEach((f, i) => tone(f, f * 1.03, 0.18, 'triangle', 0.055, i * 0.07)); },
    up: () => { [1, 1.25, 1.5, 2].forEach((m, i) => tone(440 * m, 440 * m * 1.02, 0.14, 'square', 0.038, i * 0.085)); },
    hit: () => { duckMusic(0.8, 0.7); tone(220, 40, 0.5, 'sawtooth', 0.09); tone(92, 28, 0.6, 'square', 0.07); noiseSweep(1200, 120, 0.25, 0.06); },
    shield: () => { duckMusic(0.5, 0.3); tone(540, 130, 0.24, 'sawtooth', 0.07); tone(1320, 420, 0.14, 'triangle', 0.045, 0.02); },
    thunder: () => { tone(92, 38, 0.45, 'sawtooth', 0.042); tone(64, 32, 0.6, 'triangle', 0.035, 0.06); }
  };

  function getBeatPulse(reducedMotion) {
    if (reducedMotion || !ac || ac.state !== 'running' || !m.playing || m.paused || state.muted) return 0;
    const elapsed = Math.max(0, ac.currentTime - m.epochStartTime);
    const beatDur = 60 / m.curBpm;
    const phase = (elapsed % beatDur) / beatDur;
    return Math.exp(-phase * 5.2);
  }

  function getDebug() {
    let p95 = 0;
    if (m.latenessLen > 0) {
      const arr = [];
      for (let i = 0; i < m.latenessLen; i++) arr.push(m.latenessRing[i]);
      arr.sort((a, b) => a - b);
      p95 = arr[Math.floor(arr.length * 0.95)];
    }
    const bar = Math.floor(m.totalStep / 16) + 1;
    const beat = Math.floor((m.totalStep & 15) / 4) + 1;
    const step = (m.totalStep & 3) + 1;
    return {
      ctxState: ac ? ac.state : 'uninitialized',
      currentTime: ac ? Number(ac.currentTime.toFixed(3)) : 0,
      bpm: m.curBpm,
      bar,
      beat,
      step,
      barBeatStep: `${bar}:${beat}:${step}`,
      activeSchedulers: m.activeSchedulers,
      liveVoices: m.liveVoices,
      lastLatenessMs: Number(m.lastLatenessMs.toFixed(2)),
      p95LatenessMs: Number(p95.toFixed(2)),
      maxLatenessMs: Number(m.maxLatenessMs.toFixed(2)),
      skippedSteps: m.skippedSteps,
      duplicateSteps: m.duplicateSteps,
      pastNotes: m.pastNotes,
      maxGridErrMs: Number(m.maxGridErrMs.toFixed(4)),
      playing: m.playing,
      paused: m.paused,
      eventsCount: m.events.length,
      recentEvents: m.events.slice(-32)
    };
  }

  // Deterministic OfflineAudioContext verifier using the identical stepAtTime() scheduler
  async function renderOfflineBars(barsCount, bgCur) {
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) return { supported: false };
    const sr = 44100;
    const bpm = calcTargetBpm(bgCur || 0, 1);
    const stepDur = 60 / bpm / 4;
    const totalSteps = (barsCount || 2) * 16;
    const durSec = totalSteps * stepDur + 0.25;
    const oac = new Ctx(1, Math.ceil(sr * durSec), sr);
    const g = oac.createGain();
    g.gain.value = 0.5;
    g.connect(oac.destination);
    const oBufs = createBakedBuffers(oac);
    const activeStops = [];
    const vCounter = {
      get: tNow => {
        while (activeStops.length && activeStops[0] <= tNow) activeStops.shift();
        return activeStops.length;
      },
      inc: () => {},
      dec: () => {}
    };
    const events = [];
    for (let s = 0; s < totalSteps; s++) {
      const t = 0.02 + s * stepDur;
      // Wrap vCounter for synchronous offline pass using scheduled note duration
      const stepVCounter = {
        get: () => vCounter.get(t),
        inc: () => { activeStops.push(t + stepDur * 1.7); activeStops.sort((a, b) => a - b); },
        dec: () => {}
      };
      stepAtTime(oac, g, oBufs, bgCur || 0, s & 15, s, t, stepDur, stepVCounter, (abs, s16, ts, layers) => {
        const ideal = 0.02 + abs * stepDur;
        events.push({ abs, s16, ts, errMs: Math.abs(ts - ideal) * 1000, layers });
      });
    }
    const rendered = await oac.startRendering();
    const pcm = rendered.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < pcm.length; i++) { const v = Math.abs(pcm[i]); if (v > peak) peak = v; }
    const maxErrMs = events.reduce((mx, e) => Math.max(mx, e.errMs), 0);
    return { supported: true, bpm, totalSteps, eventCount: events.length, maxErrMs, audioPeak: Number(peak.toFixed(4)), events: events.slice(0, 16) };
  }

  const AUDIO = {
    AMB_CFG,
    ensureAudio,
    tick,
    resetStats,
    ambSync,
    syncBuses,
    music,
    sfx,
    hap,
    getBeatPulse,
    getDebug,
    renderOfflineBars,
    setState(patch) {
      const prevMuted = state.muted;
      Object.assign(state, patch);
      if (patch.speedMult !== undefined) music.setIntensity(state.speedMult);
      if (patch.muted !== undefined && patch.muted !== prevMuted) {
        if (state.muted) clearSchedulerTimer();
        else if (m.playing && !m.paused && ac) { reanchorNow(true, false); ensureSingleSchedulerTimer(); }
      }
      syncBuses();
    },
    getState: () => state
  };

  root.RN = root.RN || {};
  root.RN.AUDIO = AUDIO;
})(typeof window !== 'undefined' ? window : globalThis);
