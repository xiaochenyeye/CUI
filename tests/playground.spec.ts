import { expect, test } from '@playwright/test';

test('WebGL2 scene, events, shared IR gate, lifecycle, resize and backend probe', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#canvas-size')).toContainText('×');
  await expect(page.locator('#validation')).toContainText('VALID');
  const canvas = page.locator('#engine-canvas');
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

test('GPU buttons activate with pointer and keyboard, skip disabled and pin transaction source', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/'); await expect(page.locator('#canvas-size')).toContainText('×');
  const canvas = page.locator('#engine-canvas'); const box = (await canvas.boundingBox())!;
  const panel = Math.min(540, box.width - 48); const left = Math.max(24, (box.width - panel) / 2);
  const x = box.x + left + 26; const y = box.y + Math.max(120, box.height * .27) + 220;
  await page.mouse.click(x + 60, y + 24);
  await expect(page.locator('#transaction-status')).toContainText('已固定来源：create-button');
  await page.mouse.click(x + 220, y + 24);
  await expect(page.locator('#transaction-status')).toContainText('等待目标绑定');
  await page.getByRole('button', { name: 'Enable disabled button' }).click();
  await canvas.scrollIntoViewIfNeeded();
  const updated = (await canvas.boundingBox())!;
  await page.mouse.click(updated.x + left + 26 + 220, updated.y + Math.max(120, updated.height * .27) + 244);
  await expect(page.locator('#transaction-status')).toContainText('最新激活：disabled-button');
  await expect(page.locator('#transaction-status')).toContainText('已固定事务仍是 create-button');
  await page.getByRole('button', { name: 'Consume transaction' }).click();
  await expect(page.locator('#transaction-status')).toContainText('已消费一次：create-button → surface');
  await expect(page.getByRole('button', { name: 'Consume transaction' })).toBeDisabled();
  await canvas.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#transaction-status')).toContainText('已固定来源：create-button');
  await page.keyboard.press('Tab'); await expect(canvas).toHaveAttribute('aria-label', 'Secondary action');
  await page.keyboard.press('Space'); await expect(page.locator('#transaction-status')).toContainText('最新激活：disabled-button');
  await page.keyboard.press('Tab'); await expect(canvas).not.toBeFocused();
  expect(errors).toEqual([]);
});

test('API and JSON share motion playback, controls and validation', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/'); await expect(page.locator('#canvas-size')).toContainText('×');
  const state = page.locator('#motion-state');
  await page.getByRole('button', { name: 'Play API', exact: true }).click();
  await page.getByRole('button', { name: 'Pause motion', exact: true }).click();
  await expect(state).toHaveAttribute('data-status', 'paused');
  const seek = page.locator('#motion-seek');
  await seek.evaluate(input => { (input as HTMLInputElement).value = '50'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(state).toHaveAttribute('data-x', '60.000');
  await expect(state).toContainText('API');
  await page.getByRole('button', { name: 'Play JSON', exact: true }).click();
  await page.getByRole('button', { name: 'Pause motion', exact: true }).click();
  await seek.evaluate(input => { (input as HTMLInputElement).value = '50'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(state).toHaveAttribute('data-x', '60.000');
  await expect(state).toContainText('JSON');
  await page.getByRole('button', { name: 'Reverse motion', exact: true }).click();
  await page.getByRole('button', { name: 'Finish motion', exact: true }).click();
  await expect(state).toHaveAttribute('data-x', '0.000');
  await page.getByRole('button', { name: 'Cancel motion', exact: true }).click();
  await expect(state).toHaveAttribute('data-status', 'cancelled');
  for (const value of ['spring', 'bezier', 'steps', 'sequence', 'parallel']) {
    await page.locator('#motion-easing').selectOption(value);
    await page.getByRole('button', { name: 'Play JSON', exact: true }).click();
    await page.getByRole('button', { name: 'Finish motion', exact: true }).click();
    await expect(state).toHaveAttribute('data-x', '120.000');
  }
  await page.locator('#motion-json').fill('{"schemaVersion":"unknown"}');
  await page.getByRole('button', { name: 'Play JSON', exact: true }).click();
  await expect(page.locator('#motion-note')).toContainText('已拒绝');
  expect(errors).toEqual([]);
});

test('reduced motion playback completes immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/');
  await page.getByRole('button', { name: 'Play API', exact: true }).click();
  await expect(page.locator('#motion-state')).toHaveAttribute('data-status', 'finished');
  await expect(page.locator('#motion-state')).toHaveAttribute('data-x', '120.000');
});

test('Morph button/dialog and card/page share one surface with reverse, resize and cleanup', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/'); const state = page.locator('#morph-state'); await expect(state).toHaveAttribute('data-state', 'ready');
  await page.getByRole('button', { name: 'Button → Dialog', exact: true }).click();
  await page.locator('#morph-pause').click();
  await page.locator('#morph-seek').evaluate(input => { (input as HTMLInputElement).value = '50'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(state).toHaveAttribute('data-state', 'opening');
  const middle = Number(await state.getAttribute('data-width')); expect(middle).toBeGreaterThan(160); expect(middle).toBeLessThan(500);
  await page.locator('#morph-stage').screenshot({ path: 'docs/morph-midpoint.png' });
  await page.locator('#morph-finish').click(); await expect(state).toHaveAttribute('data-state', 'open');
  await page.locator('#morph-stage').screenshot({ path: 'docs/morph-dialog.png' });
  await page.locator('#morph-close').click(); await page.locator('#morph-finish').click();
  await expect(state).toHaveAttribute('data-state', 'closed'); await expect(state).toHaveAttribute('data-layer-count', '0');
  const morphCanvas = page.locator('#morph-canvas'); await morphCanvas.scrollIntoViewIfNeeded();
  const morphBox = (await morphCanvas.boundingBox())!;
  await page.mouse.click(morphBox.x + Math.max(240, morphBox.width - 310) + 40, morphBox.y + 100);
  await page.locator('#morph-pause').click();
  await page.locator('#morph-seek').evaluate(input => { (input as HTMLInputElement).value = '35'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.setViewportSize({ width: 900, height: 1000 });
  await page.locator('#morph-finish').click(); await expect(state).toHaveAttribute('data-state', 'open');
  await expect(state).toHaveAttribute('data-source', 'morph-card');
  await page.locator('#morph-close').click(); await page.locator('#morph-reverse').click(); await page.locator('#morph-finish').click();
  await expect(state).toHaveAttribute('data-state', 'open');
  await page.locator('#morph-cancel').click(); await expect(state).toHaveAttribute('data-state', 'cancelled');
  await expect(state).toHaveAttribute('data-layer-count', '0');
  expect(errors).toEqual([]);
});

test('Morph reduced motion performs immediate handoff', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/');
  await page.getByRole('button', { name: 'Button → Dialog', exact: true }).click();
  await expect(page.locator('#morph-state')).toHaveAttribute('data-state', 'open');
  await page.locator('#morph-close').click(); await expect(page.locator('#morph-state')).toHaveAttribute('data-state', 'closed');
});

test('DPR 3 is capped at 2 and local image resource is requested', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 }, deviceScaleFactor: 3 });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('#dpr')).toHaveText('2.00×');
  await expect.poll(() => page.locator('#engine-canvas').evaluate(c => (c as HTMLCanvasElement).width / c.getBoundingClientRect().width)).toBeCloseTo(2, 1);
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/specimen.svg')))).toBe(true);
  await context.close();
});


