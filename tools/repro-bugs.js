'use strict';
const path = require('path');
const { chromium } = require(path.join(process.env.TEMP, 'pw-runner-qa', 'node_modules', 'playwright-core'));

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const URL = 'http://127.0.0.1:8765/runner.html?debug=1&seed=1337';

(async () => {
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required']
  });

  // 1) Repro Bugs 1, 2, 3, 4 on 1280x720 + 360x640 + 844x390
  for (const [vw, vh, label] of [[1280, 720, 'desktop'], [360, 640, 'mobile-port'], [844, 390, 'mobile-land']]) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: vw < 1000, deviceScaleFactor: vw < 1000 ? 2 : 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !m.text().includes('appCheck') && !m.text().includes('403')) errs.push('console: ' + m.text()); });

    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    // Check Bug 1 (.keys presence and height)
    const bug1 = await page.evaluate(() => {
      const k = document.querySelector('.keys');
      const r = k ? k.getBoundingClientRect() : null;
      return { exists: !!k, visible: !!(r && r.height > 0), rect: r ? { w: r.width, h: r.height, top: r.top } : null };
    });

    // Check Bug 3 (#fs BEFORE click & AFTER click)
    const fsPre = await page.evaluate(() => {
      const fs = document.getElementById('fs');
      const r = fs ? fs.getBoundingClientRect() : null;
      const st = fs ? getComputedStyle(fs) : null;
      const hitEl = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      return {
        fullscreenEnabled: document.fullscreenEnabled,
        hidden: fs ? fs.hidden : null,
        display: st ? st.display : null,
        rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
        hitId: hitEl ? hitEl.id : null
      };
    });

    let fsClickResult = null;
    if (fsPre.rect && fsPre.rect.w > 0) {
      await page.click('#fs', { force: false }).catch(e => { fsClickResult = { clickErr: e.message }; });
      await page.waitForTimeout(250);
      fsClickResult = await page.evaluate(() => {
        const fs = document.getElementById('fs');
        const cv = document.getElementById('c').getBoundingClientRect();
        const card = document.querySelector('.card').getBoundingClientRect();
        return {
          fsElTag: document.fullscreenElement ? document.fullscreenElement.tagName + '.' + document.fullscreenElement.className : null,
          fsBtnText: fs ? fs.textContent : null,
          winW: window.innerWidth,
          winH: window.innerHeight,
          cardRect: { w: Math.round(card.width), h: Math.round(card.height) },
          cvRect: { w: Math.round(cv.width), h: Math.round(cv.height) }
        };
      });
      if (fsClickResult.fsElTag) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
      }
    }

    // Start game + run bot to reproduce Bug 2 (progress bar jitter)
    await page.click('#go', { force: true });
    await page.waitForTimeout(100);
    if (await page.locator('#nm').isVisible().catch(() => false)) {
      await page.fill('#nm', 'Repro');
      await page.click('#go', { force: true });
    }
    await page.evaluate(() => {
      if (window.__RN_DEBUG) window.__RN_DEBUG.setBot(true);
    });

    const bug2 = await page.evaluate(() => new Promise(resolve => {
      const bar = document.querySelector('.bar');
      const pg = document.getElementById('pg');
      const lvb = document.querySelector('.lvb');
      const sc = document.getElementById('sc');
      const spd = document.getElementById('spd');
      const volt = document.getElementById('rnVolt');
      const spdf = document.getElementById('rnSpdFill');
      const barW = [], barX = [], lvbW = [], scW = [], spdW = [], pgW = [], pgRight = [];
      let frames = 0;
      function sample() {
        const br = bar.getBoundingClientRect();
        const pr = pg.getBoundingClientRect();
        const lr = lvb.getBoundingClientRect();
        const sr = sc.getBoundingClientRect();
        const xr = spd.getBoundingClientRect();
        barW.push(Number(br.width.toFixed(4)));
        barX.push(Number(br.left.toFixed(4)));
        lvbW.push(Number(lr.width.toFixed(4)));
        scW.push(Number(sr.width.toFixed(4)));
        spdW.push(Number(xr.width.toFixed(4)));
        pgW.push(Number(pr.width.toFixed(4)));
        pgRight.push(Number((pr.right - br.left).toFixed(4)));
        frames++;
        if (frames < 220) requestAnimationFrame(sample);
        else {
          const stats = arr => {
            const min = Math.min(...arr), max = Math.max(...arr);
            const changes = arr.filter((v, i) => i > 0 && Math.abs(v - arr[i - 1]) > 0.001).length;
            return { min, max, delta: Number((max - min).toFixed(4)), changes };
          };
          let backwardSteps = 0;
          for (let i = 1; i < pgRight.length; i++) {
            if (pgRight[i] < pgRight[i - 1] - 0.001) backwardSteps++;
          }
          resolve({
            frames,
            barWidth: stats(barW),
            barLeft: stats(barX),
            lvbWidth: stats(lvbW),
            scWidth: stats(scW),
            spdWidth: stats(spdW),
            pgWidthRange: { min: Math.min(...pgW), max: Math.max(...pgW) },
            backwardStepsInPgRight: backwardSteps
          });
        }
      }
      requestAnimationFrame(sample);
    }));

    // Check Bug 4 audio state
    const bug4 = await page.evaluate(() => {
      const a = window.RN && window.RN.AUDIO;
      return {
        hasDebug: !!(a && a.getDebug),
        audioState: a ? a.getState() : null
      };
    });

    console.log(`\n=== REPRO [${label} ${vw}x${vh}] ===`);
    console.log('ERRORS:', errs);
    console.log('BUG1 (.keys):', JSON.stringify(bug1));
    console.log('BUG2 (HUD jitter):', JSON.stringify(bug2));
    console.log('BUG3 (Fullscreen):', JSON.stringify({ fsPre, fsClickResult }));
    console.log('BUG4 (Audio):', JSON.stringify(bug4));

    await ctx.close();
  }

  await browser.close();
})();
