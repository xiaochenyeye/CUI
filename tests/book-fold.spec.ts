import { expect, test, type Page } from '@playwright/test';

test('hardcover keeps its paper block while the back board lifts, stands upright and lands', async ({page},info)=>{
  await page.setViewportSize({width:1262,height:883});
  await page.emulateMedia({reducedMotion:'reduce'}); await page.goto('/');
  const stage=page.locator('#stage');
  await expect(stage).toHaveAttribute('data-page','0');
  const last = await stage.locator('.bt-leaf').count() - 1;
  for(let n=1;n<last;n+=2) await page.keyboard.press('ArrowRight');
  await expect(stage).toHaveAttribute('data-page',String(last-2));
  await page.emulateMedia({reducedMotion:'no-preference'});
  const stack=page.locator('.bt-stack[data-side="left"]');
  const depth=()=>stack.evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue('--bt-depth')));
  const initial=await depth();
  const right=await page.locator('.bt-leaf.--right:visible').boundingBox();
  if(!right) throw Error('Missing back board');
  const mm = right.width / 148;
  const sheets = Math.ceil((last-3)/2);
  expect(initial).toBeCloseTo(sheets*.12*mm,2);
  const x=right.x+right.width-5,y=right.y+right.height-12;
  await page.screenshot({path:info.outputPath('open.png')});
  await page.mouse.move(x,y);await page.mouse.down();
  for(const progress of [.22,.50,.65,.85]) {
    await page.mouse.move(x-2*progress*right.width,y-45,{steps:8});
    await expect(page.locator('.bt-stage')).toHaveAttribute('data-state','turn');
    expect(Math.abs(await depth()-initial)).toBeLessThan(1);
    await expect(stack.locator('.bt-cut').first()).toBeVisible();
    if(progress===.50) {
      const rimWidth=await page.locator('.bt-board-rim polygon:nth-child(n+4)').evaluateAll(nodes=>{
        const edges=nodes.map(n=>n.getBoundingClientRect()).filter(r=>r.height>1);
        return edges.length ? Math.max(...edges.map(r=>r.right))-Math.min(...edges.map(r=>r.left)) : 0;
      });
      expect(rimWidth,'width of the board material when viewed edge-on').toBeGreaterThan(2);
    }
    if(progress===.50 || progress===.65) await page.screenshot({path:info.outputPath(`board-${progress}.png`)});
  }
  // Hold the last pose, then release. A shadow switched on at rest changes the
  // desk pixels around the lower edge even though the board barely moves.
  await page.mouse.move(x-2*.999*right.width,y,{steps:8});
  const crop={x:0,y:Math.ceil(right.y+right.height+9),width:1262,height:28};
  const before=(await page.screenshot({clip:crop})).toString('base64');
  await page.mouse.up();await expect(stage).toHaveAttribute('data-page',String(last));
  const after=(await page.screenshot({clip:crop})).toString('base64');
  const jump=await page.evaluate(async ([a,b])=>{
    async function red(src:string){const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);return ctx.getImageData(0,0,c.width,c.height).data;}
    const [u,v]=await Promise.all([red(a),red(b)]);
    const diff=[];for(let i=0;i<u.length;i+=4) diff.push(Math.abs(u[i]-v[i]));
    diff.sort((a,b)=>a-b);return diff[Math.floor(diff.length*.99)];
  },[before,after]);
  expect(jump,'99th percentile brightness change underneath the landing board').toBeLessThan(6);
  expect(Math.abs(await depth()-initial)).toBeLessThan(1);
});

// Hold both faces of the exact 05–06 ↔ 07–08 turn in the user's screenshot.
// Checking just the final folio would miss a backward transition which plays forward.
async function grip(page: Page, side: 'left'|'right', corner: 'top'|'bottom') {
  const leaf = page.locator(`.bt-leaf.--${side}:visible`);
  const bounds = await leaf.boundingBox();
  if (!bounds) throw new Error('Missing resting leaf');
  const dir = side === 'right' ? -1 : 1;
  const x = bounds.x + (dir < 0 ? bounds.width - 4 : 4);
  const y = bounds.y + (corner === 'top' ? 8 : bounds.height - 8);
  await page.mouse.move(x,y); await page.mouse.down();
  await page.mouse.move(x + dir*bounds.width*.88,y + (corner==='top'?1:-1)*bounds.height*.16,{steps:18});
  return { finish: async () => {
    await page.mouse.move(x+dir*bounds.width*1.55,y,{steps:8}); await page.mouse.up();
  } };
}

