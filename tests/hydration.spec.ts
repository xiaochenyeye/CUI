import { test, expect } from '@playwright/test';

test('delayed hydration preserves the server node and hands off to one GPU canvas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/src/hydration-client.tsx*', async route => { await gate; await route.continue(); });
  try {
    await page.goto('/hydration.html', { waitUntil: 'commit' });
    const host = page.locator('[data-react-gpu]');
    const root = host.locator('[data-gpu-root]');
    await expect(root).toHaveCSS('opacity', '1');
    await expect(root).toContainText('¥80');
    const source = await root.elementHandle();
    await expect(host.locator('canvas')).toHaveCount(0);
    await expect(page.getByRole('button')).toBeDisabled();
    release();
    await expect(host).toHaveAttribute('data-gpu-state', 'ready');
    await expect(root).toHaveCSS('opacity', '0');
    expect(await root.evaluate((el, serverNode) => el === serverNode, source)).toBe(true);
    await expect(host.locator('canvas')).toHaveCount(1);
    await page.getByRole('button').click();
    await expect(root).toContainText('¥240');
    expect(errors).toEqual([]);
  } finally { release(); }
});

test.describe('server HTML without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('shows the price and leaves interactive controls disabled', async ({ page }) => {
    await page.goto('/hydration.html');
    const root = page.locator('[data-gpu-root]');
    await expect(root).toHaveCSS('opacity', '1');
    await expect(root).toContainText('Nikon F3 HP');
    await expect(root).toContainText('¥80');
    await expect(page.getByRole('button')).toBeDisabled();
    await expect(page.locator('canvas')).toHaveCount(0);
  });
});
