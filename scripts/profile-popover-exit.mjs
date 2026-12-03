import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chromium',args:['--disable-gpu']});
try {
  const p=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2});
  const c=await p.context().newCDPSession(p);await c.send('Emulation.setCPUThrottlingRate',{rate:4});
  await p.goto('http://127.0.0.1:8001/components/popover-cn/#popover-demo-cui-genie',{waitUntil:'domcontentloaded'});
  const button=p.getByRole('button',{name:'悬停查看 CUI 气泡'});
  for(let run=0;run<3;run++){
    await button.hover();await p.waitForFunction(()=>document.querySelector('.cui-genie-surface') && !document.querySelector('.cui-genie-surface[data-warp]') && document.querySelector('[data-popover-genie]'));
    await p.getByRole('button',{name:'知道了'}).hover();
    const result=p.evaluate(()=>new Promise(resolve=>{
      const gaps=[];let last=0;const t=performance.now();function tick(now){
        const moving=document.querySelector('.cui-genie-surface[data-warp]');
        if(moving){if(last)gaps.push(now-last);last=now;}else if(last){resolve(gaps);return;}
        if(performance.now()-t>1800){resolve(gaps);return;}requestAnimationFrame(tick);
      }requestAnimationFrame(tick);
    }));
    await p.mouse.move(1,1);const gaps=await result;assert.ok(gaps.length>0);console.log(run+1,gaps.length,Math.round(Math.max(...gaps)));await p.getByRole('button',{name:'知道了'}).waitFor({state:'hidden'});
  }
}finally{await b.close();}
