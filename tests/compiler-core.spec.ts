import { test, expect } from '@playwright/test';

import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const consumer = createRequire(resolve('apps/playground/package.json'));
const entry = '/@fs/' + consumer.resolve('@gpu-ui/ui-compiler/compile').replaceAll('\\', '/');

test('standalone compiler emits data and diagnostics without loading a renderer or allocating a canvas', async ({ page }) => {
  await page.route('**/__compiler_fixture__', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <style>*{box-sizing:border-box;font:16px Arial,sans-serif}article{width:180px;padding:8px;background:rgb(20,30,40)}p{width:100px;margin:0}</style>
    <article data-motion-id="card" data-motion-entity="camera"><p data-motion-id="label" data-motion-shared="title">A sample paragraph that wraps to several lines in a narrow region.</p></article>` }));
  await page.goto('/__compiler_fixture__');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  const result = await page.evaluate(async moduleUrl => {
    const original = Document.prototype.createElement;
    Document.prototype.createElement = new Proxy(original, { apply(target, self, args) {
      if (args[0] === 'canvas') throw new Error('Compiler attempted to allocate a canvas');
      return Reflect.apply(target, self, args);
    } });
    try {
      const { compileRegion } = await import(/* @vite-ignore */ moduleUrl);
      const root = document.querySelector('article')!;
      const initial = root.outerHTML;
      const first = compileRegion(root);
      const same = JSON.stringify(first) === JSON.stringify(compileRegion(root));
      const unchanged = initial === root.outerHTML;
      root.querySelector('p')!.style.filter = 'blur(2px)';
      const invalid = compileRegion(root);
      return { first, invalid, same, unchanged };
    } finally { Document.prototype.createElement = original; }
  }, entry);
  expect(result.first).toMatchObject({ ok: true, ir: { schemaVersion: '1.0', rootId: 'card', nodes: [
    { id: 'card', parentId: null, markers: { entity: 'camera' } },
    { id: 'label', parentId: 'card', x: 8, y: 8, markers: { shared: 'title' } },
  ] } });
  expect(result.first.ir.nodes[1].lines.length).toBeGreaterThan(1);
  expect(result.invalid).toMatchObject({ ok: false, diagnostics: [{ code: 'UNSUPPORTED_CSS', nodeId: 'label', property: 'filter' }] });
  expect(result.invalid).not.toHaveProperty('ir');
  expect(result.same && result.unchanged).toBe(true);
  expect(requests.filter(url => /renderer-pixi|pixi\.js|motion-runtime/.test(url))).toEqual([]);
});
