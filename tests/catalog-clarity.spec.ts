import { expect, test } from '@playwright/test';

test('GPU text remains sharp when resizing between small and desktop layouts', async ({ page }) => {
  for (const width of [760, 1920]) {
    await page.setViewportSize({ width, height: 1080 });
    for (const query of ['', '?product=nikon-f3']) {
      await page.goto(`/catalog.html${query}`);
      const host = page.locator('#catalog-host');
      await expect(host).toHaveAttribute('data-gpu-state', 'ready');
      await expect(host).toHaveAttribute('data-view', query ? 'detail' : 'list');
      const text = host.locator(query ? '.description' : '.product-title').first();
      const sizes = await host.locator('canvas').evaluate(el => ({ w: (el as HTMLCanvasElement).width, css: el.getBoundingClientRect().width, dpr: devicePixelRatio }));
      expect(sizes.w / sizes.css).toBeCloseTo(2, 1);
      const gpu = await text.screenshot();
      const dom = await text.screenshot({ style: '#catalog-host > canvas { visibility:hidden!important } #catalog-host > [data-gpu-root] { opacity:1!important }' });
      const score = await page.evaluate(async ([a,b]) => {
        async function sharpness(base64: string) {
          const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
          const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
          const ctx = c.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
          const { data } = ctx.getImageData(0, 0, c.width, c.height);
          let energy = 0, ink = 0;
          for (let y=1;y<c.height;y++) for(let x=1;x<c.width;x++) {
            const i=4*(y*c.width+x), v=data[i]; ink+=255-v;
            energy+=(v-data[i-4])**2+(v-data[i-4*c.width])**2;
          }
          return energy / Math.max(ink,1);
        }
        return await sharpness(a) / await sharpness(b);
      }, [gpu.toString('base64'),dom.toString('base64')]);
      // Compare like-for-like crops, guarding the reported desktop regression first.
      // Compact body copy wraps differently, so keep an independent regression floor.
      expect(score).toBeGreaterThan(query && width < 1000 ? 0.5 : 0.75);
    }
  }
});
