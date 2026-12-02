import { test, expect } from '@playwright/test';

test('StrictMode region updates, transitions and remounts one canvas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/react.html');
  const host = page.locator('[data-react-gpu]');
  const canvas = host.locator('canvas');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  const original = await canvas.elementHandle();
  const before = await canvas.screenshot();
  await page.getByText('切换试用时长').click();
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  await expect(host).toContainText('¥240 · 3 天');
  await page.getByRole('button', { name: '展开详情' }).click();
  await expect(host.locator('[data-motion-enter]')).toContainText('按天计费');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  expect(await canvas.evaluate((el, first) => el === first, original)).toBe(true);
  await page.getByText('卸载预览').click();
  expect(await original!.evaluate(el => el.isConnected)).toBe(false);
  await page.getByText('重新挂载').click();
  await expect(canvas).toHaveCount(1);
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  await expect(host).toContainText('¥240');
  expect(errors).toEqual([]);
});