test('the outgoing and reverse print trade places on left and right turns', async ({page}, info) => {
  await page.setViewportSize({width:1318,height:832});
  await page.emulateMedia({reducedMotion:'reduce'}); await page.goto('/');
  const stage = page.locator('#stage');
  await expect(stage).toHaveAttribute('data-page','0');
  await page.keyboard.press('ArrowRight');
  await page.locator('.bp-index:visible').first().click();
  await page.locator('.bp-contents button[data-page="9"]:visible').click();
  await expect(stage).toHaveAttribute('data-page','9');
  await page.emulateMedia({reducedMotion:'no-preference'});
  const depthPair = () => page.locator('.bt-stack').evaluateAll(stacks=>stacks.map(s=>parseFloat(getComputedStyle(s).getPropertyValue('--bt-depth'))));
  for (const [side, start, reverse, target] of [['right',10,11,11],['left',11,10,9]] as const) {
    const restingDepth = await depthPair();
    const drag = await grip(page,side,side==='right'?'bottom':'top');
    const midDepth = await depthPair();
    const inFlight=await page.locator('.bt-book').evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue('--bt-flight-depth')));
    expect(inFlight).toBeGreaterThan(0);
    expect(midDepth[0]+midDepth[1]+inFlight).toBeCloseTo(restingDepth[0]+restingDepth[1],2);
    await expect(page.locator('.bt-stage')).toHaveAttribute('data-state','turn');
    const moving = page.locator('.bt-motion');
    await expect(moving.locator(`[data-face="front"] .bp-leaf-${start}`).first()).toBeAttached();
    await expect(moving.locator(`[data-face="back"] .bp-leaf-${reverse}`).first()).toBeAttached();
    const origin = await moving.boundingBox(), book = await page.locator('.bt-book').boundingBox();
    if (!origin || !book) throw new Error('Fold not measurable');
    expect(Math.abs(origin.x - book.x - (side==='right'?book.width/2:0))).toBeLessThan(2);
    await page.screenshot({path:info.outputPath(`${side}-fold.png`)});
    // Change only the covered, stationary paper behind a held fold. Its color
    // must not alter the visible face, even at subpixel strip boundaries.
    const backing = await page.addStyleTag({content: '.bt-leaf.--simple .bt-surface{visibility:hidden}.bt-leaf.--simple{background:#00ff00!important}'});
    const green = (await page.screenshot()).toString('base64');
    await backing.evaluate(el => { el.textContent += '.bt-leaf.--simple{background:#ff00ff!important}'; });
    const magenta = (await page.screenshot()).toString('base64');
    await backing.evaluate(el=>{ el.parentNode?.removeChild(el); });
    const leaks = await page.evaluate(async ([a,b]) => {
      async function pixels(base64:string) {
        const img = new Image(); img.src='data:image/png;base64,' + base64; await img.decode();
        const canvas = document.createElement('canvas'); canvas.width=img.width; canvas.height=img.height;
        const ctx=canvas.getContext('2d')!; ctx.drawImage(img,0,0); return ctx.getImageData(0,0,img.width,img.height);
      }
      const [first,second] = await Promise.all([pixels(a),pixels(b)]);
      const rect=document.querySelector('.bt-book')!.getBoundingClientRect();
      let count=0;
      for (let y=Math.ceil(rect.top+rect.height*.25); y<rect.top+rect.height*.75;y+=3) {
        let left=first.width,right=0;
        const delta=(x:number)=>Math.abs(first.data[(y*first.width+x)*4+1]-second.data[(y*first.width+x)*4+1]);
        // Mid-height scanlines of a cylindrical page are unbroken. Subtract
        // boundary AA and spine/edge decoration from the measurement.
        for(let x=Math.ceil(rect.left+12);x<rect.right-12;x++) if(delta(x)<2){left=Math.min(left,x);right=x;}
        for(let x=left+5;x<right-5;x++) if(delta(x)>16) count++;
      }
      return count;
    },[green,magenta]);
    expect(leaks,'backing color showing through the middle of a held page').toBeLessThan(10);
    await drag.finish();
    await expect(stage).toHaveAttribute('data-page',String(target));
    await expect(moving.locator('.bt-panel')).toHaveCount(0);
  }
});
