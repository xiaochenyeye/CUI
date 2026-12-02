import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel:'chromium', args:['--enable-unsafe-swiftshader'] });
try {
  for (const kind of ['drawer','modal']) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:8001/components/${kind}-cn/`,{waitUntil:'domcontentloaded'});
    const trigger = p.getByRole('button',{name:kind==='drawer'?'打开 CUI 抽屉':'打开 CUI 弹窗'});
    await p.getByLabel('动效', { exact: true }).selectOption('full');
    await trigger.scrollIntoViewIfNeeded();
    for (let run=0;run<4;run++) {
      const sample = await trigger.evaluate((el,kind)=>new Promise(resolve=>{
        let seen=0, worst=0;
        const start=performance.now();
        // Sample after all RAF callbacks have written the frame.
        const schedule = () => requestAnimationFrame(() => setTimeout(tick, 0));
        function tick(){
          const panel=document.querySelector(kind==='drawer'?'.cui-edge-wrapper':'.cui-demo-panel');
          const root=panel?.closest(kind==='drawer'?'.ant-drawer':'.ant-modal-root');
          const mask=root?.querySelector('.ant-'+kind+'-mask');
          const motion=kind==='drawer'?panel?.firstElementChild?.getAnimations().find(a=>a.effect?.getTiming().duration===360):document.querySelector('[data-particle-transition]');
          if(mask && motion){
            const t=kind==='drawer'?Number(motion.currentTime)/360:Number(motion.cuiProgress);
            if(t>.02 && t<.92){seen++;worst=Math.max(worst,Math.abs(Number(getComputedStyle(mask).opacity)-Math.min(1,t/.75)));}
          }else if(mask && root?.matches('.cui-edge-enter,.cui-particle-moving')) worst=Math.max(worst,Number(getComputedStyle(mask).opacity));
          if(seen>=3 || performance.now()-start>1000) resolve({seen,worst});else schedule();
        }
        el.click(); schedule();
      }),kind);
      assert.ok(sample.seen>=3 && sample.worst<.025,`${kind} ${run}: ${JSON.stringify(sample)}`);
      console.log(kind, run, sample);
      const dialog=p.getByRole('dialog',{name:kind==='drawer'?'查看详情':'CUI 共享表面'});
      if(run===0) await p.waitForFunction(()=>!document.querySelector('[data-drawer-genie],[data-particle-transition]'));
      await dialog.press('Escape'); await dialog.waitFor({state:'hidden'});
    }
    await p.close();
  }
} finally { await browser.close(); }
