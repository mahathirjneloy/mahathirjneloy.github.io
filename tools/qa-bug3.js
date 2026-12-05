'use strict';
const path = require('path');
const { chromium } = require(path.join(process.env.TEMP, 'pw-runner-qa', 'node_modules', 'playwright-core'));

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ART_DIR = 'C:\\Users\\johnc\\.gemini\\antigravity\\brain\\364cd0da-ad36-4798-ada5-148280553c1e\\scratch';
const URL = 'http://127.0.0.1:8765/runner.html?debug=1&seed=1337';

(async () => {
  const browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true, args: ['--disable-gpu-sandbox'] });
  const results = {};

  // 1) Native Fullscreen on 1280x720 Desktop (click #fs -> fullscreenElement -> Esc -> F key -> 20s run)
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(450);

    await page.click('#go', { force: true });
    await page.waitForTimeout(80);
    if (await page.locator('#nm').isVisible().catch(() => false)) {
      await page.fill('#nm', 'FsHero');
      await page.click('#go', { force: true });
    }
    await page.waitForTimeout(250);
    await page.evaluate(() => window.__RN_DEBUG.setBot(true));

    const pre = await page.evaluate(() => {
      const c = document.getElementById('c').getBoundingClientRect();
      return { cw: Math.round(c.width), ch: Math.round(c.height), btn: document.getElementById('fs').textContent };
    });

    // Click Full with real gesture
    await page.click('#fs');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(ART_DIR, 'qa-fs-desktop.png') });
    const inFs = await page.evaluate(() => {
      const fsEl = document.fullscreenElement;
      const cv = document.getElementById('c').getBoundingClientRect();
      const root = document.getElementById('gameRoot').getBoundingClientRect();
      const st = window.__RN_DEBUG.getState();
      return {
        fsId: fsEl ? fsEl.id : null,
        btn: document.getElementById('fs').textContent,
        rootW: Math.round(root.width), rootH: Math.round(root.height),
        cvW: Math.round(cv.width), cvH: Math.round(cv.height),
        runSt: st.st
      };
    });

    // Open Shop inside fullscreen to verify modals remain visible inside #gameRoot top-layer
    await page.click('#skb');
    await page.waitForTimeout(150);
    const shopVis = await page.evaluate(() => {
      const s = document.getElementById('shop').getBoundingClientRect();
      return s.width > 100 && s.height > 100;
    });
    await page.click('#shopx');
    await page.waitForTimeout(150);

    // Run 20s in fullscreen mode!
    await page.waitForTimeout(20000);
    const after20s = await page.evaluate(() => window.__RN_DEBUG.getState());

    // Esc exits native fullscreen and returns label to "Full" and restores canvas size
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const afterEsc = await page.evaluate(() => {
      const c = document.getElementById('c').getBoundingClientRect();
      return {
        fsEl: document.fullscreenElement,
        btn: document.getElementById('fs').textContent,
        cw: Math.round(c.width), ch: Math.round(c.height),
        st: window.__RN_DEBUG.getState().st
      };
    });

    // Press F key on desktop to toggle fullscreen
    await page.keyboard.press('f');
    await page.waitForTimeout(250);
    const afterF = await page.evaluate(() => ({ fsId: document.fullscreenElement ? document.fullscreenElement.id : null, btn: document.getElementById('fs').textContent }));
    await page.keyboard.press('f');
    await page.waitForTimeout(200);
    const afterF2 = await page.evaluate(() => ({ fsEl: document.fullscreenElement, btn: document.getElementById('fs').textContent }));

    results.desktopNative = { errs, pre, inFs, shopVis, score20s: after20s.score, st20s: after20s.st, afterEsc, afterF, afterF2 };
    await ctx.close();
  }

  // 2) Forced Pseudo-Fullscreen on 390x844 portrait & 844x390 landscape (stub requestFullscreen = undefined)
  for (const [vw, vh, label] of [[390, 844, '390x844'], [844, 390, '844x390']]) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: true, isMobile: vw < 700, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { value: undefined, configurable: true });
      Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false, configurable: true });
    });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    await page.click('#go', { force: true });
    await page.waitForTimeout(80);
    if (await page.locator('#nm').isVisible().catch(() => false)) {
      await page.fill('#nm', 'PseudoFS');
      await page.click('#go', { force: true });
    }
    await page.evaluate(() => window.__RN_DEBUG.setBot(true));

    await page.click('#fs');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(ART_DIR, `qa-pfs-${label}.png`) });

    const inPfs = await page.evaluate(() => {
      const root = document.getElementById('gameRoot').getBoundingClientRect();
      const cv = document.getElementById('c').getBoundingClientRect();
      const tj = document.getElementById('tj').getBoundingClientRect();
      return {
        hasClass: document.documentElement.classList.contains('rn-pseudo-fs'),
        btn: document.getElementById('fs').textContent,
        rootW: Math.round(root.width), rootH: Math.round(root.height),
        cvW: Math.round(cv.width), cvH: Math.round(cv.height),
        tjVisible: tj.width > 40 && tj.height >= 48 && tj.bottom <= window.innerHeight + 1,
        st: window.__RN_DEBUG.getState().st
      };
    });

    await page.waitForTimeout(20000);
    const run20 = await page.evaluate(() => window.__RN_DEBUG.getState());

    await page.click('#fs'); // Exit pseudo-fs
    await page.waitForTimeout(250);
    const outPfs = await page.evaluate(() => ({
      hasClass: document.documentElement.classList.contains('rn-pseudo-fs'),
      btn: document.getElementById('fs').textContent
    }));

    results['pseudo_' + label] = { errs, inPfs, st20: run20.st, score20: run20.score, outPfs };
    await ctx.close();
  }

  console.log(JSON.stringify(results, null, 2));
  await browser.close();

  const ok = results.desktopNative.errs.length === 0 &&
    results.desktopNative.inFs.fsId === 'gameRoot' &&
    results.desktopNative.inFs.rootW === 1280 && results.desktopNative.inFs.rootH === 720 &&
    results.desktopNative.inFs.cvW > 1200 && results.desktopNative.shopVis &&
    results.desktopNative.afterEsc.fsEl === null && results.desktopNative.afterEsc.btn === 'Full' &&
    results.desktopNative.afterF.fsId === 'gameRoot' && results.desktopNative.afterF2.fsEl === null &&
    results['pseudo_390x844'].inPfs.hasClass && results['pseudo_390x844'].inPfs.tjVisible &&
    results['pseudo_844x390'].inPfs.hasClass && results['pseudo_844x390'].inPfs.tjVisible &&
    !results['pseudo_390x844'].outPfs.hasClass && !results['pseudo_844x390'].outPfs.hasClass;
  process.exit(ok ? 0 : 1);
})();
