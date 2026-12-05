/**
 * js/ui.js
 * Electronics telemetry HUD, boot log sequence, settings drawer, 5-tab shop,
 * leaderboard UI, wake lock, and mobile feedback controls.
 */
(function (root) {
  'use strict';

  const CONFIG = root.RN.CONFIG;
  const AUDIO = root.RN.AUDIO;
  const WORLDS_MOD = root.RN.WORLDS;

  const $ = s => document.querySelector(s);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  // Preserved Cosmetics & Upgrades Data
  const SKINS = [
    { id: 'classic', n: 'Classic', p: 0, b: ['#27313c', '#516273'], h: ['#e3eaf0', '#a9b6c2'], e: '' },
    { id: 'crimson', n: 'Crimson', p: 200, b: ['#5c1220', '#d9334c'], h: ['#ffd9de', '#e8808f'], e: '#ff5d73' },
    { id: 'ocean', n: 'Ocean', p: 500, b: ['#0b2f5c', '#2f86e0'], h: ['#dbefff', '#8cc4f5'], e: '#4fd0ff' },
    { id: 'neon', n: 'Neon', p: 1000, b: ['#3b0a52', '#c026d3'], h: ['#fbe0ff', '#e58bf5'], e: '#ff6bff' },
    { id: 'stealth', n: 'Stealth', p: 1800, b: ['#050607', '#2b2f38'], h: ['#4a505c', '#1b1e24'], e: '#ff3b3b' },
    { id: 'gold', n: 'Gold King', p: 3000, b: ['#7a5200', '#f5b301'], h: ['#fff2c2', '#f0c243'], e: '#fff3a0', crown: true },
    { id: 'emerald', n: 'Emerald', p: 350, b: ['#064e3b', '#10b981'], h: ['#d1fae5', '#6ee7b7'], e: '#34f5a8' },
    { id: 'sunset', n: 'Sunset', p: 750, b: ['#7c2d12', '#fb7a24'], h: ['#ffe8c7', '#fda65b'], e: '#ffb347' },
    { id: 'arctic', n: 'Arctic', p: 1400, b: ['#8fa7bd', '#eef6ff'], h: ['#ffffff', '#cfe3f5'], e: '#38bdf8' },
    { id: 'carbon', n: 'Carbon', p: 2400, b: ['#111315', '#4b5058'], h: ['#6b7280', '#2d3036'], e: '#d9f99d' },
    { id: 'rainbow', n: 'Rainbow', p: 5000, b: ['#400', '#f44'], h: ['#fee', '#f99'], e: '#fff', rb: true }
  ];
  const TYRES = [
    { id: 't_classic', n: 'Classic', p: 0, rim: '', k: 4 },
    { id: 't_ring', n: 'Neon ring', p: 150, rim: '#4fd0ff', k: 0, ring: true, glow: true },
    { id: 't_off', n: 'Off road', p: 300, rim: '#b08968', k: 6, tread: true },
    { id: 't_star', n: 'Star', p: 600, rim: '#ffd166', k: 0, star: true },
    { id: 't_flame', n: 'Turbo flame', p: 1200, rim: '#ff6a2b', k: 3, glow: true },
    { id: 't_gold', n: 'Gold spokes', p: 2000, rim: '#ffd700', k: 8, glow: true }
  ];
  const EYES = [
    { id: 'e_classic', n: 'Classic', p: 0 },
    { id: 'e_round', n: 'Round', p: 150 },
    { id: 'e_angry', n: 'Angry', p: 300 },
    { id: 'e_happy', n: 'Happy', p: 500 },
    { id: 'e_heart', n: 'Hearts', p: 900 },
    { id: 'e_visor', n: 'Scanner', p: 1500 },
    { id: 'e_star', n: 'Stars', p: 2200 }
  ];
  const TRAILS = [
    { id: 'tr_none', n: 'None', p: 0 },
    { id: 'tr_spark', n: 'Spark', p: 200, c: ['#ffd166', '#34f5a8'] },
    { id: 'tr_neon', n: 'Neon ribbon', p: 500, c: ['#38bdf8', '#a855f7'], ribbon: true },
    { id: 'tr_flame', n: 'Flame', p: 900, c: ['#fff3a0', '#ff6b2b', '#e11d48'] },
    { id: 'tr_star', n: 'Stardust', p: 1500, c: ['#ffffff', '#a5f3fc', '#f9a8d4'], sh: 'star' },
    { id: 'tr_rainbow', n: 'Rainbow', p: 3000, rb: true, ribbon: true }
  ];
  const UPGRADES = [
    { id: 'r', n: 'Quick Recharge', costs: [150, 300, 600, 1000, 1600], vals: [0.55, 0.46, 0.38, 0.31, 0.25, 0.20], fmt: v => v.toFixed(2) + 's cd', desc: 'Faster 2x boost cooldown' },
    { id: 'm', n: 'Collector Reach', costs: [150, 300, 600, 1000, 1600], vals: [0, 3, 6, 9, 12, 16], fmt: v => v ? '+' + v + 'px' : 'Base', desc: 'Wider scoop for cells and shields (no pulling)' },
    { id: 's', n: 'Shield Cells', costs: [150, 300, 600, 1000, 1600], vals: [1, 1, 1, 2, 2, 3], fmt: (v, lv) => v + 'ch · +' + (lv * 4) + '%', desc: 'Extra hits + more batteries' },
    { id: 'c', n: 'Combo Guard', costs: [150, 300, 600, 1000, 1600], vals: [0, 20, 40, 60, 80, 100], fmt: v => v + '% kept', desc: 'Keep streak after shield hit' },
    { id: 'l', n: 'Overcharge Cells', costs: [150, 300, 600, 1000, 1600], vals: [0, 5, 10, 15, 20, 25], fmt: v => v + '% 2x', desc: 'Chance cells count double' }
  ];

  const GFX_MODES = ['auto', 'high', 'med', 'low'];
  const GFX_LABELS = { auto: 'Gfx:Auto', high: 'Gfx:High', med: 'Gfx:Med', low: 'Gfx:Low' };

  function createUI(callbacks) {
    const REDUCE_MQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

    // Load settings from moja-runner-cfg
    let cfg = {
      muted: false,
      masterVol: CONFIG.audio.masterVol,
      sfxVol: CONFIG.audio.sfxVol,
      musicVol: CONFIG.audio.musicVol,
      haptics: true,
      crt: true,
      reducedMotion: false
    };
    try {
      const raw = store.get('moja-runner-cfg');
      if (raw) Object.assign(cfg, JSON.parse(raw));
    } catch (e) {}

    const saveCfg = () => {
      store.set('moja-runner-cfg', JSON.stringify(cfg));
      AUDIO.setState({
        muted: cfg.muted,
        masterVol: cfg.masterVol,
        sfxVol: cfg.sfxVol,
        musicVol: cfg.musicVol,
        haptics: cfg.haptics
      });
      document.body.classList.toggle('rn-crt', !!cfg.crt);
      document.body.classList.toggle('rn-nomotion', !!(cfg.reducedMotion || REDUCE_MQ.matches));
    };

    // Load upgrades & cosmetics
    const upg = { r: 0, m: 0, s: 0, c: 0, l: 0 };
    (() => {
      const raw = (store.get('moja-runner-up') || '').split(',');
      for (const tok of raw) {
        const m = /^([rmscl])(\d+)$/.exec(tok.trim());
        if (m) upg[m[1]] = Math.max(0, Math.min(5, +m[2] || 0));
      }
    })();
    const saveUpg = () => store.set('moja-runner-up', ['r' + upg.r, 'm' + upg.m, 's' + upg.s, 'c' + upg.c, 'l' + upg.l].join(','));

    let wallet = Math.max(0, +store.get('moja-runner-coins') || 0);
    let unsaved = 0;
    const owned = new Set([
      'classic', 't_classic', 'e_classic', 'tr_none',
      ...(store.get('moja-runner-skins') || '').split(','),
      ...(store.get('moja-runner-trails') || '').split(',')
    ]);
    const pickOwned = (list, key) => list.find(s => s.id === store.get(key) && owned.has(s.id)) || list[0];
    let SK = pickOwned(SKINS, 'moja-runner-skin');
    let TY = pickOwned(TYRES, 'moja-runner-tyre');
    let EY = pickOwned(EYES, 'moja-runner-eyes');
    let TR = pickOwned(TRAILS, 'moja-runner-trail');

    let gfxMode = GFX_MODES.includes(store.get('moja-runner-gfx')) ? store.get('moja-runner-gfx') : 'auto';
    let tutSuper = +store.get('moja-runner-tut') || 0;
    let tutGap = +store.get('moja-runner-tut2') || 0;

    // Leaderboard state (contract untouched)
    const cleanName = s => (s || '').replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12);
    const nkey = n => n.toLowerCase().replace(/ /g, '_');
    let myName = cleanName(store.get('moja-runner-name'));
    let lbRows = [];

    const E = {
      sc: $('#sc'), bs: $('#bs'), lv: $('#lv'), ln: $('#ln'),
      pgBar: $('#pgBar'), pg: $('#pg'), pgThumb: $('#pgThumb'),
      spd: $('#spd'), volt: $('#rnVolt'), shieldCells: $('#rnShieldCells'),
      boostCells: $('#rnBoostCells'), spdFill: $('#rnSpdFill')
    };
    const OV = { ov: $('#ov'), k: $('#ovk'), t: $('#ovt'), c: $('#ovc'), p: $('#ovp'), s: $('#ovs'), go: $('#go') };
    const NM = $('#nm'), NE = $('#nme'), NMR = $('#nmr'), WHO = $('#who'), LBL = $('#lbl'), LBE = $('#lbe');
    const FS_TARGET = $('#gameRoot') || document.documentElement;
    const SHOP = $('#shop'), LBP = $('#lb'), CFG = $('#cfg'), FS = $('#fs'), FS_TIP = $('#rnFsTip');
    if (SHOP && LBP) FS_TARGET.append(SHOP, LBP);
    if (CFG) FS_TARGET.append(CFG);
    if (NM) NM.value = myName;

    const best = () => +store.get('moja-runner') || 0;
    const lbBest = k => +store.get('moja-runner-lb-' + k) || 0;
    const fmt = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
    const noMotion = () => !!(cfg.reducedMotion || REDUCE_MQ.matches);

    const saveCoins = () => {
      const v = store.get('moja-runner-coins');
      if (v !== null) wallet = Math.max(0, +v || 0) + unsaved;
      store.set('moja-runner-coins', wallet);
      unsaved = 0;
    };

    function coinText() {
      const c1 = $('#coins'), c2 = $('#coinb');
      if (c1) c1.textContent = wallet;
      if (c2) c2.textContent = wallet;
    }

    function syncGfxBtn() {
      const b = $('#gfx');
      if (b) b.textContent = GFX_LABELS[gfxMode] || 'Gfx:Auto';
      const sel = $('#cfgGfx');
      if (sel) sel.value = gfxMode;
    }

    // Boot sequence log lines (non-blocking visual flavor on idle screen)
    const BOOT_LINES = [
      'BHOMBOLA_OS v2.4 // INIT',
      'SERVO_BUS: OK · SUSPENSION: ACTIVE',
      'THRUSTER_2X: CALIBRATED [READY]',
      'RF_TELEMETRY LINK: ONLINE'
    ];
    let bootTimers = [];
    function runBootSequence() {
      const el = $('#rnBoot');
      if (!el) return;
      bootTimers.forEach(clearTimeout);
      bootTimers = [];
      if (noMotion()) {
        el.innerHTML = BOOT_LINES.map(l => `<div>&gt; ${l}</div>`).join('');
        return;
      }
      el.innerHTML = '';
      BOOT_LINES.forEach((line, idx) => {
        bootTimers.push(setTimeout(() => {
          const row = document.createElement('div');
          row.textContent = '> ' + line;
          el.appendChild(row);
        }, idx * 140));
      });
    }

    const hudCache = {};
    let pgBarW = E.pgBar ? E.pgBar.clientWidth : 0;
    const measurePgBar = () => { if (E.pgBar) pgBarW = E.pgBar.clientWidth; };
    if (E.pgBar) {
      if (window.ResizeObserver) new ResizeObserver(measurePgBar).observe(E.pgBar);
      else addEventListener('resize', measurePgBar);
    }
    let pgTarget = 0, pgSmooth = 0, pgWritten = -1, pgThumbOn = false, pgLastLv = -1;
    let spdScaleWritten = -1, shieldNodes = [], boostNodes = [];

    function updateHud(data, force) {
      const { score, rt, lv, sp, shield, maxShield, superSt, superCd, rechargeSec } = data;
      if (force || score !== hudCache.s) {
        hudCache.s = score;
        if (E.sc) E.sc.textContent = String(score).padStart(5, '0');
      }

      const rawFrac = Math.max(0, Math.min(1, (rt % CONFIG.world.LVSEC) / CONFIG.world.LVSEC));
      if (force || lv !== pgLastLv || rawFrac < pgTarget - 0.5) {
        pgLastLv = lv;
        pgTarget = rawFrac;
        pgSmooth = rawFrac;
      } else {
        pgTarget = rawFrac;
        pgSmooth += (pgTarget - pgSmooth) * 0.35;
        if (Math.abs(pgTarget - pgSmooth) < 0.0004) pgSmooth = pgTarget;
      }
      const quant = Math.round(pgSmooth * 2000) / 2000;
      if (force || Math.abs(quant - pgWritten) >= 0.0005) {
        pgWritten = quant;
        if (E.pg) E.pg.style.transform = `scaleX(${quant.toFixed(4)})`;
        if (E.pgThumb) {
          if (pgBarW <= 0) measurePgBar();
          const thumbMax = Math.max(0, pgBarW - 5);
          const tx = quant * thumbMax;
          E.pgThumb.style.transform = `translateX(${tx.toFixed(2)}px)`;
          const showThumb = quant > 0.002;
          if (showThumb !== pgThumbOn || force) {
            pgThumbOn = showThumb;
            E.pgThumb.style.opacity = showThumb ? '1' : '0';
          }
        }
      }

      const wi = WORLDS_MOD.worldInfo(WORLDS_MOD.worldForLv(lv));
      const lnText = wi.vName ? wi.name + ' · ' + wi.vName : wi.name;
      if (force || lv !== hudCache.lv || lnText !== hudCache.ln) {
        hudCache.lv = lv; hudCache.ln = lnText;
        if (E.lv) E.lv.textContent = 'FW v' + lv;
        if (E.ln) E.ln.textContent = lnText;
      }

      const multNow = sp / CONFIG.speed.base;
      const vStr = multNow.toFixed(1) + 'x';
      if (force || vStr !== hudCache.v) {
        hudCache.v = vStr;
        if (E.spd) E.spd.textContent = vStr;
        if (E.volt) E.volt.textContent = (multNow * 3.3).toFixed(1) + 'V';
      }
      const spdFrac = Math.round(Math.max(0.05, Math.min(1, multNow / 4.0)) * 500) / 500;
      if (force || Math.abs(spdFrac - spdScaleWritten) >= 0.002) {
        spdScaleWritten = spdFrac;
        if (E.spdFill) E.spdFill.style.transform = `scaleX(${spdFrac.toFixed(3)})`;
      }

      if (force || shield !== hudCache.sh || maxShield !== hudCache.msh) {
        hudCache.sh = shield; hudCache.msh = maxShield;
        if (E.shieldCells) {
          if (shieldNodes.length !== maxShield) {
            E.shieldCells.textContent = '';
            shieldNodes = [];
            for (let i = 0; i < maxShield; i++) {
              const el = document.createElement('i');
              E.shieldCells.appendChild(el);
              shieldNodes.push(el);
            }
          }
          for (let i = 0; i < maxShield; i++) {
            const cls = i < shield ? 'rn-cell on' : 'rn-cell';
            if (shieldNodes[i].className !== cls) shieldNodes[i].className = cls;
          }
        }
      }

      const prog = superSt === 'ready' || superSt === 'active' ? 5 : Math.floor((1 - superCd / Math.max(0.05, rechargeSec)) * 5);
      if (force || prog !== hudCache.bp || superSt !== hudCache.bs) {
        hudCache.bp = prog; hudCache.bs = superSt;
        if (E.boostCells) {
          if (boostNodes.length !== 5) {
            E.boostCells.textContent = '';
            boostNodes = [];
            for (let i = 0; i < 5; i++) {
              const el = document.createElement('i');
              E.boostCells.appendChild(el);
              boostNodes.push(el);
            }
          }
          for (let i = 0; i < 5; i++) {
            const cls = i < prog ? (superSt === 'active' ? 'rn-bcell air' : 'rn-bcell on') : 'rn-bcell';
            if (boostNodes[i].className !== cls) boostNodes[i].className = cls;
          }
        }
      }
      if (force && E.bs) E.bs.textContent = best();
    }

    let tjBoostCache = -1;
    function syncBoostRing(superSt, superCd, rechargeSec, superFlash, superFlashCol) {
      const tj = $('#tj');
      if (!tj) return;
      const frac = superSt === 'ready' || superSt === 'active' ? 1 : Math.max(0, Math.min(1, 1 - superCd / Math.max(0.05, rechargeSec)));
      if (Math.abs(frac - tjBoostCache) >= 0.02 || (frac === 1 && tjBoostCache !== 1)) {
        tjBoostCache = frac;
        tj.style.setProperty('--boost', frac.toFixed(2));
      }
      const denied = superFlash > 0 && superFlashCol === '#ff4d6d';
      const stAttr = denied ? 'denied' : superSt;
      if (tj.dataset.bstate !== stAttr) {
        tj.dataset.bstate = stAttr;
        tj.dataset.bready = superSt === 'ready' ? '1' : '0';
        const lbl = $('#tjSub');
        if (lbl) {
          lbl.textContent = denied ? 'CHARGING...' : superSt === 'active' ? 'AIR BOOST ACTIVE' : superSt === 'ready' ? 'TAP: JUMP · 2x TAP: BOOST' : 'BOOST CHARGING';
        }
      }
    }

    // Leaderboard UI
    function topLine() {
      t4Render();
      podiumRender();
    }
    function t4Render() {
      const el = $('#t4'), k = $('#t4k');
      if (!el || !k) return;
      el.textContent = '';
      const stNow = callbacks.getRunState();
      const show = (stNow === 'idle' || stNow === 'over') && lbRows.length > 0;
      k.hidden = !show;
      if (!show) return;
      const me = myName ? nkey(myName) : '';
      lbRows.slice(0, 4).forEach((r, i) => {
        const li = document.createElement('li');
        if (r.key === me) li.className = 'me';
        const a = document.createElement('i'); a.textContent = i + 1;
        const n = document.createElement('span'); n.textContent = r.name;
        const b = document.createElement('b'); b.textContent = r.score;
        li.append(a, n, b);
        el.append(li);
      });
    }
    function podiumRender() {
      const box = $('#podium'), me = myName ? nkey(myName) : '';
      if (!box) return;
      const sig = JSON.stringify([lbRows.slice(0, 3), me]);
      if (box.dataset.sig === sig) return;
      box.dataset.sig = sig;
      const el = (cls, text) => { const e = document.createElement('span'); e.className = cls; if (text !== undefined) e.textContent = text; return e; };
      const cols = el('pod');
      [1, 0, 2].forEach(i => {
        const r = lbRows[i], col = el('pl p' + (i + 1) + (r && r.key === me ? ' me' : ''));
        if (i === 0) col.append(el('crown', '\u265B'));
        col.append(el('pn', r ? r.name : 'You?'), el('ps', r ? r.score : '---'), el('pb', i + 1));
        cols.append(col);
      });
      box.replaceChildren(el('ph', 'Top 3 operators'), cols, el('pc', 'Can you take the crown?'));
    }
    function renderBoard(rows) {
      lbRows = rows || [];
      if (LBL) LBL.textContent = '';
      if (LBE) LBE.textContent = '';
      topLine();
      if (!lbRows.length) { if (LBE) LBE.textContent = 'No telemetry yet. Be the first!'; return; }
      const me = myName ? nkey(myName) : '';
      lbRows.forEach((r, i) => {
        const li = document.createElement('li');
        if (i < 3) li.className = 'top';
        if (r.key === me) li.classList.add('me');
        const a = document.createElement('i'); a.textContent = i + 1;
        const n = document.createElement('span'); n.textContent = r.name;
        const b = document.createElement('b'); b.textContent = r.score;
        li.append(a, n, b);
        if (LBL) LBL.append(li);
      });
    }
    function rankLine(finalScore) {
      const me = myName ? nkey(myName) : '', el = $('#rk');
      if (!el) return;
      const above = lbRows.filter(r => r.key !== me && r.score > finalScore).sort((a, b) => a.score - b.score);
      const rank = above.length + 1;
      const sub = above.length ? 'Next up: ' + above[0].name + ' (' + above[0].score + ') \u2014 ' + (above[0].score - finalScore) + ' to go'
        : (lbRows.some(r => r.key !== me) ? 'You are #1 on the board!' : 'You set the first score!');
      el.textContent = rank <= 100 ? 'Rank #' + rank : 'Outside top 100';
      const sm = document.createElement('small'); sm.textContent = sub; el.append(sm);
    }
    function submitScore(s) {
      if (!myName || s < 1 || !window.LB) return;
      const k = nkey(myName);
      if (s <= lbBest(k)) return;
      window.LB.submit(k, myName, s).then(() => store.set('moja-runner-lb-' + k, s)).catch(() => {});
    }
    function startLB() {
      if (window.LB) window.LB.watch(renderBoard, () => { if (LBE) LBE.textContent = 'Leaderboard unavailable right now.'; });
    }
    if (window.LB) startLB(); else addEventListener('lb-ready', startLB);
    setTimeout(() => { if (!window.LB && LBE) LBE.textContent = 'Leaderboard unavailable right now.'; }, 8000);

    function nameUI(m) {
      if (NMR) NMR.style.display = 'none';
      if (WHO) WHO.style.display = (m === 'over' && myName) ? 'block' : 'none';
      if (m === 'idle' && NM) { NM.value = myName || NM.value; if (NE) NE.textContent = ''; }
      if ($('#rk')) $('#rk').textContent = '';
      topLine();
      if (m === 'over' && $('#whon')) $('#whon').textContent = myName;
    }

    function claimName() {
      if (callbacks.getRunState() === 'over') {
        if (myName) return true;
        callbacks.toIdle();
        return false;
      }
      const v = cleanName(NM ? NM.value : '');
      if (!v) {
        if (NMR) NMR.style.display = 'block';
        if (NE) NE.textContent = 'Enter operator callsign to boot';
        if (NM) NM.focus();
        return false;
      }
      myName = v; store.set('moja-runner-name', v);
      if (NE) NE.textContent = '';
      renderBoard(lbRows);
      if (NM) NM.blur();
      return true;
    }

    function countUp(el, to) {
      if (!el) return;
      if (noMotion()) { el.textContent = to; return; }
      const t0 = performance.now();
      (function f(t) {
        const k = Math.min(1, Math.max(0, (t - t0) / 800));
        el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(f);
      })(t0);
    }

    function showOv(m, info) {
      OV.ov.className = m === 'idle' ? 'ov show idle' : 'ov show';
      OV.s.innerHTML = '';
      nameUI(m);
      if (OV.c) OV.c.hidden = (m !== 'over');
      if (m === 'idle') {
        OV.k.textContent = 'SYSTEM READY';
        OV.t.textContent = 'Bhombola Online';
        OV.p.textContent = 'Tap / Space: jump · tap again in air: 2x boost';
        OV.go.textContent = 'POWER ON';
        runBootSequence();
      } else if (m === 'paused') {
        OV.k.textContent = 'STANDBY';
        OV.t.textContent = 'Circuit On Hold';
        OV.p.textContent = 'Press P or tap Resume to re-synchronize servos.';
        OV.go.textContent = 'RESUME';
      } else {
        const fell = info.cause === 'fall';
        OV.k.textContent = fell ? 'ERR_0x4B // OPEN CIRCUIT' : 'ERR_0x7F // SHORT CIRCUIT';
        OV.t.textContent = info.nb ? 'NEW HIGH SCORE!' : (fell ? 'SYSTEM FAILURE' : 'CORE OVERLOAD');
        if (OV.c) OV.c.textContent = fell ? 'Fell in circuit gap' : 'Hazard impact';
        const gp = best() - info.final;
        OV.p.textContent = `+${info.sparks} cells · ${info.statGaps} gaps · ${info.statSuper} boosts. ` +
          (info.nb ? 'Can you push the clock faster?' : gp <= best() * 0.25 ? 'Only ' + (gp + 1) + ' pts from a new best!' : 'Run diagnostics and reboot?');
        OV.s.innerHTML = `<div><span>Score</span><b>${info.final}</b></div><div><span>Best</span><b>${best()}</b></div><div><span>FW</span><b>v${info.lv}</b></div><div><span>Time</span><b>${fmt(info.rt)}</b></div>`;
        OV.go.textContent = 'REBOOT';
        rankLine(info.final);
        countUp(OV.s.querySelector('b'), info.final);
      }
      coinText();
    }

    function hideOv() {
      OV.ov.className = 'ov';
    }

    // 5-Tab Shop
    const CATS = [
      [SKINS, () => SK, s => { SK = s; callbacks.onSkinChange(); }, 'moja-runner-skin'],
      [TYRES, () => TY, s => { TY = s; }, 'moja-runner-tyre'],
      [EYES, () => EY, s => { EY = s; }, 'moja-runner-eyes'],
      [TRAILS, () => TR, s => { TR = s; }, 'moja-runner-trail']
    ];
    let tab = 0;

    function previewItem(el, item) {
      const ctx = el.getContext('2d');
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.save();
      ctx.setTransform(2, 0, 0, 2, 52 - CONFIG.world.PX * 2, 124 - CONFIG.world.G * 2);
      const pSk = tab === 0 ? item : SK;
      const pTy = tab === 1 ? item : TY;
      const pEy = tab === 2 ? item : EY;
      const pTr = tab === 3 ? item : TR;
      if (tab === 3 && item && item.id !== 'tr_none') {
        const cols = item.rb ? ['#ff4d6d', '#fbbf24', '#34d399', '#38bdf8'] : item.c || ['#34d399'];
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.85 - i * 0.12;
          ctx.beginPath(); ctx.arc(CONFIG.world.PX - 8 - i * 4.2, CONFIG.world.G - 9 + Math.sin(i) * 1.5, 3.4 - i * 0.35, 0, CONFIG.world.TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      callbacks.drawPreviewRobot(ctx, { sk: pSk, ty: pTy, ey: pEy, tr: pTr });
      ctx.restore();
    }

    function shopRender() {
      coinText();
      const box = $('#skg');
      if (!box) return;
      document.querySelectorAll('#skt button').forEach(b => b.classList.toggle('on', +b.dataset.t === tab));
      if (tab === 4) {
        box.innerHTML = UPGRADES.map(u => {
          const lvU = upg[u.id] || 0, maxed = lvU >= 5, cost = maxed ? 0 : u.costs[lvU], short = cost - wallet;
          const curStr = u.fmt(u.vals[lvU], lvU), nxtStr = maxed ? 'MAX' : u.fmt(u.vals[lvU + 1], lvU + 1);
          const pips = Array.from({ length: 5 }, (_, i) => `<i${i < lvU ? ' class="on"' : ''}></i>`).join('');
          const label = maxed ? 'MAXED' : short > 0 ? 'Need ' + short + ' more' : 'Upgrade · ' + cost;
          return `<div class="sk${maxed ? ' on' : ''}"><b>${u.n}</b><div class="upg-pips">${pips}</div><p class="upg-d">${u.desc}<br>${curStr}${maxed ? '' : ' \u2192 ' + nxtStr}</p><button type="button" class="mini" data-up="${u.id}"${maxed || short > 0 ? ' disabled' : ''}>${label}</button></div>`;
        }).join('');
        return;
      }
      const [list, current] = CATS[tab], items = [...list].sort((a, b) => a.p - b.p);
      box.innerHTML = items.map(s => {
        const have = !s.p || owned.has(s.id), on = current().id === s.id, short = s.p - wallet;
        const label = on ? 'Equipped' : have ? 'Equip' : short > 0 ? 'Need ' + short + ' more' : 'Buy · ' + s.p;
        return `<div class="sk${on ? ' on' : ''}"><canvas width="104" height="132"></canvas><b>${s.n}</b><button type="button" class="mini" data-s="${s.id}"${on || (!have && short > 0) ? ' disabled' : ''}>${label}</button></div>`;
      }).join('');
      box.querySelectorAll('canvas').forEach((el, i) => previewItem(el, items[i]));
    }

    function openShop() {
      if (callbacks.getRunState() === 'run') callbacks.pauseGame();
      saveCoins();
      shopRender();
      if (SHOP) SHOP.classList.add('open');
    }
    function closeShop() { if (SHOP) SHOP.classList.remove('open'); }
    function openBoard() {
      if (callbacks.getRunState() === 'run') callbacks.pauseGame();
      closeShop(); closeSettings();
      if (LBP) LBP.classList.add('open');
      const m = LBL && LBL.querySelector('.me');
      if (m) m.scrollIntoView({ block: 'center' });
    }
    function closeBoard() { if (LBP) LBP.classList.remove('open'); }

    function syncSettingsUI() {
      if ($('#cfgMute')) $('#cfgMute').checked = !!cfg.muted;
      if ($('#cfgSfx')) $('#cfgSfx').value = Math.round(cfg.sfxVol * 100);
      if ($('#cfgMusic')) $('#cfgMusic').value = Math.round(cfg.musicVol * 100);
      if ($('#cfgHap')) $('#cfgHap').checked = !!cfg.haptics;
      if ($('#cfgCrt')) $('#cfgCrt').checked = !!cfg.crt;
      if ($('#cfgMotion')) $('#cfgMotion').checked = !!cfg.reducedMotion;
      if ($('#cfgGfx')) $('#cfgGfx').value = gfxMode;
    }
    function openSettings() {
      if (callbacks.getRunState() === 'run') callbacks.pauseGame();
      closeShop(); closeBoard();
      syncSettingsUI();
      if (CFG) CFG.classList.add('open');
    }
    function closeSettings() { if (CFG) CFG.classList.remove('open'); }

    // Wire events
    if ($('#skt')) $('#skt').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = +b.dataset.t; AUDIO.sfx.ui(); shopRender(); });
    if ($('#skg')) $('#skg').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      saveCoins();
      if (b.dataset.up) {
        const u = UPGRADES.find(x => x.id === b.dataset.up); if (!u) return;
        const lvU = upg[u.id] || 0; if (lvU >= 5) return;
        const cost = u.costs[lvU]; if (wallet < cost) return;
        wallet -= cost; upg[u.id] = lvU + 1;
        store.set('moja-runner-coins', wallet); saveUpg();
        AUDIO.ensureAudio(); AUDIO.sfx.buy(); AUDIO.hap([12, 20, 12], noMotion());
        b.closest('.sk').classList.add('rn-buy-pop');
        shopRender(); return;
      }
      const [list, , equip, key] = CATS[tab], s = list.find(x => x.id === b.dataset.s); if (!s) return;
      if (s.p && !owned.has(s.id)) {
        if (wallet < s.p) return;
        wallet -= s.p; owned.add(s.id);
        store.set('moja-runner-coins', wallet);
        store.set('moja-runner-skins', [...owned].filter(Boolean).join(','));
        if (tab === 3) store.set('moja-runner-trails', TRAILS.filter(t => t.p && owned.has(t.id)).map(t => t.id).join(','));
        AUDIO.ensureAudio(); AUDIO.sfx.buy(); AUDIO.hap([12, 20, 12], noMotion());
      } else {
        AUDIO.ensureAudio(); AUDIO.sfx.ui();
      }
      equip(s); store.set(key, s.id); shopRender();
    });
    ['skb', 'shopb'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener('click', e => { e.currentTarget.blur(); openShop(); }); });
    if ($('#shopx')) $('#shopx').addEventListener('click', closeShop);
    if (SHOP) SHOP.addEventListener('pointerdown', e => { if (e.target === SHOP) closeShop(); });
    if ($('#lbb')) $('#lbb').addEventListener('click', e => { openBoard(); e.target.blur(); });
    if ($('#lbx')) $('#lbx').addEventListener('click', closeBoard);
    if (LBP) LBP.addEventListener('pointerdown', e => { if (e.target === LBP) closeBoard(); });
    if ($('#podium')) $('#podium').addEventListener('click', e => { e.currentTarget.blur(); openBoard(); });
    if ($('#chg')) $('#chg').addEventListener('click', () => { callbacks.toIdle(); if (NMR) NMR.style.display = 'block'; if (NM) NM.focus(); });
    if (NM) NM.addEventListener('input', () => { if (NE) NE.textContent = ''; });

    if ($('#cfgb')) $('#cfgb').addEventListener('click', e => { e.currentTarget.blur(); openSettings(); });
    if ($('#cfgx')) $('#cfgx').addEventListener('click', closeSettings);
    if (CFG) CFG.addEventListener('pointerdown', e => { if (e.target === CFG) closeSettings(); });
    if ($('#cfgMute')) $('#cfgMute').addEventListener('change', e => { cfg.muted = e.target.checked; saveCfg(); });
    if ($('#cfgSfx')) $('#cfgSfx').addEventListener('input', e => { cfg.sfxVol = +e.target.value / 100; saveCfg(); });
    if ($('#cfgMusic')) $('#cfgMusic').addEventListener('input', e => { cfg.musicVol = +e.target.value / 100; saveCfg(); });
    if ($('#cfgHap')) $('#cfgHap').addEventListener('change', e => { cfg.haptics = e.target.checked; saveCfg(); });
    if ($('#cfgCrt')) $('#cfgCrt').addEventListener('change', e => { cfg.crt = e.target.checked; saveCfg(); });
    if ($('#cfgMotion')) $('#cfgMotion').addEventListener('change', e => { cfg.reducedMotion = e.target.checked; saveCfg(); });
    if ($('#cfgGfx')) $('#cfgGfx').addEventListener('change', e => {
      gfxMode = GFX_MODES.includes(e.target.value) ? e.target.value : 'auto';
      store.set('moja-runner-gfx', gfxMode);
      syncGfxBtn();
      callbacks.onGfxChange(gfxMode);
    });

    let tipTimer = 0;
    function showToastTip(msg, ms) {
      if (!FS_TIP) return;
      clearTimeout(tipTimer);
      FS_TIP.textContent = msg;
      FS_TIP.hidden = false;
      tipTimer = setTimeout(() => { FS_TIP.hidden = true; }, ms || 3200);
    }

    const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const getFsEl = () => document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement || null;
    const isPseudoFs = () => document.documentElement.classList.contains('rn-pseudo-fs');
    const isAnyFs = () => !!(getFsEl() || isPseudoFs());
    const hasNativeFs = () => {
      const en = document.fullscreenEnabled !== undefined ? document.fullscreenEnabled : document.webkitFullscreenEnabled;
      if (en === false) return false;
      return !!(FS_TARGET.requestFullscreen || FS_TARGET.webkitRequestFullscreen || FS_TARGET.msRequestFullscreen);
    };

    function syncFsState() {
      const active = isAnyFs();
      document.documentElement.classList.toggle('rn-fs-active', active);
      if (FS) FS.textContent = active ? 'Exit' : 'Full';
      if (!getFsEl() && isIOS()) { /* orientation unlocked only on real exit */ }
      if (!getFsEl()) {
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
      }
      measurePgBar();
      if (callbacks.onFullscreenChange) callbacks.onFullscreenChange(active);
    }

    function enterPseudoFs(fromError) {
      document.documentElement.classList.add('rn-pseudo-fs');
      syncFsState();
      if (isIOS() && !window.navigator.standalone && !sessionStorage.getItem('rn-ios-fstip')) {
        try { sessionStorage.setItem('rn-ios-fstip', '1'); } catch (e) {}
        showToastTip('Tip: Add to Home Screen for true full screen', 4200);
      } else if (fromError) {
        showToastTip('Full-view mode enabled (browser blocked native fullscreen)', 2600);
      }
    }

    function exitFullscreen() {
      if (callbacks.onFullscreenBefore) callbacks.onFullscreenBefore();
      document.documentElement.classList.remove('rn-pseudo-fs');
      const fsEl = getFsEl();
      if (fsEl) {
        const ex = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
        if (ex) {
          try { Promise.resolve(ex.call(document)).catch(() => {}); } catch (e) {}
        }
      }
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
      syncFsState();
    }

    function toggleFullscreen() {
      if (FS) FS.blur();
      if (isAnyFs()) {
        exitFullscreen();
        return;
      }
      if (callbacks.onFullscreenBefore) callbacks.onFullscreenBefore();
      if (hasNativeFs()) {
        const req = FS_TARGET.requestFullscreen || FS_TARGET.webkitRequestFullscreen || FS_TARGET.msRequestFullscreen;
        let p;
        try {
          p = FS_TARGET.requestFullscreen ? FS_TARGET.requestFullscreen({ navigationUI: 'hide' }) : req.call(FS_TARGET);
        } catch (err) {
          try { p = req.call(FS_TARGET); } catch (err2) { enterPseudoFs(true); return; }
        }
        Promise.resolve(p).then(() => {
          syncFsState();
          if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
            try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) {}
          }
        }).catch(() => {
          enterPseudoFs(true);
        });
      } else {
        enterPseudoFs(false);
      }
    }

    if (FS) {
      FS.hidden = false;
      FS.addEventListener('click', toggleFullscreen);
      ['fullscreenchange', 'webkitfullscreenchange', 'msfullscreenchange'].forEach(ev => {
        document.addEventListener(ev, () => {
          if (!getFsEl() && isPseudoFs()) document.documentElement.classList.remove('rn-pseudo-fs');
          syncFsState();
        });
      });
    }

    // Wake lock helper
    let wakeSentinel = null;
    async function requestWakeLock() {
      if (!navigator.wakeLock || wakeSentinel) return;
      try { wakeSentinel = await navigator.wakeLock.request('screen'); wakeSentinel.addEventListener('release', () => { wakeSentinel = null; }); } catch (e) {}
    }
    function releaseWakeLock() {
      if (wakeSentinel) { try { wakeSentinel.release(); } catch (e) {} wakeSentinel = null; }
    }

    // Cramped portrait helper hint
    function updateOrientHint(viewW, viewH) {
      const hint = $('#rnOrientHint');
      if (!hint) return;
      const cramped = viewW < 375 && viewH > viewW && !sessionStorage.getItem('rn-ohide');
      hint.hidden = !cramped;
    }
    if ($('#rnOrientClose')) $('#rnOrientClose').addEventListener('click', () => {
      try { sessionStorage.setItem('rn-ohide', '1'); } catch (e) {}
      if ($('#rnOrientHint')) $('#rnOrientHint').hidden = true;
    });

    saveCfg();
    syncGfxBtn();
    coinText();

    return {
      store,
      cfg,
      saveCfg,
      noMotion,
      upg,
      getSK: () => SK,
      getTY: () => TY,
      getEY: () => EY,
      getTR: () => TR,
      getWallet: () => wallet,
      addCoins(amt) {
        wallet += amt;
        unsaved += amt;
        if (unsaved >= 10) saveCoins();
        coinText();
      },
      saveCoins,
      getGfxMode: () => gfxMode,
      cycleGfx() {
        const i = (GFX_MODES.indexOf(gfxMode) + 1) % GFX_MODES.length;
        gfxMode = GFX_MODES[i];
        store.set('moja-runner-gfx', gfxMode);
        syncGfxBtn();
        return gfxMode;
      },
      minQlv: () => gfxMode === 'high' ? 0 : gfxMode === 'med' ? 1 : gfxMode === 'low' ? 2 : 0,
      rechargeSec: () => UPGRADES[0].vals[upg.r],
      magnetRad: () => UPGRADES[1].vals[upg.m],
      maxShieldCharges: () => UPGRADES[2].vals[upg.s],
      batteryBonusChance: () => [0, 0.03, 0.06, 0.06, 0.10, 0.10][upg.s],
      comboKeepPct: () => UPGRADES[3].vals[upg.c] / 100,
      luckyCoinChance: () => UPGRADES[4].vals[upg.l] / 100,
      getTutSuper: () => tutSuper,
      incTutSuper() { if (tutSuper < 3) { tutSuper++; store.set('moja-runner-tut', tutSuper); } },
      getTutGap: () => tutGap,
      markTutGap() { if (!tutGap) { tutGap = 1; store.set('moja-runner-tut2', '1'); } },
      best,
      submitScore,
      getLbRows: () => lbRows,
      getMyNameKey: () => myName ? nkey(myName) : '',
      claimName,
      showOv,
      hideOv,
      updateHud,
      syncBoostRing,
      isModalOpen: () => (SHOP && SHOP.classList.contains('open')) || (LBP && LBP.classList.contains('open')) || (CFG && CFG.classList.contains('open')),
      closeModals: () => { closeShop(); closeBoard(); closeSettings(); },
      openBoard,
      closeBoard,
      openShop,
      closeShop,
      requestWakeLock,
      releaseWakeLock,
      updateOrientHint,
      toggleFullscreen,
      exitFullscreen,
      isAnyFs,
      isPseudoFs,
      showToastTip,
      setMute(m) { cfg.muted = !!m; saveCfg(); }
    };
  }

  root.RN = root.RN || {};
  root.RN.UI = { createUI, SKINS, TYRES, EYES, TRAILS, UPGRADES };
})(typeof window !== 'undefined' ? window : globalThis);
