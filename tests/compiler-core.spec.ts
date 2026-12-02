import { test, expect } from '@playwright/test';

import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const consumer = createRequire(resolve('apps/playground/package.json'));
const entry = '/@fs/' + consumer.resolve('@gpu-ui/ui-compiler/compile').replaceAll('\\', '/');

test('isolated branches skip descendant reads but follow flow and invalidate on local edits', async ({ page }) => {
  await page.route('**/__branches__', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <style>*{font:16px Arial}article{width:200px}section{contain:strict;width:180px;height:64px}p{margin:0}</style>
    <article data-motion-id="root"><p id="lead" data-motion-id="lead">1</p>
    <section data-gpu-cache="isolated" data-motion-id="branch"><p id="leaf" data-motion-id="leaf">Unchanged label</p></section></article>` }));
  await page.goto('/__branches__');
  const samples = await page.evaluate(async url => {
    const { createCompileSession, compileRegion } = await import(/* @vite-ignore */ url);
    const root = document.querySelector('article')!, leaf = document.querySelector<HTMLElement>('#leaf')!;
    const lead = document.querySelector<HTMLElement>('#lead')!, session = createCompileSession(root);
    const cold = session.compile().ir;
    lead.textContent = 'This text wraps and moves the following isolated branch down.';
    const bounds = leaf.getBoundingClientRect.bind(leaf);
    leaf.getBoundingClientRect = () => { throw Error('Descendant was measured'); };
    const next = session.compile(new Set([lead]));
    leaf.getBoundingClientRect = bounds;
    const skip = session.stats;
    const matches = JSON.stringify(next) === JSON.stringify(compileRegion(root));
    leaf.textContent = 'New label';
    const edit = session.compile(new Set([leaf]));
    const dirty = session.stats;
    const section = leaf.parentElement!;
    section.style.width = '140px';
    const resized = session.compile(new Set([lead]));
    const resizeSafe = !session.stats.skippedBranches && JSON.stringify(resized) === JSON.stringify(compileRegion(root));
    section.style.contain = 'layout';
    const uncontained = session.compile(new Set([lead]));
    const containmentSafe = !session.stats.skippedBranches && JSON.stringify(uncontained) === JSON.stringify(compileRegion(root));
    leaf.style.filter = 'blur(1px)';
    const invalid = session.compile();
    return { skip, dirty, matches, resizeSafe, containmentSafe, changed: edit.ir.nodes[3].text, oldY: cold.nodes[2].y, newY: next.ir.nodes[2].y, invalid };
  }, entry);
  expect(samples.skip).toMatchObject({ skippedBranches: 1, skippedNodes: 1 });
  expect(samples.dirty.skippedBranches).toBe(0);
  expect(samples.resizeSafe && samples.containmentSafe).toBe(true);
  expect(samples.changed).toBe('New label');
  expect(samples.matches).toBe(true);
  expect(samples.newY).toBeGreaterThan(samples.oldY);
  expect(samples.invalid.ok).toBe(false);
});

test('text updates reuse measurements and match full compilation through sibling reflow', async ({ page }) => {
  await page.route('**/__incremental__', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <style>*{font:16px Arial,sans-serif}article{width:200px}p{margin:0;width:140px}</style>
    <article data-motion-id="root"><p data-motion-id="price">19</p><p data-motion-id="copy">The same product description wraps to several lines in this narrow column.</p><p data-motion-id="footer">End</p></article>` }));
  await page.goto('/__incremental__');
  const samples = await page.evaluate(async url => {
    const { createCompileSession, compileRegion } = await import(/* @vite-ignore */ url);
    const root = document.querySelector('article')!;
    const price = root.querySelector('p')!;
    const session = createCompileSession(root);
    const first = session.compile().ir;
    const coldReads = session.stats.textRangesMeasured;
    function sample(text: string) {
      price.textContent = text;
      const next = session.compile(new Set([price]));
      return { same: JSON.stringify(next) === JSON.stringify(compileRegion(root)), ...session.stats,
        reusedCopy: next.ir.nodes[2] === first.nodes[2], footerY: next.ir.nodes[3].y };
    }
    return { coldReads, price: sample('29'), wrapped: sample('A long price annotation that now pushes the next paragraph down.'), originalY: first.nodes[3].y };
  }, entry);
  expect(samples.price.same && samples.wrapped.same).toBe(true);
  expect(samples.price.reusedCopy).toBe(true);
  expect(samples.price.reusedText).toBeGreaterThan(0);
  expect(samples.price.textRangesMeasured).toBeLessThan(samples.coldReads);
  expect(samples.wrapped.footerY).toBeGreaterThan(samples.originalY);
  console.log('Text Range geometry reads (cold / price edit):', samples.coldReads, samples.price.textRangesMeasured);
});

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
