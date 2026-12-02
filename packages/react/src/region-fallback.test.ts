import { afterEach, expect, it, vi } from 'vitest';
import { mountRegion, type RegionFallbackReport } from '@gpu-ui/ui-compiler';

const gpu = vi.hoisted(() => ({ init: vi.fn(), destroy: vi.fn(), render: vi.fn(), resize: vi.fn() }));
const compile = vi.hoisted(() => vi.fn());
vi.mock('../../renderer-pixi/src/index', () => ({ PixiRenderer: class { init = gpu.init; destroy = gpu.destroy; render = gpu.render; resize = gpu.resize; } }));
vi.mock('../../ui-compiler/src/session', () => ({ createCompileSession: () => ({ compile }), isTextMutation: () => false }));

function fixture(images: unknown[] = []) {
  const canvas = Object.assign(new EventTarget(), { style: {}, setAttribute: vi.fn(), remove: () => { host.children.length = 1; } });
  const source = Object.assign(new EventTarget(), { dataset: { motionId: 'order' }, parentElement: null as unknown,
    getBoundingClientRect: () => ({ width: 100, height: 100 }), querySelectorAll: () => images });
  const host = { dataset: {} as Record<string, string>, children: [source as unknown], isConnected: true,
    querySelector: () => source, append: () => { host.children.push(canvas); } };
  source.parentElement = host;
  vi.stubGlobal('document', { createElement: () => canvas });
  vi.stubGlobal('window', new EventTarget());
  const observer = class { observe() {} disconnect() {} takeRecords() { return []; } };
  vi.stubGlobal('ResizeObserver', observer); vi.stubGlobal('MutationObserver', observer);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  compile.mockReturnValue({ ok: true, ir: { nodes: [] } });
  const reports: RegionFallbackReport[] = [];
  const mount = (signal?: AbortSignal) => mountRegion(host as unknown as HTMLElement, signal, { onFallback(report) {
    expect(host.dataset.gpuState).toBe('fallback'); expect(host.children).toEqual([source]); reports.push(report);
  } });
  return { canvas, host, reports, mount };
}
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('reports context loss exactly once, releases the canvas, and permits a fresh mount', async () => {
  const { mount, reports, canvas } = fixture();
  const handle = await mount();
  canvas.dispatchEvent(new Event('webglcontextlost'));
  canvas.dispatchEvent(new Event('webglcontextlost'));
  handle.destroy();
  expect(reports.map(r => r.code)).toEqual(['CONTEXT_LOST']);
  expect(gpu.destroy).toHaveBeenCalledTimes(1);
  (await mount()).destroy();
  expect(reports).toHaveLength(1);
});

it('does not erase the compiler diagnostic during a running flush', async () => {
  const { mount, reports } = fixture();
  const handle = await mount();
  const diagnostic = { code: 'UNSUPPORTED_CSS', property: 'box-shadow', nodeId: 'item', message: 'shadow not supported' };
  compile.mockReturnValue({ ok: false, diagnostics: [diagnostic] });
  handle.flushLayout();
  expect(reports).toEqual([diagnostic]);
});

it('distinguishes renderer initialization from image decoding errors', async () => {
  const { mount, reports } = fixture([{ dataset: { motionId: 'cover' }, decode: async () => { throw new Error('decode'); } }]);
  gpu.init.mockRejectedValueOnce(new Error('no WebGL2'));
  await expect(mount()).rejects.toThrow('no WebGL2');
  await expect(mount()).rejects.toThrow('decode image');
  expect(reports).toEqual([{ code: 'INITIALIZATION_FAILED', nodeId: null, message: 'no WebGL2' },
    { code: 'INVALID_RESOURCE', nodeId: 'cover', property: 'src', message: 'Failed to decode image resource' }]);
});

it('unmounting during initialization releases synchronously and does not report a failure', async () => {
  const { mount, reports, host } = fixture();
  let finish!: () => void;
  gpu.init.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
  const controller = new AbortController();
  const pending = mount(controller.signal);
  controller.abort();
  expect(host.children).toHaveLength(1);
  const handle = await mount();
  finish();
  await expect(pending).rejects.toThrow();
  expect(host.dataset.gpuState).toBe('ready'); expect(reports).toEqual([]);
  handle.destroy();
});
