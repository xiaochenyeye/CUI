import { expect, test, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const compiler = '/@fs/' + createRequire(resolve('apps/playground/package.json'))
  .resolve('@gpu-ui/ui-compiler/compile').replaceAll('\\', '/');
type Compiler = typeof import('../packages/ui-compiler/src/compile');

// A keyed order list, as it might look after a React commit; no framework or renderer overhead.
async function fixture(page: Page) {
  const rows = Array.from({ length: 24 }, (_, i) => `<section data-motion-id="row-${i}" data-motion-entity="order-${i}" ${i % 2 === 0 ? 'data-gpu-cache="isolated"' : ''}>
    <h2 data-motion-id="title-${i}">Order ${1000 + i}</h2><p class="detail" data-motion-id="detail-${i}">Adjustable lens hood and protective carrying case, packed for delivery.</p>
    <p data-motion-id="price-${i}">$${160 + i}.00</p></section>`).join('');
  await page.route('**/__order_acceptance__', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>
    *{box-sizing:border-box;font:16px Arial,sans-serif}main{width:780px}h2,p{margin:0}section{display:grid;grid-template-columns:1fr 2fr 1fr;padding:6px;gap:12px;background:#f4f4f4}
    [data-gpu-cache]{contain:strict;height:92px}.summary{width:200px}</style>
    <main data-motion-id="orders"><p class="summary" data-motion-id="summary">24 orders</p>${rows}</main>` }));
  await page.goto('/__order_acceptance__');
}

test('order list: incremental edits, full invalidations and recovery match fresh Scene IR', async ({ page }) => {
  await fixture(page);
  const checks = await page.evaluate(async url => {
    const { createCompileSession, compileRegion }: Compiler = await import(/* @vite-ignore */ url);
    const root = document.querySelector('main')!, get = (id: string) => root.querySelector<HTMLElement>(`[data-motion-id="${id}"]`)!;
    const session = createCompileSession(root);
    function check(label: string, dirty?: HTMLElement[]) {
      const result = session.compile(dirty && new Set(dirty));
      const full = compileRegion(root);
      if (JSON.stringify(result) !== JSON.stringify(full)) throw Error(`Fresh compiler differs at: ${label}`);
      return result;
    }
    const initial = check('mount');
    const price = get('price-8'); price.firstChild!.nodeValue = '$231.00'; check('in-place text', [price]);
    const summary = get('summary'); summary.textContent = 'Awaiting payment and carrier confirmation for the following orders';
    const flowed = check('replace text and move rows', [summary]);
    const rowY = (r: typeof initial) => r.ok ? r.ir.nodes.find(n => n.id === 'row-0')!.y : NaN;
    const detail = get('detail-9'); detail.textContent = 'New dispatch details. '.repeat(12).trim();
    const wrap = check('multiline edit', [detail]);
    const lines = (r: typeof wrap) => r.ok ? r.ir.nodes.find(n => n.id === 'detail-9')!.lines!.length : 0;
    root.style.width = '540px'; const narrow = check('viewport-derived width invalidation');
    get('row-10').style.backgroundColor = 'rgb(42, 90, 122)'; const painted = check('style invalidation');
    const moved = get('row-23'); root.insertBefore(moved, get('row-0')); check('keyed reorder');
    const removed = get('row-6'); removed.remove(); const filtered = check('filter out');
    root.append(removed); check('filter back in');
    get('detail-10').style.filter = 'blur(1px)'; const unsupported = check('unsupported descendant style');
    if (unsupported.ok) throw Error('Unsupported style was accepted');
    get('detail-10').style.removeProperty('filter'); const restored = check('recover');
    price.textContent = '$232.00'; const last = check('text-only edit after recovery', [price]);
    return { initial: initial.ok && initial.ir.nodes.length, pushed: rowY(flowed) > rowY(initial), rewrapped: lines(narrow) > lines(wrap),
      fill: painted.ok && painted.ir.nodes.find(n => n.id === 'row-10')!.fill, filtered: filtered.ok && filtered.ir.nodes.length,
      error: unsupported.diagnostics[0], restored: restored.ok && last.ok, hitsAfterRecovery: session.stats.skippedBranches };
  }, compiler);
  expect(checks).toMatchObject({ initial: 98, pushed: true, rewrapped: true, fill: 0x2a5a7a, filtered: 94, restored: true,
    error: { code: 'UNSUPPORTED_CSS', nodeId: 'detail-10', property: 'filter' } });
  expect(checks.hitsAfterRecovery).toBeGreaterThan(0);
});

test('order list: paired compiler measurements with alternating execution order', async ({ page, browser }, info) => {
  await fixture(page);
  const report = await page.evaluate(async url => {
    const { createCompileSession }: Compiler = await import(/* @vite-ignore */ url);
    const root = document.querySelector('main')!, full = createCompileSession(root), incremental = createCompileSession(root);
    const price = root.querySelector<HTMLElement>('[data-motion-id="price-8"]')!, dirty = new Set([price]);
    full.compile(); incremental.compile();
    const run = (session: typeof incremental, delta?: Set<HTMLElement>) => {
      const start = performance.now(); const result = session.compile(delta); const ms = performance.now() - start;
      if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
      return { ms, ir: result.ir, stats: session.stats };
    };
    const samples = [];
    for (let i = 0; i < 34; i++) {
      await new Promise(requestAnimationFrame);
      price.textContent = `$${200 + i}.00`;
      root.getBoundingClientRect(); // Flush pending DOM layout outside both timers, on the same revision.
      let f, d;
      if (i % 2) { d = run(incremental, dirty); f = run(full); } else { f = run(full); d = run(incremental, dirty); }
      const json = JSON.stringify(f.ir);
      if (json !== JSON.stringify(d.ir)) throw Error(`Mismatch at pair ${i}`);
      if (i >= 4) samples.push({ fullMs: f.ms, incrementalMs: d.ms, full: f.stats, incremental: d.stats,
        nodeCount: f.ir.nodes.length, utf8IrBytes: new TextEncoder().encode(json).byteLength });
    }
    return samples;
  }, compiler);
  function quantile(values: number[], q: number) {
    const sorted = [...values].sort((a,b) => a-b); const at = (sorted.length - 1) * q, lo = Math.floor(at);
    return +(sorted[lo] + (sorted[Math.ceil(at)] - sorted[lo]) * (at-lo)).toFixed(2);
  }
  const time = (values: number[]) => [0.25, 0.5, 0.75].map(q => quantile(values, q));
  const summary = { chromium: browser.version(), pairs: report.length, msQuartiles: { full: time(report.map(s => s.fullMs)), incremental: time(report.map(s => s.incrementalMs)) },
    counts: report[0], allCountsStable: report.every(s => JSON.stringify([s.full,s.incremental,s.nodeCount,s.utf8IrBytes]) ===
      JSON.stringify([report[0].full,report[0].incremental,report[0].nodeCount,report[0].utf8IrBytes])) };
  console.log('Order list compilation:', JSON.stringify(summary));
  await info.attach('compiler-pairs', { contentType: 'application/json', body: JSON.stringify({summary, report}, null, 2) });
  expect(report).toHaveLength(30);
  for (const { full, incremental } of report) {
    expect(incremental.textRangesMeasured).toBeLessThan(full.textRangesMeasured);
    expect(incremental.skippedBranches).toBe(11);
    expect(incremental.reusedNodes).toBeGreaterThan(0);
  }
});
