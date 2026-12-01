import { expect, test } from '@playwright/test';

test('shared product identity survives sort, quick return and filtering', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/catalog.html');
  const host = page.locator('#catalog-host');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  const cards = page.locator('#catalog-actions button');
  expect(await cards.count()).toBeGreaterThanOrEqual(6);
  const name = (await cards.nth(1).getAttribute('aria-label'))!;
  const trigger = page.getByRole('button', { name, exact: true });
  const cardCover = await host.locator('.product-card [data-motion-shared="cover"]').nth(1).getAttribute('data-motion-id');
  await trigger.click();
  const detailCover = host.locator('.product-detail [data-motion-shared="cover"]');
  await expect(detailCover).toHaveAttribute('data-motion-id', /^detail\//);
  expect(await detailCover.getAttribute('data-motion-id')).not.toBe(cardCover);
  await expect(host).toHaveAttribute('data-view', 'detail');
  const id = await host.getAttribute('data-product');
  await page.locator('#catalog-sort').selectOption('price-desc');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(host).toHaveAttribute('data-product', id!);
  await page.locator('#catalog-search').fill('no-such-item');
  await page.locator('#catalog-back').click();
  await expect(page.locator('#catalog-search')).toBeFocused();
  await expect(cards).toHaveCount(0);
  await page.locator('#catalog-search').fill('');
  expect(await cards.count()).toBeGreaterThanOrEqual(6);
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  expect(errors).toEqual([]);
});

test('catalog works with keyboard at phone width and reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/catalog.html');
  await expect(page.locator('#catalog-host')).toHaveAttribute('data-gpu-state', 'ready');
  await page.locator('#catalog-category').selectOption({ index: 1 });
  const first = page.locator('#catalog-actions button').first();
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#catalog-back')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(first).toBeFocused();
});
