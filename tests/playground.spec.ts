import { expect, test } from '@playwright/test';

test('WebGL2 scene, events, shared IR gate, lifecycle, resize and backend probe', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#canvas-size')).toContainText('×');
  await expect(page.locator('#validation')).toContainText('VALID');
  const canvas = page.locator('canvas');
  await expect.poll(() => canvas.evaluate(c => (c as HTMLCanvasElement).width)).toBeGreaterThan(100);
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height * .27 + 100);
  await expect(page.locator('#selection strong')).toHaveText('surface');
  await page.getByRole('button', { name: 'Select surface' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#selection strong')).toHaveText('Awaiting input');
  await page.getByRole('button', { name: 'Pause engine' }).click();
  await expect(page.getByRole('button', { name: 'Resume engine' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume engine' }).click();
  await page.locator('#preset').selectOption('invalid');
  await expect(page.locator('#validation')).toContainText('REJECTED');
  await page.locator('#preset').selectOption('fade');
  await expect(page.locator('#validation')).toContainText('VALID');
  await page.getByRole('button', { name: 'Probe WebGPU' }).click();
  await expect(page.locator('#probe')).toHaveText(/WebGPU (available|unavailable)/);
  console.log('Backend probe:', await page.locator('#probe').textContent());
  await page.locator('#toast').evaluate(element => element.classList.remove('visible'));
  await page.screenshot({ path: 'docs/playground-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect.poll(() => canvas.evaluate(c => (c as HTMLCanvasElement).width)).toBeLessThan(400);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'docs/playground-mobile.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('DPR 3 is capped at 2 and local image resource is requested', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 }, deviceScaleFactor: 3 });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('#dpr')).toHaveText('2.00×');
  await expect.poll(() => page.locator('canvas').evaluate(c => (c as HTMLCanvasElement).width / c.getBoundingClientRect().width)).toBeCloseTo(2, 1);
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/specimen.svg')))).toBe(true);
  await context.close();
});
