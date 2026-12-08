import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const moduleUrl = `/@fs/${resolve('packages/site-motion/src/transport/staged.ts').replaceAll('\\', '/')}`;
const overlay = 'canvas[data-staged-transfer]';
const timing = { departureMs: 240, arrivalMs: 240, timeoutMs: 1600 };

async function start(page: Page, timeoutMs = timing.timeoutMs) {
  // A same-origin, otherwise empty Vite page isolates the transfer's pixels and timers.
  await page.route('**/staged-fixture.html', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <style>body{background:white} button{position:absolute;left:60px;top:90px;width:120px;height:52px;background:#3250ed;color:white;border:0} #target{left:390px;background:#07886c}</style>
    <button id="source">Transfer</button>` }));
  await page.goto('/staged-fixture.html');
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'));
  return page.evaluateHandle(async ({ url, options }) => {
    const { createStagedParticleTransfer } = await import(url) as typeof import('../packages/site-motion/src/transport/staged');
    const source = document.querySelector<HTMLButtonElement>('#source')!;
    const session = createStagedParticleTransfer(source, options);
    source.remove(); // The host unmounts before the next microtask or animation frame.
    return {
      session,
      mountTarget() {
        const target = document.createElement('button');
        target.id = 'target';
        target.textContent = 'Arrived';
        document.body.append(target);
        return session.attachTarget(target);
      },
    };
  }, { url: moduleUrl, options: { ...timing, timeoutMs } });
}

test.use({ viewport: { width: 640, height: 320 }, reducedMotion: 'no-preference' });

test('departure survives synchronous unmount and accepts a target mounted 800 ms later', async ({ page }) => {
  const transfer = await start(page);
  expect(await transfer.evaluate(t => t.session.phase)).toBe('departing');
  await expect(page.locator('#source, #target')).toHaveCount(0);
  await page.clock.runFor(96);
  await expect(page.locator(overlay)).toBeVisible();
  const painted = await page.screenshot();
  const withoutOverlay = await page.screenshot({ style: `${overlay} { visibility: hidden !important; }` });
  expect(painted.equals(withoutOverlay), 'departure must paint visible pixels after source removal').toBe(false);

  await page.clock.runFor(400);
  expect(await transfer.evaluate(t => t.session.phase)).toBe('waiting');
  const held = await page.screenshot();
  expect(held.equals(withoutOverlay)).toBe(false);
  await page.clock.runFor(304);
  expect((await page.screenshot()).equals(held)).toBe(true);
  expect(await transfer.evaluate(t => t.mountTarget())).toBe(true);
  expect((await page.screenshot()).equals(held)).toBe(true);
  await page.clock.runFor(64);
  expect(await transfer.evaluate(t => t.session.phase)).toBe('arriving');
  await page.clock.runFor(320);
  expect(await transfer.evaluate(t => t.session.finished)).toBe('finished');
  expect(await transfer.evaluate(t => t.session.phase)).toBe('finished');
  await expect(page.locator('#target')).toHaveCSS('opacity', '1');
  await expect(page.locator('#target')).toBeVisible();
  await expect(page.locator(overlay)).toHaveCount(0);
});

test('a target attached during departure completes without a second attach', async ({ page }) => {
  const transfer = await start(page);
  await page.clock.runFor(32);
  expect(await transfer.evaluate(t => t.session.phase)).toBe('departing');
  expect(await transfer.evaluate(t => t.mountTarget())).toBe(true);
  await page.clock.runFor(96);
  expect(await transfer.evaluate(t => t.session.phase)).toBe('departing');
  await page.clock.runFor(512);
  expect(await transfer.evaluate(t => t.session.finished)).toBe('finished');
  expect(await transfer.evaluate(t => t.session.phase)).toBe('finished');
  await expect(page.locator('#target')).toHaveCSS('opacity', '1');
  await expect(page.locator('#target')).toBeVisible();
  await expect(page.locator(overlay)).toHaveCount(0);
});

test('reduced motion falls back without leaving a canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const transfer = await start(page);
  expect(await transfer.evaluate(t => t.session.finished)).toBe('fallback');
  expect(await transfer.evaluate(t => t.session.phase)).toBe('fallback');
  expect(await transfer.evaluate(t => t.mountTarget())).toBe(false);
  await expect(page.locator('#target')).toHaveCSS('opacity', '1');
  await expect(page.locator(overlay)).toHaveCount(0);
});

for (const terminal of ['timeout', 'cancelled'] as const) {
  test(`${terminal} rejects a late target and leaves no overlay`, async ({ page }) => {
    const transfer = await start(page, 500);
    await page.clock.runFor(320);
    expect(await transfer.evaluate(t => t.session.phase)).toBe('waiting');
    if (terminal === 'cancelled') await transfer.evaluate(t => t.session.cancel());
    else await page.clock.runFor(800);
    expect(await transfer.evaluate(t => t.session.finished)).toBe(terminal);
    await expect(page.locator(overlay)).toHaveCount(0);
    expect(await transfer.evaluate(t => t.mountTarget())).toBe(false);
    await page.clock.runFor(800);
    expect(await transfer.evaluate(t => t.session.phase)).toBe(terminal);
    await expect(page.locator('#target')).toHaveCSS('opacity', '1');
    await expect(page.locator('#target')).toBeVisible();
    await expect(page.locator(overlay)).toHaveCount(0);
  });
}
