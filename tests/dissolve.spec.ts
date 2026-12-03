import { expect, test } from '@playwright/test';

// Record real GL commands issued by the scroll effect; a CPU canvas with the same DOM markers fails this check.
test('scroll draws single-element dissolve on WebGL and releases it when disabled', async ({page})=>{
  await page.addInitScript(()=>{
    const calls: number[]=[];
    Object.assign(window,{dissolveDraws:calls});
    const original=WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays=function(mode, first, count){
      if((this.canvas as HTMLCanvasElement).dataset.scrollParticles) calls.push(mode);
      return original.call(this,mode,first,count);
    };
  });
  await page.goto('/');
  await page.evaluate(()=>scrollTo(0,400));
  await expect(page.locator('canvas[data-scroll-particles]')).toHaveCount(2);
  await page.evaluate(()=>scrollBy(0,22));
  await expect.poll(()=>page.evaluate(()=>Reflect.get(window,'dissolveDraws').includes(0))).toBe(true);
  await page.getByRole('switch',{name:'CUI 动效'}).click();
  await expect(page.locator('canvas[data-scroll-particles]')).toHaveCount(0);
});
