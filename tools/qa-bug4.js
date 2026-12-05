'use strict';
const path = require('path');
const { chromium } = require(path.join(process.env.TEMP, 'pw-runner-qa', 'node_modules', 'playwright-core'));

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ART_DIR = 'C:\\Users\\johnc\\.gemini\\antigravity\\brain\\364cd0da-ad36-4798-ada5-148280553c1e\\scratch';
const URL = 'http://127.0.0.1:8765/runner.html?debug=1&seed=1337';

(async () => {
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required']
  });

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('appCheck') && !m.text().includes('403')) errs.push('console: ' + m.text()); });

  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);

  // Start game with user gesture so WebAudio unlocks immediately
  await page.click('#go', { force: true });
  await page.waitForTimeout(80);
  if (await page.locator('#nm').isVisible().catch(() => false)) {
    await page.fill('#nm', 'AudioQA');
    await page.click('#go', { force: true });
  }
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__RN_DEBUG.setBot(true));

  // 1) OfflineAudioContext deterministic bar render verification
  const offlineRes = await page.evaluate(() => window.__RN_DEBUG.renderOfflineAudio(4, 2));
  console.log('OFFLINE_AUDIO:', JSON.stringify(offlineRes));

  // Capture screenshot showing ?debug=1 live audio telemetry overlay
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(ART_DIR, 'qa-bug4-telemetry.png') });

  // 2) Stress test: pause/resume 50x, reboot 20x, worlds 0-9 & V, tab hide/show 10x, mute 20x, fullscreen 10x, resize
  console.log('Running Audio stress tests...');
  for (let i = 0; i < 50; i++) {
    await page.keyboard.press('p');
    await page.keyboard.press('p');
  }
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(String(i % 10));
    await page.keyboard.press('v');
  }
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('m');
  }
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('f');
    await page.waitForTimeout(40);
  }
  // Exit fullscreen if odd
  await page.evaluate(() => {
    if (document.documentElement.classList.contains('rn-fs-active')) {
      document.getElementById('fs').click();
    }
  });
  for (let i = 0; i < 10; i++) {
    await page.evaluate(hid => {
      Object.defineProperty(document, 'hidden', { value: hid, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, true);
    await page.waitForTimeout(20);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.click('#go', { force: true }).catch(() => {});
  }
  // 20 rapid reboots via game over + click reboot or direct over trigger
  for (let i = 0; i < 20; i++) {
    await page.evaluate(idx => {
      // Simulate clean reboot restart path
      window.RN.AUDIO.music.fadeOutGameOver();
      window.RN.AUDIO.music.start(idx % 10, 1 + (idx % 4) * 0.4, true);
    }, i);
  }
  // Viewport resize/rotate stress
  for (const [w, h] of [[844, 390], [390, 844], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(60);
  }

  // Ensure running & unmuted & bot ON for 3-minute 4x CPU soak!
  await page.evaluate(() => {
    window.RN.AUDIO.ensureAudio();
    window.RN.AUDIO.setState({ muted: false });
    if (window.__RN_DEBUG.getState().st === 'paused') document.getElementById('go').click();
    window.__RN_DEBUG.setBot(true);
    window.__RN_DEBUG.resetAudioStats();
  });
  await page.waitForTimeout(400);
  const postStressDbg = await page.evaluate(() => window.__RN_DEBUG.getAudioDebug());
  console.log('POST_STRESS:', JSON.stringify({ ...postStressDbg, recentEvents: undefined }));

  // 3) 3-minute (180s) soak under 4x CPU throttle sampling every 2s
  console.log('Starting 3-minute (180s) 4x CPU audio soak test...');
  const client = await ctx.newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  let maxSchedSeen = 0;
  let lastEventsSeen = 0;
  for (let t = 0; t < 180; t += 2) {
    await page.waitForTimeout(2000);
    const snap = await page.evaluate(() => {
      const s = window.__RN_DEBUG.getState();
      if (s.st === 'over') {
        const go = document.getElementById('go');
        if (go) go.click();
      } else if (s.st === 'paused') {
        const go = document.getElementById('go');
        if (go) go.click();
      }
      const d = window.__RN_DEBUG.getAudioDebug();
      return {
        st: s.st,
        ctxState: d.ctxState,
        sched: d.activeSchedulers,
        voices: d.liveVoices,
        lat: d.lastLatenessMs,
        p95: d.p95LatenessMs,
        skp: d.skippedSteps,
        dup: d.duplicateSteps,
        past: d.pastNotes,
        errMs: d.maxGridErrMs,
        bbs: d.barBeatStep,
        bpm: d.bpm
      };
    });
    if (snap.sched > maxSchedSeen) maxSchedSeen = snap.sched;
    if (t % 30 === 0 || t === 178) {
      console.log(`  t=${t}s`, JSON.stringify(snap));
    }
  }

  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await client.detach();

  const finalAudio = await page.evaluate(() => window.__RN_DEBUG.getAudioDebug());
  await ctx.close();
  await browser.close();

  console.log('FINAL_AUDIO:', JSON.stringify({ ...finalAudio, recentEvents: finalAudio.recentEvents.slice(0, 6) }));
  console.log('MAX_SCHEDULERS_SEEN:', maxSchedSeen, 'ERRORS:', errs);

  const pass = errs.length === 0 &&
    offlineRes.supported &&
    offlineRes.maxErrMs === 0 &&
    offlineRes.audioPeak > 0.01 &&
    maxSchedSeen <= 1 &&
    finalAudio.activeSchedulers <= 1 &&
    finalAudio.ctxState === 'running' &&
    finalAudio.p95LatenessMs < 15 &&
    finalAudio.duplicateSteps === 0 &&
    finalAudio.pastNotes === 0 &&
    finalAudio.maxGridErrMs < 2;

  console.log('BUG4_PASS:', pass);
  process.exit(pass ? 0 : 1);
})();
