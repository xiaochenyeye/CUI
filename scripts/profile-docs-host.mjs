// Local diagnostic only: do not change the served page or enable DevTools tracing.
import { chromium } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
const browser=await chromium.launch({channel:'chromium',args:['--disable-gpu','--disable-webgl']});
const metricNames=['TaskDuration','RecalcStyleDuration','LayoutDuration'];
const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
try {
 for(const kind of (process.argv[2]?[process.argv[2]]:['drawer','modal'])) {
  const id=kind==='drawer'?'components-drawer-demo-cui-edge':'modal-demo-cui-shared';
  for(const host of ['lab','docs','docs-hidden']) {
   const page=await browser.newPage({viewport:{width:1280,height:840}});
   const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
   await page.goto(`http://127.0.0.1:8001/${host==='lab'?'cui-lab/':`components/${kind}-cn/#${id}`}`,{waitUntil:'domcontentloaded'});
   const label=kind==='drawer'?'打开 CUI 抽屉':'打开 CUI 弹窗';const btn=page.getByRole('button',{name:label,exact:true});await btn.waitFor();
   const demo=host==='lab'?page.locator('section').filter({has:btn}).first():page.locator('#'+id);
   await demo.getByRole('combobox').selectOption('full');
   let hidden=0;
   if(host==='docs-hidden') hidden=await page.evaluate(id=>{const boxes=[...document.querySelectorAll('section.code-box,div.code-box')].filter(n=>n.id!==id&&!n.contains(document.getElementById(id)));boxes.forEach(n=>n.style.setProperty('display','none','important'));return boxes.length},id);
   await btn.scrollIntoViewIfNeeded();
   const counts=await page.evaluate(()=>({nodes:document.querySelectorAll('*').length,scripts:document.scripts.length,resources:performance.getEntriesByType('resource').length}));
   const rows=[];const dialog=page.getByRole('dialog',{name:kind==='drawer'?'查看详情':'CUI 共享表面'});
   for(let i=0;i<4;i++){
    if(i===1)await delay(1600);
    const before=await metrics();
    const timing=await btn.evaluate(el=>new Promise(resolve=>{let last=performance.now(),begin=last,max=0,first=null;el.click();function sample(){const now=performance.now();max=Math.max(max,now-last);last=now;if(first===null&&document.querySelector('[data-drawer-genie],.cui-demo-panel[data-painted]'))first=Math.round(now-begin);if(now-begin<650)requestAnimationFrame(sample);else resolve({first,max:Math.round(max),window:Math.round(now-begin)})}requestAnimationFrame(sample)}));
    const after=await metrics();rows.push({...timing,...Object.fromEntries(metricNames.map(k=>[k,Math.round(1000*(after[k]-before[k]))]))});
    await dialog.waitFor();await dialog.press('Escape');await dialog.waitFor({state:'hidden'});await delay(250);
   }
   console.log(JSON.stringify({kind,host,hidden,counts,first:rows[0],warmMedian:Object.fromEntries(Object.keys(rows[0]).map(k=>[k,median(rows.slice(1).map(r=>r[k]))]))}));
   await page.close();
  }
 }
}finally{await browser.close();}
