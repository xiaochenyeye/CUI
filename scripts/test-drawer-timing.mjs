import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
  await page.goto('http://127.0.0.1:8001/components/drawer-cn/#components-drawer-demo-cui-edge', { waitUntil: 'domcontentloaded' });
  const button = page.getByRole('button', { name: '打开 CUI 抽屉' });
  await page.getByLabel('动效', { exact: true }).selectOption('full');
  await button.scrollIntoViewIfNeeded();
  for (let run = 0; run < 3; run++) {
    const frames = await button.evaluate(el => new Promise((resolve, reject) => {
      const intervals = [];
      const start = performance.now();
      let first = 0, last = 0;
      const timeout = setTimeout(() => reject(Error('Drawer did not settle')), 2000);
      function sample(now) {
        if (document.querySelector('[data-drawer-genie]')) {
          if (!first) first = performance.now();
          if (last) intervals.push(now - last);
          last = now;
        } else if (last) {
          clearTimeout(timeout); resolve({ intervals, firstMs: Math.round(first - start), totalMs: Math.round(performance.now() - start) }); return;
        }
        requestAnimationFrame(sample);
      }
      el.click(); requestAnimationFrame(sample);
    }));
    assert.ok(frames.intervals.length > 0);
    console.log({ run, firstMs: frames.firstMs, totalMs: frames.totalMs, frames: frames.intervals.length, maxIntervalMs: Math.round(Math.max(...frames.intervals)) });
    const dialog = page.getByRole('dialog', { name: '查看详情' });
    await dialog.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  }
} finally { await browser.close(); }
