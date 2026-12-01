import { expect, test } from '@playwright/test';

const path = '/compiler.html';

test('first paint keeps the DOM in layout until the compiler can render', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/src/compiler-demo.ts*', async route => { await gate; await route.continue(); });
  try {
    await page.goto(path, { waitUntil: 'commit' });
    const host = page.locator('[data-ui-host]');
    await expect(host).toHaveAttribute('data-gpu-state', 'pending');
    await expect(host.locator(':scope > *')).toHaveCount(1);
    const root = host.locator(':scope > [data-gpu-root]');
    await expect(root).toHaveCSS('opacity', '0');
    expect((await root.boundingBox())!.height).toBeGreaterThan(100);
  } finally { release(); }
  await expect(page.locator('[data-ui-host]')).toHaveAttribute('data-gpu-state', 'ready', { timeout: 15000 });
});

test('ready paints the card background and decoded SVG pixels', async ({ page }) => {
  await page.goto(path);
  const host = page.locator('[data-ui-host]');
  const canvas = host.locator(':scope > canvas');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready', { timeout: 15000 });
  await expect(host.locator('[data-gpu-root]')).toHaveCSS('opacity', '0');
  await expect(canvas).toHaveCSS('pointer-events', 'none');
  expect(await canvas.boundingBox()).toEqual(await host.boundingBox());
  const screenshot = await canvas.screenshot();
  const colors = await page.evaluate(async data => {
    const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const copy = document.createElement('canvas');
    copy.width = bitmap.width;
    copy.height = bitmap.height;
    const ctx = copy.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const sample = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
    return [sample(20, 20), sample(44, 44), sample(52, 76)];
  }, screenshot.toString('base64'));
  expect(colors).toEqual([[244, 247, 235], [193, 231, 153], [36, 50, 43]]);

});

test('price reconciliation, resize, idle rendering and duplicate fallback', async ({ page }) => {
  await page.goto(path);
  const host = page.locator('[data-ui-host]');
  const canvas = host.locator(':scope > canvas');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready', { timeout: 15000 });
  const priceNode = await page.evaluateHandle(() => window.compilerDemo!.getNode('price'));
  const created = await page.evaluate(() => window.compilerDemo!.stats.created);
  await page.getByRole('button', { name: '更改价格' }).click();
  await expect.poll(() => page.evaluate(() => window.compilerDemo!.getNode('price')?.text)).toBe('¥96.00');
  expect(await page.evaluate(original => window.compilerDemo!.getNode('price') === original, priceNode)).toBe(true);
  expect(await page.evaluate(() => window.compilerDemo!.stats.created)).toBe(created);
  await priceNode.dispose();

  const width = await canvas.evaluate(el => (el as HTMLCanvasElement).width);
  await page.getByRole('button', { name: '紧凑尺寸' }).click();
  await expect.poll(() => canvas.evaluate(el => (el as HTMLCanvasElement).width)).toBeLessThan(width);
  await expect.poll(() => page.evaluate(() => window.compilerDemo!.getNode('product')?.layout.width)).toBeCloseTo((await host.boundingBox())!.width, 0);
  await page.evaluate(async () => {
    const before = window.compilerDemo!.stats.renders;
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
    if (window.compilerDemo!.stats.renders !== before) throw new Error('Idle scene rendered additional frames');
  });
  await expect(page.getByRole('button', { name: '测试重复标识回退' })).toHaveCount(0);
  await host.locator('[data-motion-id="price"]').evaluate(element => {
    element.setAttribute('data-motion-id', 'title');
  });
  await expect(host).toHaveAttribute('data-gpu-state', 'fallback');
  await expect(host).toHaveAttribute('data-gpu-reason', /duplicate|重复/i);
  await expect(host.locator('[data-gpu-root]')).toHaveCSS('opacity', '1');
  await expect(canvas).toBeHidden();
  await expect(host.getByText('¥96.00')).toBeVisible();
});

