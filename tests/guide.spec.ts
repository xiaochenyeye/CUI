import { expect, test } from '@playwright/test';

test('woodcut switches to endpoint-only controls when motion is disabled', async ({page}) => {
  await page.goto('/#/page/8');
  const leaf = page.locator('.bt-surface > .bp-leaf-8:visible');
  const range = leaf.locator('input[type=range]');
  const endpoint = leaf.locator('[data-shape-endpoint="1"]');
  await range.fill('62');
  await expect(leaf.locator('output')).toHaveText('62%');
  await page.getByRole('switch', {name:'CUI 动效'}).click();
  await expect(range).toBeDisabled();
  await expect(endpoint).toHaveAttribute('aria-pressed','true');
  await page.reload();
  await expect(range).toBeHidden();
  await endpoint.click();
  await expect(leaf.locator('output')).toHaveText('100%');
  await page.getByRole('switch', {name:'CUI 动效'}).click();
  await range.fill('32');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(leaf.locator('output')).toHaveText('0%');
  await expect(range).toBeHidden();
});
