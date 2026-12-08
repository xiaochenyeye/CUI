import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';

const entry = '/@fs/' + resolve('packages/site-motion/src/transport/staged.ts').replaceAll('\\','/');

test('superseded navigation cannot consume the next target; reduced motion releases the new owner', async ({ page }) => {
  await page.route('**/__navigation__', route => route.fulfill({ contentType:'text/html', body:'<button>A</button><button>B</button><div id="target">Detail</div>' }));
  await page.goto('/__navigation__');
  const transfer = await page.evaluateHandle(async url => {
    const { createStagedParticleTransfer } = await import(url) as typeof import('../packages/site-motion/src/transport/staged');
    const [a,b] = document.querySelectorAll('button');
    const first = createStagedParticleTransfer(a);
    const second = createStagedParticleTransfer(b);
    const target = document.getElementById('target')!;
    return { first, second, staleAccepted:first.attachTarget(target), nextAccepted:second.attachTarget(target) };
  },entry);
  expect(await transfer.evaluate(async t=>[await t.first.finished,t.staleAccepted,t.nextAccepted])).toEqual(['cancelled',false,true]);
  await page.emulateMedia({ reducedMotion:'reduce' });
  expect(await transfer.evaluate(t=>t.second.finished)).toBe('cancelled');
  await expect(page.locator('#target')).toHaveCSS('opacity','1');
  await expect(page.locator('canvas[data-staged-transfer]')).toHaveCount(0);
});