test('price motion binds to the marked node and respects reduced motion', async ({ page }) => {
  await page.goto(path);
  const button = page.getByRole('button', { name: '播放价格淡入' });
  await expect(button).toBeEnabled();
  const sample = () => button.evaluate(async element => {
    const region = window.compilerDemo!;
    const priceNode = region.getNode('price')!;
    const titleNode = region.getNode('title')!;
    (element as HTMLButtonElement).click();
    const start = priceNode.opacity;
    const frames: number[] = [];
    for (let i = 0; i < 60 && priceNode.opacity !== 1; i++) {
      await new Promise(requestAnimationFrame);
      frames.push(priceNode.opacity);
    }
    return { start, frames, end: priceNode.opacity, title: titleNode.opacity };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const normal = await sample();
  expect(normal.start).toBe(0);
  expect(normal.frames.some(opacity => opacity > 0 && opacity < 1)).toBe(true);
  expect(normal.end).toBe(1);
  expect(normal.title).toBe(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await sample()).toEqual({ start: 1, frames: [], end: 1, title: 1 });
});

test('clicking the cover opens compiled details and Escape returns focus', async ({ page }) => {
  await page.goto(path);
  const host = page.locator('#host');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  const trigger = page.getByRole('button', { name: '查看商品详情' });
  await trigger.click();
  await expect.poll(() => page.evaluate(() => window.compilerDemo?.getNode('edition')?.text)).toContain('青柠绿');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  await expect(page.getByRole('button', { name: '返回商品卡片' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect.poll(() => page.evaluate(() => Boolean(window.compilerDemo?.getNode('details')))).toBe(false);
});

test('shared title moves on its retained node and settles after an interrupted open', async ({ page }) => {
  await page.goto(path);
  await expect(page.locator('#host')).toHaveAttribute('data-gpu-state', 'ready');
  const title = await page.evaluateHandle(() => window.compilerDemo!.getNode('title')!);
  const initialOffset = await page.locator('#open-product').evaluate(button => {
    (button as HTMLButtonElement).click();
    return window.compilerDemo!.getNode('title')!.transform.x;
  });
  expect(Math.abs(initialOffset)).toBeGreaterThan(5);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.compilerDemo!.getNode('title')!.transform.x)).toBe(0);
  expect(await page.evaluate(original => original === window.compilerDemo!.getNode('title'), title)).toBe(true);
  await expect(page.locator('#open-product')).toBeFocused();
  await expect(page.locator('#host')).toHaveAttribute('data-gpu-state', 'ready');
  await title.dispose();
});

test('unavailable WebGL restores the readable DOM and price controls', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(original, {
      apply(target, canvas, args) {
        return /webgl/.test(args[0]) ? null : Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto(path);
  const host = page.locator('[data-ui-host]');
  await expect(host).toHaveAttribute('data-gpu-state', 'fallback');
  await expect(host).toHaveAttribute('data-gpu-reason', /.+/);
  await expect(host.locator('[data-gpu-root]')).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: '更改价格' }).click();
  await expect(host.getByText('¥96.00')).toBeVisible();
});

test('module entry failure restores the original card', async ({ page }) => {
  await page.route('**/src/compiler-demo.ts*', route => route.abort());
  await page.goto(path);
  await expect(page.locator('[data-ui-host]')).toHaveAttribute('data-gpu-state', 'fallback');
  await expect(page.locator('[data-gpu-root]')).toHaveCSS('opacity', '1');
  await expect(page.getByRole('status')).toContainText('加载编译器入口失败');
});

test('stalled module restores the original card at the startup deadline', async ({ page }) => {
  await page.clock.install();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/src/compiler-demo.ts*', async route => { await gate; await route.abort(); });
  try {
    await page.goto(path, { waitUntil: 'commit' });
    const host = page.locator('[data-ui-host]');
    await expect(host).toHaveAttribute('data-gpu-state', 'pending');
    await page.clock.fastForward(11000);
    await expect(host).toHaveAttribute('data-gpu-state', 'fallback');
    await expect(host.locator('[data-gpu-root]')).toHaveCSS('opacity', '1');
    await expect(page.getByRole('status')).toContainText('超时');
  } finally { release(); }
});

test.describe('progressive HTML', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });
  test('product and price remain readable without JavaScript', async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('[data-gpu-root]')).toHaveCSS('opacity', '1');
    await expect(page.getByRole('heading', { name: 'Motion Specimen' })).toBeVisible();
    await expect(page.getByText('¥128.00')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
