import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UINode } from '@gpu-ui/scene';
const state = vi.hoisted(() => ({ backend: undefined as any, containers: [] as any[], images: [] as any[], textures: [] as any[] }));
vi.mock('pixi.js', () => {
  class Container {
    children: any[] = []; parent: any = null; events: Record<string, Function> = {};
    position = { set: vi.fn() }; scale = { x: 1, y: 1, set: vi.fn((x: number, y: number) => { this.scale.x = x; this.scale.y = y; }) };
    destroy = vi.fn(); alpha = 1; visible = true; rotation = 0; zIndex = 0;
    width = 0; height = 0; sortableChildren = false; hitArea: any; eventMode = '';
    constructor() { state.containers.push(this); }
    addChild(child: any) { child.removeFromParent(); this.children.push(child); child.parent = this; }
    getChildIndex(child: any) { return this.children.indexOf(child); }
    setChildIndex(child: any, index: number) { this.children.splice(this.children.indexOf(child), 1); this.children.splice(index, 0, child); }
    removeFromParent() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
    removeChildren() { for (const c of this.children) c.parent = null; this.children = []; }
    sortChildren() { this.children.sort((a, b) => a.zIndex - b.zIndex); }
    on(type: string, fn: Function) { this.events[type] = fn; }
  }
  class Graphics extends Container { clear = vi.fn(() => this); roundRect = vi.fn(() => this); fill = vi.fn(() => this); }
  class Text extends Container { text = ''; style = { fontSize: 16, fill: 0 }; }
  class Sprite extends Container {
    constructor(public texture: any) {
      super();
      Object.defineProperty(this, 'width', { get: () => Math.abs(this.scale.x) * 10, set: value => { this.scale.x = Math.sign(this.scale.x) * value / 10; } });
      Object.defineProperty(this, 'height', { get: () => Math.abs(this.scale.y) * 10, set: value => { this.scale.y = Math.sign(this.scale.y) * value / 10; } });
    }
  }
  return { Container, Graphics, Text, Sprite, Rectangle: class {},
    Texture: { EMPTY: {}, from: vi.fn(() => { const t = { destroy: vi.fn() }; state.textures.push(t); return t; }) },
    RendererType: { WEBGL: 1, WEBGPU: 2 }, autoDetectRenderer: vi.fn(async () => state.backend) };
});
import { autoDetectRenderer } from 'pixi.js';
import { PixiRenderer } from './index';
const options = { canvas: {} as HTMLCanvasElement, width: 800, height: 600, resolution: 2, backend: 'webgl' as const };
beforeEach(() => {
  state.containers.length = 0; state.images.length = 0; state.textures.length = 0;
  state.backend = { type: 1, gl: { VERSION: 1, getParameter: () => 'WebGL 2.0 Test' }, render: vi.fn(), resize: vi.fn(), destroy: vi.fn() };
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null; onerror: (() => void) | null = null; src = ''; crossOrigin = '';
    constructor() { state.images.push(this); }
  });
});
describe('PixiRenderer', () => {
  it('checks actual WebGL2 and rejects silent WebGPU fallback', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    expect(renderer.capabilities).toEqual({ backend: 'webgl', webglVersion: 2 }); renderer.destroy();
    state.backend.gl.getParameter = () => 'WebGL 1.0 Test';
    await expect(new PixiRenderer().init(options)).rejects.toThrow('WebGL2');
    await expect(new PixiRenderer().init({ ...options, backend: 'webgpu' })).rejects.toThrow('fallback');
  });
  it('destroys the backend when initialization finishes after destroy', async () => {
    let finish!: (value: any) => void;
    vi.mocked(autoDetectRenderer).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const renderer = new PixiRenderer(); const pending = renderer.init(options);
    renderer.destroy(); finish(state.backend);
    await expect(pending).rejects.toThrow('cancelled');
    expect(state.backend.destroy).toHaveBeenCalledOnce();
    expect(renderer.capabilities.backend).toBe('uninitialized');
  });
  it('retains objects, redraws changed geometry, prunes and bridges bubbling once', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const root = new UINode({ id: 'root', type: 'container' });
    const child = new UINode({ id: 'button', type: 'rect', width: 80, height: 20, interactive: true }); root.add(child);
    const calls: string[] = []; child.on('pointertap', () => calls.push('child')); root.on('pointertap', () => calls.push('root'));
    renderer.render(root); const count = state.containers.length;
    const graphics = state.containers.find(c => c.clear);
    renderer.render(root); expect(state.containers).toHaveLength(count); expect(renderer.stats.graphicsRedraws).toBe(0);
    child.layout.width = 100; renderer.render(root); expect(renderer.stats.graphicsRedraws).toBe(1);
    const stopPropagation = vi.fn(); graphics.events.pointertap({ stopPropagation, global: { x: 1, y: 1 }, pointerId: 1 });
    expect(calls).toEqual(['child', 'root']); expect(stopPropagation).toHaveBeenCalledOnce();
    root.remove(child); renderer.render(root); expect(graphics.destroy).toHaveBeenCalledOnce();
    renderer.resize(200, 100, 1); expect(state.backend.resize).toHaveBeenCalledWith(200, 100, 1);
    renderer.destroy(); expect(state.backend.destroy).toHaveBeenCalledOnce();
  });
  it('applies sprite dimensions and signed transforms without accumulating scale', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const image = new UINode({ id: 'image', type: 'image', width: 30, height: 20 });
    image.transform.scaleX = -2; image.transform.scaleY = 3;
    renderer.render(image); const sprite = state.containers.find(c => 'texture' in c);
    expect(sprite.scale.x).toBe(-6); expect(sprite.scale.y).toBe(6);
    renderer.render(image); expect(sprite.scale.x).toBe(-6); expect(sprite.scale.y).toBe(6);
    renderer.destroy();
  });
  it('sorts by zIndex and restores scene insertion order for ties every frame', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const root = new UINode({ id: 'root', type: 'container' });
    const a = new UINode({ id: 'a', type: 'rect' }); const b = new UINode({ id: 'b', type: 'rect' });
    a.zIndex = 2; root.add(a).add(b); renderer.render(root);
    const graphics = state.containers.filter(c => c.clear); const parent = graphics[0].parent;
    expect(parent.children).toEqual([graphics[1], graphics[0]]);
    renderer.render(root); expect(parent.children).toEqual([graphics[1], graphics[0]]);
    a.zIndex = 0; renderer.render(root); expect(parent.children).toEqual(graphics);
    root.remove(a).add(a); renderer.render(root); expect(parent.children).toEqual([graphics[1], graphics[0]]);
    renderer.destroy();
  });
  it('reparents retained descendants without destroying their display objects', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const root = new UINode({ id: 'root', type: 'container' });
    const a = new UINode({ id: 'a', type: 'container' });
    const b = new UINode({ id: 'b', type: 'container' });
    const child = new UINode({ id: 'child', type: 'rect' });
    root.add(a).add(b); a.add(child); renderer.render(root);
    const graphics = state.containers.find(c => c.clear);
    b.add(child); root.remove(a); renderer.render(root);
    expect(graphics.destroy).not.toHaveBeenCalled(); expect(graphics.parent).not.toBeNull();
    renderer.destroy(); expect(graphics.destroy).toHaveBeenCalledOnce();
  });
  it('ignores stale image completions and destroys only owned textures', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const image = new UINode({ id: 'image', type: 'image', src: 'a.png', width: 30, height: 20 });
    renderer.render(image); const staleLoad = state.images[0].onload;
    image.src = 'b.png'; renderer.render(image); staleLoad(); expect(state.textures).toHaveLength(0);
    state.images[1].onload(); expect(state.textures).toHaveLength(1);
    image.src = 'c.png'; renderer.render(image); expect(state.textures[0].destroy).toHaveBeenCalledWith(true);
    const lateLoad = state.images[2].onload; renderer.destroy(); lateLoad(); expect(state.textures).toHaveLength(1);
    expect(state.images.every(i => i.onload === null)).toBe(true);
  });
});
