import { expect, test } from '@playwright/test';

for (const fit of ['cover', 'contain']) {
  test(`GPU matches browser image pixels for ${fit} at two focal points`, async ({ page }) => {
    await page.goto('/compiler.html');
    const host = page.locator('#host');
    await expect(host).toHaveAttribute('data-gpu-state', 'ready');
    for (const position of ['0% 0%', '100% 100%']) {
      await host.locator('img').evaluate((img, style) => Object.assign(img.style, style), {
        width: '150px', height: '70px', objectFit: fit, objectPosition: position,
      });
      await page.evaluate(() => window.compilerDemo!.flushLayout());
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await expect(host).toHaveAttribute('data-gpu-state', 'ready');
      const gpu = await host.screenshot();
      const native = await host.screenshot({ style: '#host > canvas { visibility:hidden!important } #host > article { opacity:1!important }' });
      const mismatch = await page.evaluate(async ([a, b]) => {
        async function pixels(base64: string) {
          const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
          const bitmap = await createImageBitmap(blob);
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          return ctx.getImageData(18, 18, 162, 82).data;
        }
        const [gpu, dom] = await Promise.all([pixels(a), pixels(b)]);
        let different = 0;
        for (let i = 0; i < gpu.length; i += 4) {
          if ([0, 1, 2].some(channel => Math.abs(gpu[i + channel] - dom[i + channel]) > 20)) different++;
        }
        return different / (gpu.length / 4);
      }, [gpu.toString('base64'), native.toString('base64')]);
      expect(mismatch).toBeLessThan(0.035);
    }
  });
}
