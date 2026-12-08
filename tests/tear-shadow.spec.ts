import {expect,test} from '@playwright/test';

test('a click to turn a torn sheet preserves the local crack shadow at lift-off',async({page},info)=>{
  await page.setViewportSize({width:1413,height:817});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/#/page/14');
  await page.getByRole('button',{name:'撕开页面',exact:true}).click();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now()+1000));
  const r=await page.locator('.bt-surface > .bp-leaf-14:visible').boundingBox();
  if(!r) throw Error('missing torn sheet');
  // Crop around the top bend of the tear, clear of the advancing lower corner.
  const clip={x:Math.round(r.x+r.width*.15),y:Math.round(r.y+r.height*.19),width:Math.round(r.width*.18),height:Math.round(r.height*.15)};
  const before=await page.screenshot({clip});
  const coordinates=(await page.locator('.bt-surface > .bp-leaf-14:visible').getAttribute('data-book-cut'))!.match(/[-\d.]+/g)!.map(Number);
  const outline=Array.from({length:coordinates.length/2},(_,i)=>({x:coordinates[i*2],y:coordinates[i*2+1]}));
  const intersections=outline.flatMap((a,i)=>{const b=outline[(i+1)%outline.length];return (a.y>85)!==(b.y>85)?[a.x+(b.x-a.x)*(85-a.y)/(b.y-a.y)]:[];});
  await page.mouse.click(r.x+r.width*Math.max(...intersections)/100-2,r.y+r.height*.85);
  await expect(page.locator('.bt-stage')).toHaveAttribute('data-state','turn');
  for(const ms of [0,16,16,32]) {
    if(ms) await page.clock.runFor(ms);
    const after=await page.screenshot({clip});
    const diff=await page.evaluate(async ([a,b])=>{
      async function pixels(s:string){const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);return ctx.getImageData(0,0,c.width,c.height).data;}
      const [u,v]=await Promise.all([pixels(a),pixels(b)]);const delta=[];
      for(let i=0;i<u.length;i+=4)delta.push(Math.abs(u[i]-v[i]));
      delta.sort((a,b)=>a-b);return {mean:delta.reduce((x,y)=>x+y,0)/delta.length,p95:delta[Math.floor(delta.length*.95)]};
    },[before.toString('base64'),after.toString('base64')]);
    await info.attach(`difference-${await page.locator('.bt-stage').getAttribute('data-progress')}`,{body:JSON.stringify(diff),contentType:'application/json'});
    expect(diff.mean).toBeLessThan(2);expect(diff.p95).toBeLessThan(10);
  }
  // Turn the blank verso back onto the illustrated recto. In the final
  // 12% a stationary copy used to crossfade over the still-moving ink.
  await page.clock.runFor(800);
  await expect(page.locator('#stage')).toHaveAttribute('data-page','15');
  await page.keyboard.press('ArrowLeft');
  await page.clock.runFor(600);
  const stage=page.locator('.bt-stage');
  const progress=Number(await stage.getAttribute('data-progress'));
  expect(progress).toBeGreaterThan(.88);
  expect(progress).toBeLessThan(1);
  await expect(page.locator('.bt-contact-print')).toHaveCount(0);
  await page.screenshot({path:info.outputPath('tide-landing.png')});
  await page.clock.runFor(180);
  await expect(page.locator('#stage')).toHaveAttribute('data-page','13');
  await expect(page.locator('.bt-motion .bt-panel')).toHaveCount(0);
});