test('Preset registration, canonical JSON roundtrip and explicit migration guard', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); await page.goto('/');
  const status = page.locator('.phase5 #phase5-asset-status');
  await page.locator('.phase5 #phase5-asset-name').fill('phase5-fade'); await page.locator('.phase5').getByRole('button', { name: 'Register current IR' }).click();
  await expect(status).toContainText('Registered phase5-fade'); await expect(page.locator('.phase5 #phase5-asset-list button').filter({ hasText: 'phase5-fade · phase5-fade' })).toBeVisible();
  await page.locator('.phase5').getByRole('button', { name: 'Export selected' }).click(); await expect(page.locator('.phase5 #phase5-asset-json')).toHaveValue(/"id": "square-move"/);
  await page.locator('.phase5').getByRole('button', { name: 'Import JSON' }).click(); await expect(status).toContainText('Imported square-move · 1.1');
  await expect(page.locator('.phase5 #phase5-asset-migration')).toContainText('No migration');
  await page.getByRole('button', { name: 'Play selected preset' }).click(); await expect(page.locator('#motion-note')).toContainText('Preset square-move');
  const ir10 = { schemaVersion: '1.0', id: 'migrate-demo', name: 'Legacy fade', metadata: { source: 'ai' }, defaults: { duration: 300, easing: { type: 'linear' } }, targets: [{ id: 't', selector: { type: 'componentId', value: 'square' } }], timeline: [{ id: 'x', targetId: 't', property: 'opacity', keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }] };
  await page.locator('.phase5 #phase5-asset-json').fill(JSON.stringify(ir10));
  await page.locator('.phase5').getByRole('button', { name: 'Import JSON' }).click(); await expect(status).toContainText('Imported migrate-demo · 1.0'); await expect(page.locator('.phase5 #phase5-asset-migration')).toContainText('No migration');
  await page.locator('.phase5 #phase5-asset-json').fill(JSON.stringify(ir10)); await page.locator('.phase5 #phase5-asset-migrate').check();
  await page.locator('.phase5').getByRole('button', { name: 'Import JSON' }).click(); await expect(status).toContainText('Imported migrate-demo · 1.1');
  await expect(page.locator('.phase5 #phase5-asset-migration')).toContainText('ir-migrated-from-1.0');
  const exportedMigration = JSON.parse(await page.locator('.phase5 #phase5-asset-json').inputValue()) as { metadata: { source: string; tags: string[] } };
  expect(exportedMigration.metadata.source).toBe('ai'); expect(exportedMigration.metadata.tags).toContain('ir-migrated-from-1.0');
  expect(errors).toEqual([]);
});

test('Capability preflight shows renderer support and rejects unsafe JSON without playing', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); await page.goto('/');
  await expect(page.locator('.phase3 #renderer-capability-summary')).toContainText('pixi.js');
  await expect(page.locator('.phase3 #motion-capability-report')).toContainText('deferred to runtime');
  await page.locator('#motion-json').fill('{"schemaVersion":"1.1"}');
  await page.getByRole('button', { name: 'Play JSON', exact: true }).click();
  await expect(page.locator('#motion-note')).toContainText('已拒绝');
  await expect(page.locator('.phase3 #motion-capability-report')).toContainText('Incompatible');
  expect(errors).toEqual([]);
});
