import {expect,test} from '@playwright/test';

test('an identical pull breaks different fibers while the tip stays near the grip', async ({page}) => {
  await page.goto('/#/page/14');
  const leaf=page.locator('.bt-surface > .bp-leaf-14:visible');
  const r=await leaf.boundingBox(); if(!r) throw Error('Missing paper');
  const reset=page.locator('.bt-surface > .bp-leaf-13:visible [data-tear-reset]');
  const end:number[][]=[];
  for(let i=0;i<3;i++) {
    await reset.click();
    await page.mouse.move(r.x+r.width*.55,r.y+2);await page.mouse.down();
    await page.mouse.move(r.x+r.width*.6,r.y+r.height*.4,{steps:22});
    await page.waitForTimeout(250); await page.mouse.up();
    await expect(leaf).toHaveAttribute('data-manual-state','paused');
    const xy=await leaf.evaluate(el=>[Number(el.dataset.manualTipX),Number(el.dataset.manualTipY)]);
    expect(Math.abs(xy[0]-60)).toBeLessThan(6);expect(Math.abs(xy[1]-40)).toBeLessThan(6);
    end.push(xy);
  }
  expect(new Set(end.map(pt=>pt.join(','))).size).toBeGreaterThan(1);
});
