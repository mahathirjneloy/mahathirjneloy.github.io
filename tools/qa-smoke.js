'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require(path.join(process.env.TEMP, 'pw-runner-qa', 'node_modules', 'playwright-core'));
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ART_DIR = 'C:\\Users\\johnc\\.gemini\\antigravity\\brain\\364cd0da-ad36-4798-ada5-148280553c1e\\scratch';

(async () => {
  const browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true, args: ['--disable-gpu-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.text().includes('appCheck/recaptcha') && !m.text().includes('403')) errs.push('CONSOLE: ' + m.text());
  });

  await page.goto('http://127.0.0.1:8765/runner.html?debug=1&seed=4242', { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(ART_DIR, 'smoke-idle.png') });

  // Start game
  await page.click('#go', { force: true });
  await page.waitForTimeout(100);
  if (await page.locator('#nm').isVisible().catch(() => false)) {
    await page.fill('#nm', 'SparkQA');
    await page.click('#go', { force: true });
  }
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.__RN_DEBUG.setBot(true); window.__RN_DEBUG.setTelemetry(true); window.__RN_DEBUG.setHitbox(true); });
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(ART_DIR, 'smoke-run.png') });

  const state = await page.evaluate(() => window.__RN_DEBUG.getState());
  console.log('SMOKE_STATE:', JSON.stringify(state));
  console.log('SMOKE_ERRORS:', JSON.stringify(errs));

  await browser.close();
  process.exit(errs.length ? 1 : 0);
})();
