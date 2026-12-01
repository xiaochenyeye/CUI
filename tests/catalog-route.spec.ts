import { expect, test } from '@playwright/test';

const list = '/catalog.html';
const nikon = `${list}?product=nikon-f3`;
const firstResource = '**/catalog/details/nikon-f3.json';

test('direct detail URL survives refresh and returns to the catalog', async ({ page }) => {
  await page.goto(nikon);
  const host = page.locator('#catalog-host');
  await expect(host).toHaveAttribute('data-product', 'nikon-f3');
  await page.reload();
  await expect(host).toHaveAttribute('data-product', 'nikon-f3');
  await page.locator('#catalog-back').click();
  await expect(page).toHaveURL(/\/catalog\.html$/);
  await expect(host).toHaveAttribute('data-view', 'list');
});

test('a late request cannot replace the second selection; back and forward restore views', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(firstResource, async route => { await gate; await route.abort().catch(() => {}); });
  try {
    await page.goto(list);
    const cards = page.locator('#catalog-actions button');
    await cards.nth(0).click();
    await expect(page.locator('#detail-message')).toContainText('Nikon');
    await cards.nth(1).click();
    await expect(page.locator('#catalog-host')).toHaveAttribute('data-product', 'helios');
    release();
    await page.goBack();
    await expect(page.locator('#catalog-host')).toHaveAttribute('data-view', 'list');
    await expect(cards.nth(1)).toBeFocused();
    await page.goForward();
    await expect(page.locator('#catalog-host')).toHaveAttribute('data-product', 'helios');
    await expect(page.locator('#detail-retry')).toBeHidden();
  } finally { release(); }
});

test('a mobile list restores its scroll position after detail navigation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await page.goto(list);
  const trigger = page.locator('#catalog-actions button').last();
  await trigger.scrollIntoViewIfNeeded();
  const previous = await page.evaluate(() => window.scrollY);
  expect(previous).toBeGreaterThan(0);
  await trigger.click();
  await expect(page.locator('#catalog-host')).toHaveAttribute('data-view', 'detail');
  await page.goBack();
  await expect(trigger).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(previous, 0);
});

test('failed detail can be retried on its URL and an unknown id has a way back', async ({ page }) => {
  await page.route(firstResource, route => route.fulfill({ status: 503, body: 'Unavailable' }), { times: 1 });
  await page.goto(nikon);
  const retry = page.locator('#detail-retry');
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.locator('#catalog-host')).toHaveAttribute('data-product', 'nikon-f3');
  await expect(page).toHaveURL(/product=nikon-f3$/);
  await page.goto(`${list}?product=missing`);
  await expect(page.locator('#detail-message')).toContainText('未找到');
  await page.locator('#catalog-back').click();
  await expect(page).toHaveURL(/\/catalog\.html$/);
});
