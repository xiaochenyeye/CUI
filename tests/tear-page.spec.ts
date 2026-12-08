import { expect, test } from '@playwright/test';

test('an edge pull tears a clean sheet repeatedly and reset restores the exact original print', async ({page}) => {
  await page.goto('/#/page/14');
  const leaf = page.locator('.bt-surface > .bp-leaf-14:visible');
  const controls = page.locator('.bt-surface > .bp-leaf-13:visible');
  const bounds = await leaf.boundingBox();
  if (!bounds) throw new Error('Missing page');
  await expect(leaf).toHaveAttribute('data-tear-state','intact');
  await expect(leaf.locator('.leaf-tear__mend,.leaf-tear__tape')).toHaveCount(0);
  await page.mouse.move(0,0);
  const cleanPrint=await leaf.screenshot();
  async function stroke(points:number[][]) {
    const b=bounds!;
    const at=(i:number):[number,number]=>[b.x+points[i][0]*b.width,b.y+points[i][1]*b.height];
    await page.mouse.move(...at(0));await page.mouse.down();
    for(let i=1;i<points.length;i++)await page.mouse.move(...at(i),{steps:6});
    await page.waitForTimeout(180); // Keep tension while the fracture tip catches up to the held grip.
    await page.mouse.up();
  }
  await stroke([[.48,.38],[.52,.47],[.59,.61]]);
  await expect(leaf).not.toHaveAttribute('data-book-cut',/.+/);
  await page.mouse.move(bounds.x+.6*bounds.width,bounds.y+2);
  await expect(leaf.locator('[data-book-tear-marker]')).toBeVisible();
  await stroke([[.6,.004],[.60,.18],[.62,.38]]);
  await expect(leaf).toHaveAttribute('data-manual-state','paused');
  const tipX=Number(await leaf.getAttribute('data-manual-tip-x'))/100;
  const tipY=Number(await leaf.getAttribute('data-manual-tip-y'))/100;
  expect(tipY).toBeGreaterThan(.20);expect(tipY).toBeLessThan(.44);
  await stroke([[tipX,tipY],[.76,.48],[.66,.74],[.64,1.09]]);
  await expect(leaf).toHaveAttribute('data-book-cut',/polygon/);
  const first=await leaf.getAttribute('data-book-cut');
  await stroke([[.42,.004],[.35,.3],[.44,.53],[.35,.74],[.33,1.08]]);
  await expect.poll(()=>leaf.getAttribute('data-book-cut')).not.toBe(first);
  const second=await leaf.getAttribute('data-book-cut');
  await page.reload();await expect(leaf).toHaveAttribute('data-book-cut',second!);
  // Reduce to a narrow spine-bound strip, then pull the final stub off by hand.
  for(let n=0;n<30 && await leaf.getAttribute('data-book-stub')===null;n++) await controls.locator('[data-tear-play]').click();
  const pairs=(await leaf.getAttribute('data-book-cut'))!.match(/[-\d.]+/g)!.map(Number);
  const stub=Array.from({length:pairs.length/2},(_,i)=>({x:pairs[2*i],y:pairs[2*i+1]}));
  const yy=(Math.min(...stub.map(v=>v.y))+Math.max(...stub.map(v=>v.y)))/2;
  const cuts=stub.flatMap((a,i)=>{const b=stub[(i+1)%stub.length];return (a.y>yy)!==(b.y>yy)?[a.x+(b.x-a.x)*(yy-a.y)/(b.y-a.y)]:[];});
  const xx=(Math.min(...cuts)+Math.max(...cuts))/200;
  await stroke([[xx,yy/100],[xx+.08,yy/100+.07]]);
  await expect(leaf).toHaveAttribute('data-book-empty','true');
  await page.mouse.click(bounds.x+bounds.width-3,bounds.y+bounds.height*.58);
  await expect(page.locator('#stage')).toHaveAttribute('data-page','13');
  await controls.getByRole('button',{name:'复原',exact:true}).click();
  await expect(leaf).not.toHaveAttribute('data-book-cut',/.+/);
  await expect(leaf).toHaveAttribute('data-tear-state','intact');
  await page.mouse.move(0,0);
  expect((await leaf.screenshot()).equals(cleanPrint)).toBe(true);
});

test('CUI off disables the manual tear preview and keeps instant endpoint buttons', async ({page})=>{
  await page.goto('/#/page/14');
  const leaf=page.locator('.bt-surface > .bp-leaf-14:visible');
  const toggle=page.getByRole('switch',{name:'CUI 动效'});
  await toggle.click();
  const r=await leaf.boundingBox();if(!r)throw Error('Missing page');
  await page.mouse.move(r.x+r.width*.6,r.y+2);await page.mouse.down();
  await page.mouse.move(r.x+r.width*.55,r.y+r.height*.4,{steps:18});await page.mouse.up();
  await expect(leaf).toHaveAttribute('data-manual-state','idle');
  await expect(leaf).toHaveAttribute('data-tear-state','intact');
  await page.getByRole('button',{name:'撕开页面',exact:true}).click();
  await expect(leaf).toHaveAttribute('data-tear-state','torn');
  await page.getByRole('button',{name:'复原',exact:true}).click();
  await expect(leaf).toHaveAttribute('data-tear-state','intact');
  await toggle.click();await page.mouse.move(r.x+r.width*.6,r.y+2);
  await expect(leaf.locator('[data-book-tear-marker]')).toBeVisible();
});

test('the default tear and hand cursor follow surviving material',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/#/page/14');
  const leaf=page.locator('.bt-surface > .bp-leaf-14:visible');
  const controls=page.locator('.bt-surface > .bp-leaf-13:visible');
  await controls.getByRole('button',{name:'撕开页面',exact:true}).click();
  await expect(leaf).toHaveAttribute('data-book-cut',/polygon/);
  const b=await leaf.boundingBox();if(!b)throw Error('No page');
  const y=b.y+b.height*.5,x=b.x+b.width-4;
  await page.mouse.move(x,y);await page.mouse.click(x,y);
  await expect(page.locator('#stage')).toHaveAttribute('data-page','13');
  const coords=(await leaf.getAttribute('data-book-cut'))!.match(/[-\d.]+/g)!.map(Number);
  const pts=Array.from({length:coords.length/2},(_,i)=>({x:coords[2*i],y:coords[2*i+1]}));
  const xs=pts.flatMap((p,i)=>{const q=pts[(i+1)%pts.length];return (p.y>50)!==(q.y>50)?[p.x+(q.x-p.x)*(50-p.y)/(q.y-p.y)]:[]});
  const rim=b.x+b.width*Math.max(...xs)/100-2;
  await page.mouse.move(rim,y);
  expect(await page.evaluate(([x,y])=>getComputedStyle(document.elementFromPoint(x,y)!).cursor,[rim,y])).toBe('grab');
  await page.mouse.click(rim,y);await expect(page.locator('#stage')).toHaveAttribute('data-page','15');
});
