import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel:'chromium', args:['--disable-gpu'] });
try {
  const page = await browser.newPage({viewport:{width:1440,height:860}});
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      if (this.src.startsWith('data:image/webp')) await new Promise(resolve => setTimeout(resolve, 250));
      return decode.call(this);
    };
    window.handoffFrames = [];
    function sample() {
      if (location.pathname.includes('/docs/spec/') && document.querySelector('main')) {
        window.handoffFrames.push({ guard:document.documentElement.hasAttribute('data-meteor-handoff'), layer:!!document.querySelector('[data-cui-meteor]') });
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await page.goto('http://127.0.0.1:8001/components/overview-cn/',{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>import('/component-navigation.js'));
  await page.locator('header').getByRole('link',{name:'设计',exact:true}).click();
  await page.waitForFunction(()=>Number(document.querySelector('#cui-impact-cut circle')?.getAttribute('r'))>1);
  const frames = await page.evaluate(()=>window.handoffFrames);
  assert.ok(frames.some(frame=>frame.guard && !frame.layer));
  assert.ok(frames.every(frame=>frame.guard || frame.layer));
  await page.locator('[data-cui-meteor]').waitFor({state:'detached'});
  assert.equal(await page.locator('[data-meteor-handoff]').count(),0);
  console.log('Delayed decode: all',frames.length,'sampled destination frames covered through impact.');
} finally { await browser.close(); }
