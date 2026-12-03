// Run from workspace root: node packages/site-motion/src/smoke.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { chromium } from '@playwright/test';
const here=(path)=>fileURLToPath(new URL(path,import.meta.url));
const result=await build({configFile:false,logLevel:'error',build:{write:false,lib:{entry:here('./index.ts'),formats:['iife'],name:'SiteMotion'}}});
const browser=await chromium.launch({executablePath:chromium.executablePath()});
try {
  const page=await browser.newPage({viewport:{width:375,height:680},deviceScaleFactor:2});
  await page.setContent('<style>body{background:#fff}main{background:#123;color:white;width:300px;height:160px}button{margin:10px}</style><main><h1>Old material</h1><button>Click</button></main>');
  await page.addScriptTag({content:(Array.isArray(result)?result[0]:result).output[0].code});
  const counts=await page.evaluate(()=>{
    const region=document.querySelector('main'), title=region.querySelector('h1'),button=region.querySelector('button');
    const m=SiteMotion.createSiteMotion();window.change=(mode)=>m.change(region,()=>{title.textContent=mode},mode);
    // Replay one real particle call on a cleared 3×3 probe at the same device transform.
    const fill=CanvasRenderingContext2D.prototype.fillRect;let pixels=0;
    CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
      if(!pixels && this.canvas.isConnected && w===1 && h===1){
        const tr=this.getTransform();if(tr.isIdentity && Number.isInteger(x)&&Number.isInteger(y)){
          const probe=document.createElement('canvas');probe.width=probe.height=3;const gc=probe.getContext('2d');gc.setTransform(tr);gc.fillStyle=this.fillStyle;gc.globalAlpha=this.globalAlpha;
          fill.call(gc,1+x-Math.floor(x),1+y-Math.floor(y),w,h);pixels=gc.getImageData(0,0,3,3).data.filter((v,i)=>i%4===3&&v>0).length;
        }
      }
      return fill.call(this,x,y,w,h);
    };
    button.focus();window.change('assemble');window.change('scatter');const c=document.querySelector('[data-site-motion]');
    const r=button.getBoundingClientRect();
    return [pixels,document.querySelectorAll('canvas').length,c.dataset.siteMotion,Number(c.dataset.particles)>0,c.width===600,c.height===320,document.activeElement===button,document.elementFromPoint(r.x+2,r.y+2)===button];
  });
  assert.deepEqual(counts,[1,1,'scatter',true,true,true,true,true]);
  await page.waitForSelector('canvas',{state:'detached'});
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.deepEqual(await page.evaluate(()=>{
    let created=0,measured=0;const docCreate=document.createElement.bind(document),r=document.querySelector('main');
    const rect=r.getBoundingClientRect.bind(r);r.getBoundingClientRect=()=>{++measured;return rect()};document.createElement=(...args)=>{if(args[0]==='canvas')++created;return docCreate(...args)};
    window.change('assemble');return [created,measured,r.querySelector('h1').textContent];
  }),[0,0,'assemble']);
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.deepEqual(await page.evaluate(()=>{
    window.change('scatter');const policy=window[Symbol.for('cui.enabled.v1')];const active=Boolean(document.querySelector('canvas'));policy.set(false);
    let calls=0;const el=document.querySelector('main');el.getBoundingClientRect=()=>{calls++;throw Error('unexpected geometry')};const create=document.createElement.bind(document);document.createElement=(tag)=>{if(tag==='canvas')calls++;return create(tag)};
    window.change('assemble');return [active,document.querySelectorAll('canvas').length,calls,el.querySelector('h1').textContent];
  }),[true,0,0,'assemble']);
  console.log('PASS: DPR 2, both modes, supersession, cleanup, pointer/focus, zero work in reduced/disabled modes');
} finally {await browser.close();}
