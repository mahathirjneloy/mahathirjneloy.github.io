/**
 * tools/qa-baseline.js
 * Captures baseline screenshots, console errors, and frame timing metrics on runner.original.html
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(process.env.TEMP, 'pw-runner-qa', 'node_modules', 'playwright-core'));

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ART_DIR = 'C:\\Users\\johnc\\.gemini\\antigravity\\brain\\364cd0da-ad36-4798-ada5-148280553c1e\\scratch';
fs.mkdirSync(ART_DIR, { recursive: true });

(async () => {
  console.log('Launching Edge...');
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--disable-gpu-sandbox']
  });

  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();

  page.on('pageerror', err => errors.push('pageerror: ' + err.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push('console.error: ' + msg.text());
  });

  console.log('Navigating...');
  await page.goto('http://127.0.0.1:8765/runner.original.html?debug=1', { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(900);
  console.log('Taking desktop idle screenshot...');
  await page.screenshot({ path: path.join(ART_DIR, 'baseline-desktop-idle.png'), timeout: 10000 });

  console.log('Starting run...');
  await page.click('#go', { force: true });
  await page.waitForTimeout(150);
  if (await page.locator('#nm').isVisible().catch(() => false)) {
    await page.fill('#nm', 'Tester');
    await page.click('#go', { force: true });
  }
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyB'); // enable debug auto-bot
  await page.waitForTimeout(1500);
  console.log('Taking desktop run screenshot...');
  await page.screenshot({ path: path.join(ART_DIR, 'baseline-desktop-run.png'), timeout: 10000 });

  const measurePerf = async (label, cpuRate) => {
    console.log('Measuring perf:', label);
    const client = await context.newCDPSession(page);
    if (cpuRate > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
    const stats = await page.evaluate(() => new Promise(resolve => {
      const times = [];
      let prev = performance.now();
      let n = 0;
      const tStart = prev;
      function step(now) {
        times.push(now - prev);
        prev = now;
        n++;
        if (n >= 120 || now - tStart > 4500) {
          times.sort((a, b) => a - b);
          const avg = times.reduce((a, b) => a + b, 0) / times.length;
          const p95 = times[Math.floor(times.length * 0.95)];
          resolve({ frames: times.length, avgMs: Number(avg.toFixed(2)), p95Ms: Number(p95.toFixed(2)), avgFps: Number((1000 / avg).toFixed(1)), p95Fps: Number((1000 / p95).toFixed(1)) });
        } else requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }));
    if (cpuRate > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await client.detach();
    return { label, ...stats };
  };

  const perf1x = await measurePerf('baseline-1x', 1);
  const perf4x = await measurePerf('baseline-4x', 4);

  console.log('Capturing mobile idle...');
  const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const mobPage = await mobCtx.newPage();
  mobPage.on('pageerror', err => errors.push('mob pageerror: ' + err.message));
  await mobPage.goto('http://127.0.0.1:8765/runner.original.html?debug=1', { waitUntil: 'domcontentloaded', timeout: 15000 });
  await mobPage.waitForTimeout(900);
  await mobPage.screenshot({ path: path.join(ART_DIR, 'baseline-mobile-idle.png'), timeout: 10000 });

  console.log('BASELINE_PERF:', JSON.stringify([perf1x, perf4x]));
  console.log('BASELINE_ERRORS:', JSON.stringify(errors));

  await browser.close();
  process.exit(0);
})();
