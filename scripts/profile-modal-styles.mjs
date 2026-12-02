import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const url = 'http://127.0.0.1:8001/components/modal-cn/#modal-demo-cui-shared';
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 840 }, reducedMotion: 'no-preference' });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const demo = page.locator('#modal-demo-cui-shared');
  await demo.getByRole('combobox').selectOption('full');
  await demo.locator('.cui-demo-source').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await delay(1000);
  const selectors = { open: '#modal-demo-cui-shared .cui-demo-source', close: '.cui-demo-panel .ant-modal-close' };
  const rows = { open: [], close: [] };
  console.log('Chromium', browser.version(), url);
  for (let cycle = 0; cycle <= 5; cycle++) {
    for (const action of ['open', 'close']) {
      const before = await metrics();
      const started = performance.now();
      await page.evaluate(selector => document.querySelector(selector).click(), selectors[action]);
      await delay(Math.max(0, started + 600 - performance.now()));
      const after = await metrics();
      const row = {};
      for (const key of ['Timestamp', 'RecalcStyleDuration', 'LayoutDuration', 'TaskDuration', 'RecalcStyleCount', 'LayoutCount']) {
        row[key] = +( (after[key] - before[key]) * (key.endsWith('Count') ? 1 : 1000)).toFixed(2);
      }
      if (cycle) rows[action].push(row);
      console.log(cycle, action, JSON.stringify(row));
      if (action === 'open') await page.locator('.cui-demo-panel:not([data-moving])').waitFor();
      else await page.locator('.cui-demo-panel').waitFor({ state: 'hidden' });
      assert.equal(await demo.getByRole('status').allTextContents().then(texts => texts.filter(Boolean).length), 0, 'unexpected fallback');
      await delay(350);
    }
  }
  const timings = await page.evaluate(() => Object.fromEntries(performance.getEntriesByType('measure')
    .filter(entry => entry.name.startsWith('CUI Modal / '))
    .map(entry => [entry.name, +entry.duration.toFixed(2)])));
  console.log('last CUI measurements (ms)', timings);
  for (const [action, samples] of Object.entries(rows)) {
    console.log('median', action, Object.fromEntries(Object.keys(samples[0]).map(key => [key, samples.map(s => s[key]).sort((a, b) => a - b)[2]])));
  }
} finally { await browser.close(); }
