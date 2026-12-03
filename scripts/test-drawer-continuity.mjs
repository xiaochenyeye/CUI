import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, reducedMotion: 'no-preference' });
  await page.goto('http://127.0.0.1:8001/components/drawer-cn/#components-drawer-demo-cui-edge', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('动效', { exact: true }).selectOption('full');
  const trigger = page.getByRole('button', { name: '打开 CUI 抽屉' });
  await trigger.scrollIntoViewIfNeeded();
  const failures = [];
  for (const run of ['首次打开', '关闭后重开']) {
    const rows = await trigger.evaluate(el => new Promise((resolve, reject) => {
      const frames = [];
      const start = performance.now();
      let settledFrames = 0, activeSeen = false;
      function sample(now) {
        const panel = document.querySelector('.cui-edge-wrapper');
        const surface = panel?.firstElementChild;
        if (surface) {
          const rect = surface.getBoundingClientRect();
          const wrapper = panel.getBoundingClientRect();
          const active = panel.hasAttribute('data-drawer-genie');
          activeSeen ||= active;
          const mask = panel.closest('.ant-drawer').querySelector('.cui-genie-mask');
          frames.push({ ms: now - start, active, shown: getComputedStyle(panel).visibility === 'visible' && Number(getComputedStyle(panel).opacity) > 0,
            x: rect.x, right: rect.right, width: rect.width, height: rect.height, wx: wrapper.x, ww: wrapper.width,
            opacity: Number(getComputedStyle(mask).opacity), clip: getComputedStyle(surface).clipPath });
          if (activeSeen && !active && ++settledFrames >= 22) return resolve(frames);
        }
        if (now - start > 2500) return reject(Error('完整特效未运行或未交接'));
        requestAnimationFrame(sample);
      }
      el.click(); requestAnimationFrame(sample);
    }));
    if (process.env.DRAWER_TRACE) console.table(rows.map(({clip, ...r}) => r));
    const active = rows.filter(r => r.active);
    const last = rows.at(-1);
    assert.ok(active.length >= 5 && active.some(r => r.clip.startsWith('polygon(')), `${run}: 缺少完整特效采样`);
    const visible = rows.filter(r => r.shown);
    const eps = 0.6;
    const peak = Math.max(...active.map(r => r.width));
    console.log(`${run}: ${active.length} 动画帧；峰值 ${peak.toFixed(2)}px，终值 ${last.width.toFixed(2)}px`);
    for (const [i, r] of visible.entries()) {
      const prev = visible[i - 1];
      if (Math.abs(r.wx - last.wx) > eps || Math.abs(r.ww - last.ww) > eps) failures.push(`${run}: 外层布局变化 @${r.ms.toFixed()}ms`);
      if (prev && (r.width < prev.width - eps || r.height < prev.height - eps || r.right < prev.right - eps || r.opacity < prev.opacity - .01)) failures.push(`${run}: 回退 @${r.ms.toFixed()}ms，宽度 ${prev.width.toFixed(2)}→${r.width.toFixed(2)}`);
      if (!r.active && [r.x-last.x,r.width-last.width,r.height-last.height].some(delta => Math.abs(delta) > eps)) failures.push(`${run}: 原生接管后位移 @${r.ms.toFixed()}ms`);
    }
    assert.ok(active[0].width < last.width * .5 && visible.at(-1).opacity >= .99);
    const dialog = page.getByRole('dialog', { name: '查看详情' });
    await dialog.press('Escape'); await dialog.waitFor({ state: 'hidden' });
  }
  assert.deepEqual(failures, []);
} finally { await browser.close(); }
