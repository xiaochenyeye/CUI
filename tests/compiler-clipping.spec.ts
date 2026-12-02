import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const consumer = createRequire(resolve('apps/playground/package.json'));
const entry = '/@fs/' + consumer.resolve('@gpu-ui/ui-compiler').replaceAll('\\', '/');

test('nested rounded clips, scroll and mask removal match native DOM', async ({ page }) => {
  await page.route('**/__clip__', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <style>*{box-sizing:border-box}body{margin:0}#host{position:relative;width:160px;background:white}
    #host[data-gpu-state=ready] article{opacity:0}canvas{position:absolute;inset:0;width:100%!important;height:100%!important}
    article{padding:12px;height:110px;background:white}section{overflow:hidden;width:88px;height:64px;border-radius:18px;background:#148859}
    #inner{overflow:hidden;width:76px;height:44px;margin:10px 0 0 20px;border-radius:12px}#paint{width:120px;height:60px;background:#af2233}</style>
    <div id="host"><article data-gpu-root data-motion-id="root"><section data-motion-id="outer"><div id="inner" data-motion-id="inner"><div id="paint" data-motion-id="paint"></div></div></section></article></div>` }));
  await page.goto('/__clip__');
  await page.evaluate(async url => { const { mountRegion } = await import(/* @vite-ignore */ url); await mountRegion(document.querySelector('#host')); }, entry);
  const host = page.locator('#host');
  await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  async function compare() {
    await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
    const gpu = await host.screenshot();
    const dom = await host.screenshot({ style: '#host canvas{visibility:hidden!important} #host article{opacity:1!important}' });
    const mismatch = await page.evaluate(async ([a,b]) => {
      async function pixels(data: string) {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
        const ctx = c.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
        return ctx.getImageData(0, 0, c.width, c.height).data;
      }
      const [one,two] = await Promise.all([pixels(a), pixels(b)]);
      let diff = 0;
      for (let i = 0; i < one.length; i += 4) if ([0,1,2].some(k => Math.abs(one[i+k] - two[i+k]) > 35)) diff++;
      return diff / (one.length / 4);
    }, [gpu.toString('base64'), dom.toString('base64')]);
    expect(mismatch).toBeLessThan(.009);
    await expect(host).toHaveAttribute('data-gpu-state', 'ready');
  }
  await compare();
  const wrapper = page.locator('section');
  await wrapper.evaluate(el => { el.style.border = '6px solid #253dd9'; });
  await compare();
  await wrapper.evaluate(el => { el.style.background = 'transparent'; el.style.borderRadius = '0'; });
  await compare();
  await wrapper.evaluate(el => { el.style.border = 'none'; });
  await compare();
  await page.locator('section').evaluate(el => { el.scrollLeft = 8; });
  await compare();
  await page.locator('#inner').evaluate(el => { el.style.overflow = 'visible'; });
  await compare();
  await page.locator('section').evaluate(el => { el.style.overflow = 'auto'; });
  await expect(host).toHaveAttribute('data-gpu-state', 'fallback');
  await expect(host).toHaveAttribute('data-gpu-reason', /UNSUPPORTED_CSS/);
});
