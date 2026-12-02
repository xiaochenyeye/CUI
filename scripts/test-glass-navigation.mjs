import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({channel:'chromium',args:['--disable-gpu','--disable-webgl']});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8001/components/button-cn/',{waitUntil:'domcontentloaded'});
  const heading = page.locator('main article h1').first();
  const nav = name => page.locator(`a[href="/components/${name}-cn"]`).first();
  await nav('divider').click();
  await page.waitForSelector('[data-cui-glass]',{state:'attached',timeout:4000});
  const bounds=await page.locator('[data-cui-glass]').boundingBox();
  assert.ok(bounds.x > 100 && bounds.y >= 50);
  await nav('flex').click();
  await page.waitForFunction(()=>document.querySelector('main article h1')?.textContent.includes('Flex'));
  assert.ok(await page.locator('[data-cui-glass]').count() <= 1);
  await page.locator('[data-cui-glass]').waitFor({state:'detached'});
  await page.goBack();
  await page.waitForFunction(()=>document.querySelector('main article h1')?.textContent.includes('Divider'));
  assert.match(await heading.innerText(),/Divider/);
  await page.emulateMedia({reducedMotion:'reduce'});
  await nav('button').click();
  await page.waitForFunction(()=>document.querySelector('main article h1')?.textContent.includes('Button'));
  assert.equal(await page.locator('[data-cui-glass]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Button → Divider, rapid navigation, back, reduced motion passed',bounds);
} finally { await browser.close(); }
