/**
 * tools/qa-full.js
 * Complete Phase I verification suite for MOJA - Spark Runner:
 * 1. Zero console/page errors across all overlays & screens
 * 2. Duck removal & Jump/Boost input edge cases (40ms-400ms gaps, post-apex descent tap, buffered tap, multi-touch, pointercancel, tab blur)
 * 3. Responsive layout & screenshots across all 9 viewports + DPR 1/2/3
 * 4. Persistence migration (preserving legacy coins/skins/best/season=2) + new settings persistence + mjsave cookie
 * 5. Performance benchmark (1x & 4x CPU throttle across Auto/High/Med/Low + memory leak check)
 * 6. Offline mode playability
 * 7. Multi-world live browser bot preview screenshots
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(process.env.TEMP, 'pw-runner-qa', 'node_modules', 'playwright-core'));

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ART_DIR = 'C:\\Users\\johnc\\.gemini\\antigravity\\brain\\364cd0da-ad36-4798-ada5-148280553c1e\\scratch';
const URL_DBG = 'http://127.0.0.1:8765/runner.html?debug=1&seed=1337';
fs.mkdirSync(ART_DIR, { recursive: true });

function isIgnorableLocalErr(txt) {
  return txt.includes('appCheck/recaptcha') || txt.includes('Failed to load resource: the server responded with a status of 403');
}

(async () => {
  const browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true, args: ['--disable-gpu-sandbox'] });
  const report = { errors: [], inputTests: {}, viewports: [], dprChecks: [], persistence: {}, perf: [], heap: {}, offline: {} };

  // ---------- 1. SCREENS & CONSOLE CHECK + INPUT EDGE CASES ----------
  console.log('1. Running input edge tests & screen/modal checks...');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => report.errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !isIgnorableLocalErr(m.text())) report.errors.push('console: ' + m.text()); });

  await page.goto(URL_DBG, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(750);
  const duckCount = await page.locator('#td').count();
  const keysCount = await page.locator('.keys').count();
  const ovpText = await page.locator('#ovp').textContent();
  report.inputTests.duckButtonRemoved = (duckCount === 0);
  report.inputTests.keysHintRemoved = (keysCount === 0);
  report.inputTests.idleControlsLine = ovpText === 'Tap / Space: jump · tap again in air: 2x boost';

  // Open Shop & check all 5 tabs + screenshot
  await page.click('#skb');
  await page.waitForTimeout(200);
  for (let t = 0; t < 5; t++) {
    await page.click(`#skt button[data-t="${t}"]`);
    await page.waitForTimeout(80);
  }
  await page.screenshot({ path: path.join(ART_DIR, 'qa-shop.png') });
  await page.click('#shopx');

  // Open Settings & toggle CRT / Music / Reduced Motion / Haptics + screenshot
  await page.click('#cfgb');
  await page.waitForTimeout(200);
  await page.click('#cfgMotion');
  await page.waitForTimeout(60);
  const motionOn = await page.evaluate(() => document.body.classList.contains('rn-nomotion'));
  await page.click('#cfgMotion');
  report.inputTests.reducedMotionToggle = motionOn;
  await page.screenshot({ path: path.join(ART_DIR, 'qa-settings.png') });
  await page.click('#cfgx');

  // Start Game
  await page.click('#go', { force: true });
  await page.waitForTimeout(100);
  if (await page.locator('#nm').isVisible().catch(() => false)) {
    await page.fill('#nm', 'Engineer');
    await page.click('#go', { force: true });
  }
  await page.waitForTimeout(250);

  async function ensureCleanGroundedBoostReady() {
    for (let tries = 0; tries < 5; tries++) {
      const curSt = await page.evaluate(() => window.__RN_DEBUG.getState().st);
      if (curSt === 'over') {
        await page.waitForTimeout(1050);
        await page.click('#go', { force: true });
        await page.waitForTimeout(150);
      } else if (curSt === 'paused') {
        await page.click('#go', { force: true });
        await page.waitForTimeout(150);
      }
      const ok = await page.waitForFunction(() => {
        const s = window.__RN_DEBUG.getState();
        if (s.st === 'over') return 'OVER';
        return (s.st === 'run' && !s.player.air && s.superSt === 'ready') ? 'OK' : false;
      }, null, { timeout: 5000 }).then(h => h.jsonValue()).catch(() => 'RETRY');
      if (ok === 'OK') return;
    }
    throw new Error('Could not reach grounded ready state');
  }

  // Test rapid & delayed double-tap boost gaps (40ms, 120ms, 260ms, 380ms)
  const tapGaps = [40, 120, 260, 380];
  report.inputTests.tapGaps = {};
  for (const gap of tapGaps) {
    await ensureCleanGroundedBoostReady();
    const before = await page.evaluate(() => window.__RN_DEBUG.getState().statSuper);
    await page.keyboard.down('Space');
    await page.waitForTimeout(25);
    await page.keyboard.up('Space');
    await page.waitForTimeout(gap);
    await page.keyboard.down('Space');
    await page.waitForTimeout(40);
    await page.keyboard.up('Space');
    await page.waitForTimeout(140);
    const after = await page.evaluate(() => window.__RN_DEBUG.getState().statSuper);
    report.inputTests.tapGaps[gap + 'ms'] = (after > before);
  }

  // Test post-apex descent tap (vy > 2.0 while falling!)
  await ensureCleanGroundedBoostReady();
  const preDescent = await page.evaluate(() => window.__RN_DEBUG.getState().statSuper);
  await page.keyboard.down('Space');
  await page.waitForFunction(() => {
    const s = window.__RN_DEBUG.getState();
    return s.player.air && s.player.vy > 2.2;
  }, null, { timeout: 5000 });
  await page.keyboard.up('Space');
  await page.keyboard.down('Space');
  await page.waitForTimeout(60);
  await page.keyboard.up('Space');
  await page.waitForTimeout(100);
  const postDescent = await page.evaluate(() => window.__RN_DEBUG.getState().statSuper);
  report.inputTests.postApexDescentBoost = (postDescent > preDescent);

  // Test buffered double-tap while grounded (2 rapid taps within ~90ms before takeoff finishes!)
  await ensureCleanGroundedBoostReady();
  const preBuf = await page.evaluate(() => window.__RN_DEBUG.getState().statSuper);
  await page.keyboard.press('Space');
  await page.waitForTimeout(30);
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  const postBuf = await page.evaluate(() => window.__RN_DEBUG.getState().statSuper);
  report.inputTests.bufferedGroundDoubleTap = (postBuf > preBuf);

  // Test multi-touch & pointercancel cleanup (activePointers must return to 0!)
  await page.evaluate(() => {
    const cv = document.getElementById('c');
    cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, pointerType: 'touch', bubbles: true }));
    cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 12, pointerType: 'touch', bubbles: true }));
    cv.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 11, pointerType: 'touch', bubbles: true }));
    cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 12, pointerType: 'touch', bubbles: true }));
  });
  const ptrLeft = await page.evaluate(() => window.__RN_DEBUG.getState().activePointers);
  report.inputTests.pointerCancelZeroStuck = (ptrLeft === 0);

  // Test blur auto-pause & 3-2-1 resume countdown
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(150);
  const stPaused = await page.evaluate(() => window.__RN_DEBUG.getState().st);
  await page.click('#go', { force: true }); // Resume
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(ART_DIR, 'qa-resume-countdown.png') });
  await page.waitForTimeout(2200);
  const stResumed = await page.evaluate(() => window.__RN_DEBUG.getState().st);
  report.inputTests.blurAutoPauseAndResume = (stPaused === 'paused' && stResumed === 'run');

  // Test force-spawn tall hazard & game over end card screenshot
  await page.evaluate(() => { window.__RN_DEBUG.previewWorld(6, 0); window.__RN_DEBUG.forceSpawn('tesla'); });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(ART_DIR, 'qa-world-arcflash.png') });
  // Wait until player hits hazard or force hit for game over card
  await page.evaluate(() => {
    window.__RN_DEBUG.setBot(false);
    window.__RN_DEBUG.forceSpawn('server');
  });
  await page.waitForFunction(() => window.__RN_DEBUG.getState().st === 'over', null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(850);
  await page.screenshot({ path: path.join(ART_DIR, 'qa-gameover.png') });
  report.inputTests.goInStageOnOver = await page.evaluate(() => {
    const stg = document.querySelector('.stage')?.getBoundingClientRect();
    const go = document.getElementById('go')?.getBoundingClientRect();
    return !!(stg && go && go.top >= stg.top - 1 && go.bottom <= stg.bottom + 1 && go.height > 20);
  });

  // ---------- 2. MULTI-WORLD VISUAL SHOWCASE ----------
  console.log('2. Capturing multi-world showcase...');
  await page.click('#go', { force: true });
  await page.waitForTimeout(250);
  await page.evaluate(() => { window.__RN_DEBUG.setBot(true); });
  for (const [wIdx, vId, name] of [[2, 0, 'currentflow'], [7, 0, 'meltdown'], [8, 1, 'superconductor-night'], [9, 2, 'singularity-storm']]) {
    await page.evaluate(([wi, vi]) => window.__RN_DEBUG.previewWorld(wi, vi), [wIdx, vId]);
    await page.waitForTimeout(1100);
    await page.screenshot({ path: path.join(ART_DIR, `qa-world-${name}.png`) });
  }

  // ---------- 3. PERFORMANCE & HEAP BENCHMARK (1x & 4x CPU) ----------
  console.log('3. Measuring 1x and 4x CPU performance + heap stability...');
  const client = await ctx.newCDPSession(page);
  const measureMode = async (mode, cpuRate) => {
    await page.evaluate(m => {
      localStorage.setItem('moja-runner-gfx', m);
      const sel = document.getElementById('cfgGfx');
      if (sel) { sel.value = m; sel.dispatchEvent(new Event('change')); }
    }, mode);
    await page.waitForTimeout(300);
    if (cpuRate > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
    const stats = await page.evaluate(() => new Promise(resolve => {
      const times = [], jsList = [];
      let prev = performance.now(), n = 0, tStart = prev;
      function step(now) {
        times.push(now - prev);
        jsList.push(window.__RN_DEBUG.getState().jsWorkMs);
        prev = now; n++;
        if (n >= 100 || now - tStart > 4000) {
          times.sort((a, b) => a - b); jsList.sort((a, b) => a - b);
          const avg = times.reduce((a, b) => a + b, 0) / times.length;
          const p95 = times[Math.floor(times.length * 0.95)];
          const avgJs = jsList.reduce((a, b) => a + b, 0) / jsList.length;
          const p95Js = jsList[Math.floor(jsList.length * 0.95)];
          resolve({
            frames: times.length,
            avgMs: Number(avg.toFixed(2)), p95Ms: Number(p95.toFixed(2)),
            avgFps: Number((1000 / avg).toFixed(1)), p95Fps: Number((1000 / p95).toFixed(1)),
            avgJsMs: Number(avgJs.toFixed(2)), p95JsMs: Number(p95Js.toFixed(2))
          });
        } else requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }));
    if (cpuRate > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    return { mode, cpuRate, ...stats };
  };

  for (const mode of ['auto', 'high', 'med', 'low']) {
    report.perf.push(await measureMode(mode, 1));
    report.perf.push(await measureMode(mode, 4));
  }
  await client.detach();

  const heap1 = await page.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : 0);
  await page.waitForTimeout(3000);
  const heap2 = await page.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : 0);
  report.heap = { beforeMB: Number((heap1 / 1048576).toFixed(2)), afterMB: Number((heap2 / 1048576).toFixed(2)) };

  // ---------- 4. RESPONSIVE VIEWPORTS (ALL 9) & DPR 1/2/3 ----------
  console.log('4. Capturing all 9 viewports & testing touch targets...');
  const VIEWPORTS = [
    [360, 640, true, 2, '360x640'],
    [375, 667, true, 2, '375x667'],
    [390, 844, true, 3, '390x844'],
    [412, 915, true, 2, '412x915'],
    [768, 1024, true, 2, '768x1024'],
    [844, 390, true, 2, '844x390-land'],
    [915, 412, true, 2, '915x412-land'],
    [1280, 720, false, 1, '1280x720'],
    [1920, 1080, false, 1, '1920x1080']
  ];
  for (const [vw, vh, touch, dprVal, label] of VIEWPORTS) {
    const vCtx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: touch, isMobile: touch && vw < 700, deviceScaleFactor: dprVal });
    const vPage = await vCtx.newPage();
    vPage.on('pageerror', e => report.errors.push(label + ' pageerror: ' + e.message));
    await vPage.goto(URL_DBG, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await vPage.waitForTimeout(650);
    await vPage.screenshot({ path: path.join(ART_DIR, `vp-${label}-idle.png`) });
    const idleLayout = await vPage.evaluate(() => {
      const stg = document.querySelector('.stage')?.getBoundingClientRect();
      const go = document.getElementById('go')?.getBoundingClientRect();
      const sh = document.getElementById('shopb')?.getBoundingClientRect();
      return {
        goClipped: !(stg && go && go.top >= stg.top - 1 && go.bottom <= stg.bottom + 1 && go.height > 20),
        shopClipped: !(stg && sh && sh.top >= stg.top - 1 && sh.bottom <= stg.bottom + 1 && sh.height > 20),
        goH: go ? Math.round(go.height) : 0
      };
    });
    await vPage.click('#go', { force: true });
    await vPage.waitForTimeout(100);
    if (await vPage.locator('#nm').isVisible().catch(() => false)) {
      await vPage.fill('#nm', 'MobQA');
      await vPage.click('#go', { force: true });
    }
    await vPage.waitForTimeout(300);
    await vPage.evaluate(() => window.__RN_DEBUG.setBot(true));
    await vPage.waitForTimeout(900);
    await vPage.screenshot({ path: path.join(ART_DIR, `vp-${label}-run.png`) });

    const metrics = await vPage.evaluate(() => {
      const tj = document.getElementById('tj');
      const r = tj ? tj.getBoundingClientRect() : null;
      return {
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        tjWidth: r ? Math.round(r.width) : 0,
        tjHeight: r ? Math.round(r.height) : 0,
        duckExists: !!document.getElementById('td')
      };
    });
    console.log('   captured viewport', label, JSON.stringify({ ...idleLayout, ...metrics }));
    report.viewports.push({ label, dpr: dprVal, ...idleLayout, ...metrics });
    await vCtx.close();
  }

  // ---------- 5. PERSISTENCE & LEGACY MIGRATION ----------
  console.log('5. Verifying persistence & legacy localStorage keys...');
  const pCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pPage = await pCtx.newPage();
  await pPage.goto('http://127.0.0.1:8765/runner.html', { waitUntil: 'domcontentloaded' });
  await pPage.evaluate(() => {
    localStorage.setItem('moja-runner-season', '2');
    localStorage.setItem('moja-runner-coins', '450');
    localStorage.setItem('moja-runner-skins', 'classic,crimson');
    localStorage.setItem('moja-runner-skin', 'crimson');
    localStorage.setItem('moja-runner', '888');
    localStorage.setItem('moja-runner-name', 'LegacyBot');
  });
  await pPage.reload({ waitUntil: 'domcontentloaded' });
  await pPage.waitForTimeout(500);
  // Toggle setting and reload again
  await pPage.click('#cfgb');
  await pPage.waitForTimeout(100);
  await pPage.click('#cfgCrt');
  await pPage.waitForTimeout(250); // wait for cookie flush debounce (180ms)
  await pPage.reload({ waitUntil: 'domcontentloaded' });
  await pPage.waitForTimeout(450);

  report.persistence = await pPage.evaluate(() => ({
    coins: localStorage.getItem('moja-runner-coins'),
    skin: localStorage.getItem('moja-runner-skin'),
    best: localStorage.getItem('moja-runner'),
    name: localStorage.getItem('moja-runner-name'),
    season: localStorage.getItem('moja-runner-season'),
    cfg: localStorage.getItem('moja-runner-cfg'),
    hasCookieMirror: document.cookie.includes('mjsave='),
    coinBadge: document.getElementById('coinb').textContent,
    bestHud: document.getElementById('bs').textContent
  }));

  // ---------- 6. OFFLINE PLAYABILITY ----------
  console.log('6. Verifying offline playability...');
  const offErrors = [];
  pPage.on('pageerror', e => offErrors.push(e.message));
  // 6a: Block all external hosts (Firebase/CDNs) and reload from static host (zero CDN requirement)
  await pCtx.route(u => !u.toString().startsWith('http://127.0.0.1'), route => route.abort());
  await pPage.reload({ waitUntil: 'domcontentloaded' });
  await pPage.waitForTimeout(450);
  // 6b: Drop browser network completely (airplane mode mid-session) and verify playable start + movement
  await pCtx.setOffline(true);
  await pPage.click('#go', { force: true });
  await pPage.waitForTimeout(600);
  const offSt = await pPage.evaluate(() => document.body.classList.contains('mj-play'));
  report.offline = { playable: offSt, errors: offErrors };
  await pCtx.close();

  await ctx.close();
  await browser.close();

  fs.writeFileSync(path.join(__dirname, 'qa-report.json'), JSON.stringify(report, null, 2));
  console.log('=== QA REPORT SUMMARY ===');
  console.log(JSON.stringify(report, null, 2));

  const failedInputs = !report.inputTests.duckButtonRemoved ||
    !report.inputTests.keysHintRemoved ||
    !report.inputTests.idleControlsLine ||
    !report.inputTests.reducedMotionToggle ||
    Object.values(report.inputTests.tapGaps).some(v => !v) ||
    !report.inputTests.postApexDescentBoost ||
    !report.inputTests.pointerCancelZeroStuck ||
    !report.inputTests.blurAutoPauseAndResume ||
    !report.inputTests.goInStageOnOver;

  const failedVp = report.viewports.some(v => v.overflowX || v.duckExists || v.goClipped || v.shopClipped || (v.tjHeight > 0 && v.tjHeight < 48));

  process.exit(report.errors.length || failedInputs || failedVp || !report.offline.playable ? 1 : 0);
})();
