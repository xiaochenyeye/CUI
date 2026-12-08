import { expect, test } from '@playwright/test';

test('desktop book stays inside the viewport during a reversible corner drag', async ({ page }) => {
  await page.setViewportSize({ width: 1912, height: 914 });
  await page.goto('/');
  const stage = page.locator('#stage');
  await expect(stage).toHaveAttribute('data-page', '0');
  await expect(page.locator('body > header, body > footer, .reader-nav')).toHaveCount(0);
  await page.evaluate(() => {
    function watch() {
      const root = document.documentElement;
      if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight) root.dataset.overflow = 'true';
      requestAnimationFrame(watch);
    }
    watch();
  });
  const cover = await page.locator('.front-cover:visible').boundingBox();
  if (!cover) throw new Error('Missing cover');
  await page.mouse.click(cover.x + cover.width - 8, cover.y + cover.height - 12);
  await expect(stage).toHaveAttribute('data-page', '1');
  await page.locator('.bp-index:visible').first().click();
  await page.locator('.bp-contents button[data-page="9"]:visible').click();
  await expect(stage).toHaveAttribute('data-page', '9');
  const right = await page.locator('.bp-leaf-10:visible').boundingBox();
  if (!right) throw new Error('Missing particle page');
  const x = right.x + right.width - 4, y = right.y + right.height - 6;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x - right.width * .62, y - 85, {steps: 14});
  await expect(page.locator('.bt-stage')).toHaveAttribute('data-state', 'turn');
  await page.mouse.move(x - 2, y - 1, { steps: 13 }); await page.mouse.up();
  await expect(page.locator('.bt-stage')).toHaveAttribute('data-state', 'read');
  await expect(stage).toHaveAttribute('data-page', '9');
  await page.locator('.bp-index:visible').first().click();
  await expect(stage).toHaveAttribute('data-page', '5');
  expect(await page.locator('html').getAttribute('data-overflow')).toBeNull();
});

test('wheel gestures turn once, reverse, and do not interfere with zoom or select text', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const stage = page.locator('#stage');
  await expect(stage).toHaveAttribute('data-page','0');
  await page.mouse.move(120,120);
  await page.mouse.wheel(0,100);
  await expect(stage).toHaveAttribute('data-page','1');
  await page.mouse.wheel(0,60);
  const text = await page.locator('.bp-leaf-2 h1:visible').first().boundingBox();
  if (!text) throw Error('missing title');
  await page.mouse.move(text.x + 5, text.y + 10); await page.mouse.down();
  await page.mouse.move(text.x + text.width*.65, text.y + 30, {steps:6}); await page.mouse.up();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('');
  await expect(stage).toHaveAttribute('data-page','1');
  expect(await stage.evaluate(el=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:120,ctrlKey:true,bubbles:true,cancelable:true})))).toBe(true);
  await page.mouse.wheel(0,-110);
  await expect(stage).toHaveAttribute('data-page','0');
});

test.describe('phone reader', () => {
  test.use({hasTouch:true, isMobile:true});
  test('mobile edge taps and keyboard can read every leaf with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const stage = page.locator('#stage');
  await expect(stage).toHaveAttribute('data-page', '0');
  await expect(page.getByRole('heading',{name:'请将手机横过来'})).toBeVisible();
  await expect(stage).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(stage).toHaveAttribute('data-page','0');
  await page.setViewportSize({width:667,height:375});
  await expect(stage).toBeVisible();
  await expect(page.getByRole('heading',{name:'请将手机横过来'})).toBeHidden();
  const last = (await stage.locator('.bt-leaf').count()) - 1;
  expect(last).toBeGreaterThan(29);
  await expect(stage.locator('.bt-stage')).toHaveAttribute('data-mode','spread');
  const spreads=Array.from({length:(last-1)/2},(_,i)=>2*i+1);
  async function tapEdge(right:boolean) {
    const visible=stage.locator('.bt-leaf:visible');
    const bounds=await (right?visible.last():visible.first()).boundingBox();
    if(!bounds) throw Error('Missing page edge');
    await page.touchscreen.tap(bounds.x+(right?bounds.width-5:5),bounds.y+bounds.height-8);
  }
  for(const index of [...spreads,last]) {
    await tapEdge(true);
    await expect(stage).toHaveAttribute('data-page',String(index));
    await expect(stage.locator('.bt-leaf:visible')).toHaveCount(index===last?1:2);
  }
  for(const index of [...spreads.reverse(),0]) {
    await tapEdge(false);
    await expect(stage).toHaveAttribute('data-page',String(index));
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(667);
  });
});
