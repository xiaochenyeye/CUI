import { expect, test } from '@playwright/test';

test('inspector reads the active route and samples idle renders without invalidating it', async ({ page }) => {
  await page.goto('/catalog.html');
  await expect(page.locator('#catalog-host')).toHaveAttribute('data-gpu-state', 'ready');
  const panel = page.locator('#compiler-inspector');
  await panel.locator('summary').click();
  await expect(panel.locator('#inspect-metrics')).toContainText('采样密度');
  await expect(panel.locator('#inspect-markers')).toContainText('card/nikon-f3/title →');
  await panel.getByRole('button', { name: '测量 1 秒内的绘制' }).click();
  await expect(panel.locator('output')).toHaveText('采样期间新增 0 次绘制');
  await page.locator('#catalog-actions button').first().click();
  await expect(page.locator('#catalog-host')).toHaveAttribute('data-view', 'detail');
  await panel.getByRole('button', { name: '刷新快照' }).click();
  await expect(panel.locator('#inspect-markers')).toContainText('detail/nikon-f3/title →');
  await expect(panel.locator('#inspect-markers')).not.toContainText('未绑定');
});
