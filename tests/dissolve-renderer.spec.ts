import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Load the standalone subentry into a clean Chromium page, independent of the site's scheduler.
const entry = JSON.parse(readFileSync('packages/renderer-pixi/package.json', 'utf8')).exports['./dissolve'];
const js = ts.transpileModule(readFileSync(`packages/renderer-pixi/${entry}`, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;

test('GPU dissolve preserves texture endpoints, one-pixel flights, strip orientation and deterministic seek', async ({ page }) => {
  const result = await page.evaluate(async url => {
    const { createDissolveRenderer } = await import(url) as typeof import('../packages/renderer-pixi/src/dissolve');
    const c = document.createElement('canvas');
    c.width = 96; c.height = 48;
    const renderer = createDissolveRenderer(c);
    const gl = c.getContext('webgl2')!;
    const image = new ImageData(c.width,c.height*2);
    // Only the bottom half contains material. X/Y and alpha distinguish orientation and RGBA errors.
    for (let y=0; y<c.height; y++) for (let x=20; x<76; x++) {
      image.data.set([30+x,96+y,122,180], ((y+c.height)*c.width+x)*4);
    }
    renderer.upload(image);
    const node = { effectDissolve: 0 } as import('../packages/scene/src/index').UINode;
    const base = { seed: 42, originY: 12.5, dpr: 2, background: [2,7,18], sourceRect: [0,.5,1,.5] } as const;
    function draw(edge: 'element'|'top'|'bottom', p: number, wind?: readonly [number, number]) {
      node.effectDissolve = p; renderer.draw(node, { ...base, edge, wind });
      const pixels = new Uint8Array(c.width*c.height*4);
      gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return pixels;
    }
    function rgba(pixels: Uint8Array,x:number,y:number) {
      const index=4*((c.height-1-y)*c.width+x);
      return [...pixels.subarray(index,index+4)];
    }
    const full=draw('element',0);
    const intact = Array.from({length:c.height}, (_,y) => Array.from({length:c.width},(_,x)=>{
      const expected = (x>=20 && x<76) ? [30+x,96+y,122,180] : [0,0,0,0];
      return rgba(full,x,y).every((v,i)=>v===expected[i]);
    }).every(Boolean)).every(Boolean);
    const empty = draw('element',1).every(v=>v===0);
    const a=draw('element',.47); draw('element',.91);
    const b=draw('element',.47), deterministic = a.every((v,i)=>v===b[i]);
    const gustA = draw('top',.85,[75,30]), gustB = draw('top',.85,[-80,-40]);
    const changedFlightPixels = gustA.filter((v,i)=>i%4===3 && v!==gustB[i]).length;
    const edgeZero=draw('top',0).every(v=>v===0) && draw('bottom',0).every(v=>v===0);
    function strip(edge:'top'|'bottom') {
      const pixels=draw(edge,1), outer=edge==='top'?0:c.height-1;
      let maskedOuter=0,maskedInner=0,flown=0;
      for(let y=0;y<c.height;y++) for(let x=0;x<c.width;x++) {
        const [r,g,b,a]=rgba(pixels,x,y);
        if(r===2 && g===7 && b===18 && a===255){ if(y===outer)maskedOuter++; if(y===c.height-1-outer)maskedInner++; }
        if((x<20 || x>=76) && a===180 && b===122 && g>=96 && g<=143)flown++;
      }
      return {maskedOuter,maskedInner,flown};
    }
    const top=strip('top'),bottom=strip('bottom');
    const single=new ImageData(c.width,c.height*2);
    single.data.set([227,19,41,255], ((c.height+24)*c.width+48)*4); renderer.upload(single);
    let moved=0,maxVisible=0;
    for(let i=1;i<100;i++) {
      const pixels=draw('element',i/100); let count=0;
      for(let j=3;j<pixels.length;j+=4)if(pixels[j])count++;
      maxVisible=Math.max(maxVisible,count);
      if(count===1 && rgba(pixels,48,24)[3]===0)moved++;
    }
    const error = gl.getError();
    renderer.destroy(); renderer.destroy();
    let released=false; try { draw('element',0); } catch { released=true; }
    return { changedFlightPixels,intact,empty,deterministic,edgeZero,top,bottom,moved,maxVisible,released,error };
  }, `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
  expect(result).toMatchObject({intact:true, empty:true, deterministic:true, edgeZero:true, maxVisible:1, released:true, error:0});
  expect(result.changedFlightPixels).toBeGreaterThan(0);
  expect(result.moved).toBeGreaterThan(0);
  for(const strip of [result.top,result.bottom]) {
    expect(strip.maskedOuter).toBeGreaterThan(40);
    expect(strip.maskedInner).toBe(0);
    expect(strip.flown).toBeGreaterThan(0);
  }
});
