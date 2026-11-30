import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngine, ResourceManager } from './index';
import { UINode } from '@gpu-ui/scene';
import type { Renderer } from '@gpu-ui/renderer-core';
let scheduled: Map<number, FrameRequestCallback>;
let next: number;
let hidden: boolean;
const rect = { width: 600, height: 400 };
const canvas = { parentElement: null, getBoundingClientRect: () => rect } as unknown as HTMLCanvasElement;
const renderer = (): Renderer => ({ capabilities: { backend: 'mock' }, init: vi.fn(async () => {}), resize: vi.fn(), render: vi.fn(), destroy: vi.fn() });
beforeEach(() => {
  scheduled = new Map(); next = 0; hidden = false;
  vi.stubGlobal('window', { devicePixelRatio: 3, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('document', { get hidden() { return hidden; }, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); disconnect = vi.fn(); });
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { scheduled.set(++next, fn); return next; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => scheduled.delete(id));
});
afterEach(() => vi.unstubAllGlobals());
function tick(time: number) { const jobs = [...scheduled.values()]; scheduled.clear(); jobs.forEach(fn => fn(time)); }
describe('Engine', () => {
  it('owns one scheduler, bounds DPR, mounts/unmounts and cleans up idempotently', async () => {
    const adapter = renderer(); const engine = await createEngine({ canvas, input: false, renderer: adapter });
    expect(adapter.init).toHaveBeenCalledWith(expect.objectContaining({ width: 600, height: 400, resolution: 2, backend: 'webgl' }));
    engine.start(); expect(scheduled.size).toBe(1);
    const child = new UINode({ id: 'a', type: 'rect' }); engine.mount(child); engine.unmount(child);
    expect(child.destroyed).toBe(false); engine.mount(child);
    tick(100); expect(adapter.render).toHaveBeenCalledWith(engine.root);
    engine.destroy(); engine.destroy(); expect(child.destroyed).toBe(true); expect(scheduled.size).toBe(0);
    expect(adapter.destroy).toHaveBeenCalledTimes(1); expect(() => engine.start()).toThrow('destroyed');
  });
  it('stops and resumes with no accumulated hidden or paused time', async () => {
    const engine = await createEngine({ canvas, input: false, renderer: renderer() }); const frames = vi.fn(); engine.onFrame(frames);
    tick(10); tick(30); expect(frames.mock.calls[1][0].delta).toBe(20);
    hidden = true; tick(500); hidden = false; tick(1000); expect(frames.mock.calls[2][0].delta).toBe(0);
    engine.stop(); engine.start(); tick(2000); expect(frames.mock.calls[3][0].delta).toBe(0); engine.destroy();
  });
  it('does not reschedule if a frame callback destroys the engine', async () => {
    const adapter = renderer(); const engine = await createEngine({ canvas, input: false, renderer: adapter });
    engine.onFrame(() => engine.destroy()); tick(0);
    expect(scheduled.size).toBe(0); expect(adapter.render).not.toHaveBeenCalled();
  });
  it('runs layout before rendering and records activation before component handlers', async () => {
    const engine = await createEngine({ canvas, input: false, renderer: renderer(), autoStart: false });
    const row = new UINode({ id: 'row', type: 'container', width: 300, height: 60 });
    const a = new UINode({ id: 'a', type: 'rect', width: 50, height: 40, interactive: true });
    const b = new UINode({ id: 'b', type: 'rect', width: 50, height: 40, interactive: true });
    row.add(a).add(b); engine.mount(row); engine.layout.set(row, { mode: 'row', padding: 10, gap: 12 });
    engine.render(); expect(b.layout.x).toBe(72);
    let source: string | undefined;
    a.on('activate', () => { source = engine.interaction.begin().sourceSnapshot?.sourceId; });
    engine.activate(a); expect(source).toBe('a'); expect(engine.interaction.lastActivation?.source).toBe(a);
    b.disabled = true; engine.activate(b); expect(engine.interaction.lastActivation?.source).toBe(a);
    engine.destroy();
  });
  it('advances Motion IR only on Engine clock and retains animated bounds across layout', async () => {
    const engine = await createEngine({ canvas, input: false, renderer: renderer() });
    const node = new UINode({ id: 'animated', type: 'rect', width: 20, height: 40 }); engine.mount(node);
    engine.layout.set(node, { width: 20, height: 40 });
    const document = { schemaVersion: '1.0', id: 'size', name: 'Size', metadata: { source: 'manual' },
      defaults: { duration: 100, easing: { type: 'linear' } }, targets: [{ id: 'n', selector: { type: 'componentId', value: 'animated' } }],
      timeline: [{ id: 'w', targetId: 'n', property: 'bounds.width', keyframes: [{ at: 0, value: 20 }, { at: 1, value: 120 }] }] };
    const handle = engine.motion.play(document);
    tick(0); tick(50); expect(node.layout.width).toBeCloseTo(70); expect(handle.progress).toBe(.5);
    handle.pause(); tick(75); expect(handle.progress).toBe(.5); expect(node.layout.width).toBeCloseTo(70);
    handle.resume(); tick(100); expect(handle.progress).toBe(.75);
    engine.stop(); engine.render(); expect(handle.progress).toBe(.75);
    handle.finish(); engine.render(); expect(node.layout.width).toBe(120);
    engine.motion.release(node, 'bounds.width'); engine.render(); expect(node.layout.width).toBe(20);
    engine.destroy(); expect(() => engine.motion.play(document)).toThrow();
  });
  it('releases partially initialized renderer on failure', async () => {
    const adapter = renderer(); vi.mocked(adapter.init).mockRejectedValueOnce(new Error('GPU unavailable'));
    await expect(createEngine({ canvas, input: false, renderer: adapter })).rejects.toThrow('GPU unavailable');
    expect(adapter.destroy).toHaveBeenCalledTimes(1);
  });
});
describe('ResourceManager', () => {
  it('disposes in reverse order even if a cleanup throws', () => {
    const manager = new ResourceManager(); const order: number[] = [];
    manager.add(() => order.push(1)); manager.add(() => { order.push(2); throw new Error('cleanup'); });
    const detach = manager.add(() => order.push(3)); detach();
    expect(() => manager.destroy()).toThrow(AggregateError); expect(order).toEqual([2, 1]);
    manager.destroy(); expect(() => manager.add(() => {})).toThrow('destroyed');
  });
});
