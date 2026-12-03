import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const b=await chromium.launch({channel:'chromium',args:['--enable-unsafe-swiftshader']});
try {
  const ctx=await b.newContext({viewport:{width:1200,height:860}});
  await ctx.addInitScript(()=>{
    window.cuiGlRequests=0;
    HTMLCanvasElement.prototype.getContext=new Proxy(HTMLCanvasElement.prototype.getContext,{
      apply(fn,self,args){if(String(args[0]).includes('webgl'))window.cuiGlRequests++;return Reflect.apply(fn,self,args);}
    });
  });
  const p=await ctx.newPage(), other=await ctx.newPage();
  const url='http://127.0.0.1:8001/cui-lab/';await other.goto(url);await p.goto(url);await p.bringToFront();
  const toggle=p.getByRole('switch',{name:'CUI 总开关'}), second=other.getByRole('switch');
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.getByText('打开电视信号').click();await p.getByText('深夜放映室').waitFor();
  await toggle.click();await p.getByText('深夜放映室').waitFor();
  await p.reload();assert.equal(await toggle.getAttribute('aria-checked'),'false');
  await p.getByRole('button',{name:'打开 CUI 抽屉'}).click();await p.getByRole('dialog',{name:'查看详情'}).press('Escape');
  await p.getByRole('button',{name:'打开 CUI 弹窗'}).click();await p.getByRole('dialog',{name:'CUI 共享表面'}).press('Escape');
  assert.equal(await p.evaluate(()=>window.cuiGlRequests),0);
  assert.equal(await p.locator('[data-drawer-genie],[data-particle-transition],[data-popover-genie]').count(),0);
  await toggle.click();await p.getByRole('button',{name:'打开 CUI 弹窗'}).click();await p.locator('[data-particle-transition]').waitFor({state:'attached'});
  await second.evaluate(el=>el.click());await p.waitForFunction(()=>!document.querySelector('[data-particle-transition]')&&document.querySelector('[role=switch]')?.getAttribute('aria-checked')==='false');
  await p.getByRole('dialog',{name:'CUI 共享表面'}).getByRole('button',{name:/取\s*消/}).click();
  await p.getByRole('dialog',{name:'CUI 共享表面'}).waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);console.log('Native open/close, persisted choice, zero WebGL requests off, cross-tab disable during active particles, business dismiss passed.');
} finally {await b.close();}
