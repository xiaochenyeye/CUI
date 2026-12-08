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
  // The engine fixture needs a scrolling document independent of the site's book layout.
  await page.route('**/__scroll_effect__', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8">
    <button role="switch" aria-label="CUI 动效">动效</button><main style="height:400vh;background:linear-gradient(#eee,#234)">Scroll sample</main>
    <script type="module">
      import {bindParticleScroll} from '/@fs/${process.cwd().replaceAll('\\', '/')}/packages/site-motion/src/scroll.ts';
      import {setCuiEnabled} from '/@fs/${process.cwd().replaceAll('\\', '/')}/packages/core/src/cui-switch.ts';
      bindParticleScroll(null);
      const toggle = document.querySelector('button'); toggle.style.position = 'fixed';
      toggle.onclick = () => setCuiEnabled(false);
    </script>` }));
  await page.goto('/__scroll_effect__');
  await page.evaluate(()=>scrollTo(0,400));
  await expect(page.locator('canvas[data-scroll-particles]')).toHaveCount(2);
  await page.evaluate(()=>scrollBy(0,22));
  await expect.poll(()=>page.evaluate(()=>Reflect.get(window,'dissolveDraws').includes(0))).toBe(true);
  await page.getByRole('switch',{name:'CUI 动效'}).click();
  await expect(page.locator('canvas[data-scroll-particles]')).toHaveCount(0);
});
