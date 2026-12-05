'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(process.env.TEMP, 'pw-runner-qa', 'node_modules', 'playwright-core'));

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ART_DIR = 'C:\\Users\\johnc\\.gemini\\antigravity\\brain\\364cd0da-ad36-4798-ada5-148280553c1e\\scratch';
const URL = 'http://127.0.0.1:8765/runner.html?debug=1&seed=1337';

async function sampleHud(page, durationMs, captureBurst) {
  await page.click('#go', { force: true });
  await page.waitForTimeout(80);
  if (await page.locator('#nm').isVisible().catch(() => false)) {
    await page.fill('#nm', 'HudQA');
    await page.click('#go', { force: true });
  }
  await page.evaluate(() => window.__RN_DEBUG && window.__RN_DEBUG.setBot(true));

  if (captureBurst) {
    await page.waitForTimeout(1000);
    for (let i = 1; i <= 3; i++) {
      await page.screenshot({ path: path.join(ART_DIR, `hud-burst-${i}.png`), clip: { x: 0, y: 0, width: 1280, height: 180 } });
      await page.waitForTimeout(160);
    }
  }

  return await page.evaluate(dur => new Promise(resolve => {
    const bar = document.getElementById('pgBar');
    const thumb = document.getElementById('pgThumb');
    const sc = document.getElementById('sc');
    const spd = document.getElementById('spd');
    const lv = document.getElementById('lv');
    const t0 = performance.now();

    let minBW = 1e9, maxBW = -1, minBH = 1e9, maxBH = -1, minBX = 1e9, maxBX = -1;
    let minScW = 1e9, maxScW = -1, minSpdW = 1e9, maxSpdW = -1;
    let prevLv = '', prevThumbX = -1, backwardInSameLevel = 0, resets = 0, frames = 0;

    function tick(now) {
      const br = bar.getBoundingClientRect();
      const tr = thumb.getBoundingClientRect();
      const sr = sc.getBoundingClientRect();
      const xr = spd.getBoundingClientRect();
      const curLv = lv.textContent;

      minBW = Math.min(minBW, br.width); maxBW = Math.max(maxBW, br.width);
      minBH = Math.min(minBH, br.height); maxBH = Math.max(maxBH, br.height);
      minBX = Math.min(minBX, br.left); maxBX = Math.max(maxBX, br.left);
      minScW = Math.min(minScW, sr.width); maxScW = Math.max(maxScW, sr.width);
      minSpdW = Math.min(minSpdW, xr.width); maxSpdW = Math.max(maxSpdW, xr.width);

      const tx = tr.left - br.left;
      if (prevLv && curLv !== prevLv) {
        resets++;
      } else if (prevThumbX >= 0 && tx < prevThumbX - 0.005) {
        backwardInSameLevel++;
      }
      prevLv = curLv;
      prevThumbX = tx;
      frames++;

      if (now - t0 < dur) requestAnimationFrame(tick);
      else {
        resolve({
          frames,
          resets,
          barWDelta: Number((maxBW - minBW).toFixed(5)),
          barHDelta: Number((maxBH - minBH).toFixed(5)),
          barXDelta: Number((maxBX - minBX).toFixed(5)),
          scWDelta: Number((maxScW - minScW).toFixed(5)),
          spdWDelta: Number((maxSpdW - minSpdW).toFixed(5)),
          backwardInSameLevel
        });
      }
    }
    requestAnimationFrame(tick);
  }), durationMs);
}

(async () => {
  const b = await chromium.launch({ executablePath: EDGE_PATH, headless: true, args: ['--disable-gpu-sandbox'] });

  const cases = [
    { w: 1280, h: 720, t: false, dpr: 1, zoom: 1.0, dur: 30000, label: 'desktop-1x-100%-30s', burst: true },
    { w: 1280, h: 720, t: false, dpr: 1, zoom: 1.25, dur: 4500, label: 'desktop-125%zoom' },
    { w: 360, h: 640, t: true, dpr: 2, zoom: 1.0, dur: 4500, label: 'mobile-port-dpr2' },
    { w: 360, h: 640, t: true, dpr: 3, zoom: 1.0, dur: 4500, label: 'mobile-port-dpr3' },
    { w: 844, h: 390, t: true, dpr: 2, zoom: 1.0, dur: 4500, label: 'mobile-land-dpr2' }
  ];

  let allPass = true;
  for (const cSpec of cases) {
    const ctx = await b.newContext({ viewport: { width: cSpec.w, height: cSpec.h }, hasTouch: cSpec.t, deviceScaleFactor: cSpec.dpr });
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(450);
    if (cSpec.zoom !== 1.0) {
      await page.evaluate(z => { document.body.style.zoom = String(z); }, cSpec.zoom);
      await page.waitForTimeout(200);
    }
    const res = await sampleHud(page, cSpec.dur, !!cSpec.burst);
    const pass = res.barWDelta === 0 && res.barHDelta === 0 && res.barXDelta === 0 && res.backwardInSameLevel === 0;
    if (!pass) allPass = false;
    console.log(cSpec.label, pass ? 'PASS' : 'FAIL', JSON.stringify(res));
    await ctx.close();
  }

  await b.close();
  process.exit(allPass ? 0 : 1);
})();
