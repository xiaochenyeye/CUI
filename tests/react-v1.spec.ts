import { test, expect } from '@playwright/test';

const ready = '[data-react-gpu][data-gpu-state="ready"]';

test('existing Redux shop keeps its original stock, totals and checkout after a diagnosed fallback and retry', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.locator(ready)).toHaveCount(3);
  const first = page.getByRole('button', { name: 'Add to cart' }).first();
  await first.click();
  await expect(page.getByText('Total: $500.01')).toBeVisible();
  await page.getByRole('button', { name: '启用不支持的阴影' }).click();
  await expect(page.getByRole('status')).toContainText('UNSUPPORTED_CSS · product · box-shadow');
  await expect(page.locator('[data-gpu-state="fallback"]')).toHaveCount(4);
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.locator('[data-gpu-root]').first()).toHaveCSS('opacity', '1');
  await first.click();
  await expect(page.getByText('Total: $1000.02')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sold Out' })).toBeDisabled();
  await page.getByRole('button', { name: '恢复支持样式并重试' }).click();
  await expect(page.locator(ready)).toHaveCount(4);
  await page.getByRole('button', { name: 'Checkout' }).click();
  await expect(page.getByText('Total: $0.00')).toBeVisible();
  await expect(page.locator(ready)).toHaveCount(3);
});

test('context loss is reported once the original region is restored; other regions keep rendering', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.locator(ready)).toHaveCount(3);
  await page.locator(ready).first().locator('canvas').evaluate(el => {
    const gl = (el as HTMLCanvasElement).getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('Chromium context loss extension unavailable');
    extension.loseContext();
  });
  await expect(page.getByRole('status')).toContainText('CONTEXT_LOST');
  await expect(page.locator('[data-gpu-state="fallback"] canvas')).toHaveCount(0);
  await expect(page.locator(ready)).toHaveCount(2);
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await expect(page.getByText('Total: $500.01')).toBeVisible();
});

test('GPU shop pixels retain the frame and text of the DOM reference', async ({ page }) => {
  await page.goto('/shop.html');
  const card = page.locator(ready).first();
  await expect(card).toBeVisible();
  const gpu = await card.screenshot();
  await page.goto('/shop.html?renderer=dom');
  const native = await page.locator('.product-region').first().screenshot();
  const scores = await page.evaluate(async ([a,b]) => {
    async function pixels(raw: string) {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${raw}`)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    const [x,y] = await Promise.all([pixels(a),pixels(b)]);
    if (x.width !== y.width || x.height !== y.height) throw new Error('Layout mismatch');
    let diff = 0, gpuInk = 0, domInk = 0;
    for (let j = 0; j < x.height; j++) for (let i = 0; i < x.width; i++) {
      const k = 4 * (j * x.width + i);
      if (Math.abs(x.data[k] - y.data[k]) > 45) diff++;
      if (j > 8 && j < x.height-8 && i > 8 && i < x.width-8) {
        gpuInk += 255-x.data[k]; domInk += 255-y.data[k];
      }
    }
    return { diff: diff/(x.width*x.height), ink: gpuInk/domInk };
  },[gpu.toString('base64'),native.toString('base64')]);
  expect(scores.diff).toBeLessThan(0.05);
  expect(scores.ink).toBeGreaterThan(0.65);
  expect(scores.ink).toBeLessThan(1.35);
});
