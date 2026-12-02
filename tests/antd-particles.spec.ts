import { expect, test, type Page } from '@playwright/test';

// Exercise the public prop on the existing consumer without changing its shipped example.
async function fixture(page: Page, recipe = '{ timing: { openMs: 1600, closeMs: 600 } }') {
  await page.route('**/src/antd-demo.tsx*', async route => {
    const response = await route.fetch();
    const original = await response.text();
    const body = original.replace(/motionTriggerRef:\s*trigger/, `motionRecipe: ${recipe}, motionTriggerRef: trigger`);
    expect(body).not.toBe(original);
    const fixtureBody = body.replace(/([^;\n]*document\.getElementById\("app"\)\))\.render/, 'const root = $1; window.addEventListener("particle-unmount", () => root.unmount()); root.render');
    expect(fixtureBody).not.toBe(body);
    await route.fulfill({ response, body: fixtureBody });
  });
  await page.goto('/antd-modal.html');
  return page.getByRole('button', { name: '打开弹窗' });
}

test('particle prop hands paint to the real dialog and reverses on Escape', async ({ page }) => {
  const trigger = await fixture(page);
  const layer = page.locator('canvas[data-particle-transition]');
  await trigger.click();
  await expect(layer).toBeVisible();
  await expect(trigger).toHaveCSS('opacity', '0');
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'open');
  await expect(layer).toHaveCount(0);
  await expect(page.getByRole('dialog').locator('.ant-modal-content')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveCSS('opacity', '1');
  await trigger.click();
  await expect(layer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'closed');
  await expect(layer).toHaveCount(0);
  await expect(trigger).toHaveCSS('opacity', '1');
});

test('unmount during flight destroys the proxy and restores the source', async ({ page }) => {
  const trigger = await fixture(page);
  const handle = await trigger.elementHandle();
  await trigger.click();
  await expect(page.locator('canvas[data-particle-transition]')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('particle-unmount')));
  await expect(page.locator('canvas[data-particle-transition]')).toHaveCount(0);
  expect(await handle!.evaluate(button => button.hasAttribute('data-gpu-particle-source'))).toBe(false);
});

for (const scenario of ['reduced', 'invalid', 'no-gpu'] as const) {
  test(`${scenario} keeps native content and dismiss usable`, async ({ page }) => {
    if (scenario === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
    if (scenario === 'no-gpu') await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
        apply(target, self, args) { return String(args[0]).includes('webgl') ? null : Reflect.apply(target, self, args); },
      });
    });
    const trigger = await fixture(page, scenario === 'invalid' ? '{ unknown: 123 }' : '{}');
    await trigger.click();
    await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'open');
    await expect(page.getByRole('dialog')).toContainText('Basic Modal');
    await expect(page.locator('canvas[data-particle-transition]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(trigger).toHaveCSS('opacity', '1');
  });
}
