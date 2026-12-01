import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hitTest, UINode } from '@gpu-ui/scene';
const state = vi.hoisted(() => ({ backend: undefined as any, context: undefined as any, containers: [] as any[], images: [] as any[], textures: [] as any[] }));
vi.mock('pixi.js', () => {
  class Container {
    children: any[] = []; parent: any = null; events: Record<string, Function> = {};
    position = { set: vi.fn() }; scale = { x: 1, y: 1, set: vi.fn((x: number, y: number) => { this.scale.x = x; this.scale.y = y; }) };
    destroy = vi.fn(); alpha = 1; visible = true; rotation = 0; zIndex = 0;
    width = 0; height = 0; sortableChildren = false; hitArea: any; eventMode = ''; mask: any = null;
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
    VERSION: '8.test', DOMAdapter: { get: () => ({ createCanvas: () => ({ getContext: () => state.context }) }) },
    RendererType: { WEBGL: 1, WEBGPU: 2 }, autoDetectRenderer: vi.fn(async () => state.backend) };
});
import { autoDetectRenderer } from 'pixi.js';
import { PixiRenderer } from './index';
const options = { canvas: {} as HTMLCanvasElement, width: 800, height: 600, resolution: 2, backend: 'webgl' as const };
beforeEach(() => {
  state.containers.length = 0; state.images.length = 0; state.textures.length = 0;
  state.context = { measureText: vi.fn(), fillText: vi.fn(), clearRect: vi.fn() };
  const renderablePipe = () => ({ addRenderable: vi.fn(), updateRenderable: vi.fn() });
  state.backend = {
    type: 1, gl: { VERSION: 1, getParameter: () => 'WebGL 2.0 Test' }, render: vi.fn(), resize: vi.fn(), destroy: vi.fn(),
    renderPipes: {
      batch: { addToBatch: vi.fn(), break: vi.fn() }, graphics: renderablePipe(), text: renderablePipe(), sprite: renderablePipe(),
      renderGroup: { execute: vi.fn() }, stencilMask: { push: vi.fn(), pop: vi.fn(), execute: vi.fn() }, blendMode: { setBlendMode: vi.fn() },
    },
    graphicsContext: { updateGpuContext: vi.fn() }, globalUniforms: { push: vi.fn(), pop: vi.fn() },
    texture: { initSource: vi.fn() }, canvasText: { getManagedTexture: vi.fn() },
    stencil: { setStencilMode: vi.fn() }, colorMask: { setMask: vi.fn() }, renderTarget: { ensureDepthStencil: vi.fn() },
  };
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null; onerror: (() => void) | null = null; src = ''; crossOrigin = '';
    constructor() { state.images.push(this); }
  });
});
describe('PixiRenderer', () => {
  it('checks actual WebGL2 and rejects silent WebGPU fallback', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    expect(renderer.capabilities).toEqual({
      backend: 'webgl', webglVersion: 2, capabilitySchemaVersion: '1.0', renderer: { name: 'pixi.js', version: '8.test' },
      capabilities: { webgl: true, webgpu: false, graphics: true, transforms: true, opacity: true, clipping: true, text: true, images: true,
        shaders: false, filters: false, morph: false },
    }); renderer.destroy();
    state.backend.gl.getParameter = () => 'WebGL 1.0 Test';
    await expect(new PixiRenderer().init(options)).rejects.toThrow('WebGL2');
    await expect(new PixiRenderer().init({ ...options, backend: 'webgpu' })).rejects.toThrow('fallback');
  });
  it('keeps feature status unknown before init and after destroy and freezes snapshots', async () => {
    const renderer = new PixiRenderer();
    const initial = renderer.capabilities;
    expect(initial.capabilities).toEqual({
      webgl: 'unknown', webgpu: 'unknown', graphics: 'unknown', transforms: 'unknown', opacity: 'unknown', clipping: 'unknown', text: 'unknown', images: 'unknown',
      shaders: false, filters: false, morph: false,
    });
    await renderer.init(options);
    const initialized = renderer.capabilities;
    expect(Object.isFrozen(initialized)).toBe(true);
    expect(Object.isFrozen(initialized.renderer)).toBe(true);
    expect(Object.isFrozen(initialized.capabilities)).toBe(true);
    expect(() => { (initialized.capabilities as any).filters = true; }).toThrow(TypeError);
    expect(initial.capabilities.webgl).toBe('unknown');
    renderer.destroy();
    expect(renderer.capabilities).toEqual(initial);
    expect(initialized.capabilities.webgl).toBe(true);
  });
  it('reports the actual WebGPU backend without inferring custom effects from its type', async () => {
    state.backend.type = 2;
    state.backend.gpu = { device: { createCommandEncoder: vi.fn(), queue: { submit: vi.fn() } } };
    // A GPU renderer may have only a subset of the optional scene pipes installed.
    delete state.backend.renderPipes.text;
    delete state.backend.renderPipes.stencilMask;
    const renderer = new PixiRenderer();
    await renderer.init({ ...options, backend: 'webgpu' });
    expect(renderer.capabilities.backend).toBe('webgpu');
    expect(renderer.capabilities).not.toHaveProperty('webglVersion');
    expect(renderer.capabilities.capabilities).toEqual({
      webgl: false, webgpu: true, graphics: true, transforms: true, opacity: true, clipping: false, text: false, images: true,
      shaders: false, filters: false, morph: false,
    });
    renderer.destroy();
  });
  it('does not claim WebGPU initialization from a type tag without an initialized device', async () => {
    state.backend.type = 2;
    const renderer = new PixiRenderer();
    await expect(renderer.init({ ...options, backend: 'webgpu' })).rejects.toThrow('GPU device');
    expect(renderer.capabilities.backend).toBe('uninitialized');
    expect(renderer.capabilities.capabilities.webgpu).toBe('unknown');
    expect(state.backend.destroy).toHaveBeenCalledOnce();
  });
  it('limits basic feature claims to registered routes and environment prerequisites', async () => {
    delete state.backend.renderPipes.graphics;
    delete state.backend.renderPipes.sprite;
    state.context = null;
    const renderer = new PixiRenderer(); await renderer.init(options);
    expect(renderer.capabilities.capabilities).toMatchObject({ graphics: false, clipping: false, images: false, text: false, transforms: true, opacity: true });
    renderer.destroy();
  });
  it('keeps failed optional probes unknown and never enables effects from Pixi systems', async () => {
    Object.defineProperty(state.backend, 'canvasText', { get: () => { throw new Error('probe unavailable'); } });
    state.backend.shader = {}; state.backend.filter = {};
    const renderer = new PixiRenderer(); await renderer.init(options);
    expect(renderer.capabilities.capabilities).toMatchObject({ text: 'unknown', shaders: false, filters: false, morph: false });
    renderer.destroy();
  });
  it('does not publish capabilities before init resolves or after a failed init', async () => {
    let finish!: (value: any) => void;
    vi.mocked(autoDetectRenderer).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const renderer = new PixiRenderer(); const pending = renderer.init(options);
    expect(renderer.capabilities.capabilities.webgl).toBe('unknown');
    await expect(renderer.init(options)).rejects.toThrow('already initialized');
    finish(state.backend); await pending;
    expect(renderer.capabilities.capabilities.webgl).toBe(true);
    renderer.destroy();
    vi.mocked(autoDetectRenderer).mockRejectedValueOnce(new Error('driver unavailable'));
    await expect(renderer.init(options)).rejects.toThrow('driver unavailable');
    expect(renderer.capabilities.capabilities.webgl).toBe('unknown');
    await renderer.init(options);
    expect(renderer.capabilities.capabilities.webgl).toBe(true);
    renderer.destroy();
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
  it('retains display objects while suppressing rendering independently of logical visibility', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const root = new UINode({ id: 'root', type: 'container' });
    const child = new UINode({ id: 'child', type: 'rect', width: 100, height: 50, interactive: true, clip: true });
    root.add(child); renderer.render(root);
    const stage = state.backend.render.mock.calls.at(-1)[0].container;
    const parent = stage.children[0], object = parent.children[0], mask = object.mask;
    const count = state.containers.length;
    child.renderSuppressed = true; renderer.render(root);
    expect(child.visible).toBe(true); expect(object.visible).toBe(false); expect(object.eventMode).toBe('none');
    expect(object.mask).toBe(mask); expect(state.containers).toHaveLength(count);
    expect(renderer.stats).toEqual({ nodes: 2, graphicsRedraws: 0 });
    expect(hitTest(root, { x: 10, y: 10 })).toBeNull();
    child.renderSuppressed = false; renderer.render(root);
    expect(object.visible).toBe(true); expect(object.eventMode).toBe('static'); expect(object.mask).toBe(mask);
    child.visible = false; child.renderSuppressed = true; renderer.render(root);
    child.renderSuppressed = false; renderer.render(root);
    expect(child.visible).toBe(false); expect(object.visible).toBe(false);
    expect(object.destroy).not.toHaveBeenCalled(); renderer.destroy();
  });
  it('blocks native events for a whole subtree without hiding it and preserves disabled projection', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const root = new UINode({ id: 'root', type: 'container' });
    const parent = new UINode({ id: 'parent', type: 'rect', width: 100, height: 50, interactive: true });
    const child = new UINode({ id: 'child', type: 'rect', width: 100, height: 50, interactive: true });
    root.add(parent); parent.add(child); renderer.render(root);
    const stage = state.backend.render.mock.calls.at(-1)[0].container;
    const parentObject = stage.children[0].children[0], childObject = parentObject.children[0];
    const listener = vi.fn(); child.on('click', listener);
    const pointer = () => ({ stopPropagation: vi.fn(), global: { x: 10, y: 10 }, pointerId: 1 });
    childObject.events.click(pointer()); expect(listener).toHaveBeenCalledTimes(1);
    parent.eventBlocked = true; renderer.render(root);
    expect(parentObject.visible).toBe(true); expect(parent.visible).toBe(true); expect(child.visible).toBe(true);
    expect(parentObject.eventMode).toBe('none'); expect(hitTest(root, { x: 10, y: 10 })).toBeNull();
    childObject.events.click(pointer()); expect(listener).toHaveBeenCalledTimes(1);
    parent.eventBlocked = false; child.eventBlocked = true; renderer.render(root);
    expect(parentObject.eventMode).toBe('static'); expect(childObject.eventMode).toBe('none');
    childObject.events.click(pointer()); expect(listener).toHaveBeenCalledTimes(1);
    child.eventBlocked = false; parent.renderSuppressed = true; renderer.render(root);
    childObject.events.click(pointer()); expect(listener).toHaveBeenCalledTimes(1);
    parent.renderSuppressed = false; parent.disabled = true; renderer.render(root);
    expect(parentObject.eventMode).toBe('passive'); expect(childObject.eventMode).toBe('static');
    parent.disabled = false; renderer.render(root); childObject.events.click(pointer());
    expect(listener).toHaveBeenCalledTimes(2); renderer.destroy();
  });
  it('keeps scene hit testing active when native events are disabled', async () => {
    const renderer = new PixiRenderer(); await renderer.init({ ...options, nativeEvents: false });
    const root = new UINode({ id: 'root', type: 'container' });
    const parent = new UINode({ id: 'parent', type: 'rect', width: 100, height: 50, radius: 20, clip: true });
    const child = new UINode({ id: 'child', type: 'rect', width: 150, height: 80, interactive: true });
    root.add(parent); parent.add(child); renderer.render(root);
    const stage = state.backend.render.mock.calls.at(-1)[0].container;
    const object = stage.children[0].children[0].children[0];
    expect(state.containers.slice(1).every(c => c.eventMode === 'none')).toBe(true);
    expect(hitTest(root, { x: 25, y: 20 })).toBe(child);
    expect(hitTest(root, { x: 1, y: 1 })).toBeNull();
    expect(hitTest(root, { x: 125, y: 20 })).toBeNull();
    const listener = vi.fn(); child.on('click', listener);
    object.events.click({ stopPropagation: vi.fn(), global: { x: 25, y: 20 }, pointerId: 1 });
    expect(listener).not.toHaveBeenCalled(); renderer.destroy();
  });
  it('redraws retained rounded masks only for size and radius changes', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const node = new UINode({ id: 'clip', type: 'rect', width: 100, height: 50, radius: 10, fill: 0x123456, clip: true });
    renderer.render(node);
    const stage = state.backend.render.mock.calls.at(-1)[0].container;
    const object = stage.children[0], mask = object.mask;
    expect(object.children).toEqual([mask]); expect(mask.parent).toBe(object);
    expect(mask.roundRect).toHaveBeenLastCalledWith(0, 0, 100, 50, 10);
    expect(mask.fill).toHaveBeenLastCalledWith(0xffffff); expect(mask.eventMode).toBe('none');
    expect(renderer.stats).toEqual({ nodes: 1, graphicsRedraws: 2 });
    const count = state.containers.length; renderer.render(node);
    expect(mask.clear).toHaveBeenCalledTimes(1); expect(renderer.stats.graphicsRedraws).toBe(0);
    node.transform.x = 35; node.transform.scaleX = -2; node.transform.rotation = 0.5;
    node.opacity = 0.4; node.style.fill = 0xff0000; renderer.render(node);
    expect(renderer.stats.graphicsRedraws).toBe(1); expect(mask.clear).toHaveBeenCalledTimes(1);
    expect(mask.position.set).not.toHaveBeenCalled(); expect(mask.scale.set).not.toHaveBeenCalled();
    node.layout.width = 150; renderer.render(node);
    expect(mask.roundRect).toHaveBeenLastCalledWith(0, 0, 150, 50, 10); expect(renderer.stats.graphicsRedraws).toBe(2);
    node.layout.height = 60; node.style.radius = 1000; renderer.render(node);
    expect(mask.roundRect).toHaveBeenLastCalledWith(0, 0, 150, 60, 30);
    node.style.radius = -10; renderer.render(node);
    expect(mask.roundRect).toHaveBeenLastCalledWith(0, 0, 150, 60, 0);
    expect(state.containers).toHaveLength(count); expect(object.mask).toBe(mask);
    renderer.destroy(); expect(mask.destroy).toHaveBeenCalledOnce();
  });
  it('keeps the mask last while preserving scene zIndex and insertion ordering across frames', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const root = new UINode({ id: 'clip', type: 'container', width: 100, height: 50, radius: 10, clip: true });
    const a = new UINode({ id: 'a', type: 'rect' }), b = new UINode({ id: 'b', type: 'rect' });
    a.zIndex = 5; root.add(a).add(b); renderer.render(root);
    const stage = state.backend.render.mock.calls.at(-1)[0].container;
    const object = stage.children[0], mask = object.mask;
    const aObject = state.containers[3], bObject = state.containers[4];
    expect(object.children).toEqual([bObject, aObject, mask]);
    renderer.render(root); expect(object.children).toEqual([bObject, aObject, mask]);
    object.sortChildren(); expect(object.children).toEqual([bObject, aObject, mask]);
    a.zIndex = 0; renderer.render(root); expect(object.children).toEqual([aObject, bObject, mask]);
    root.remove(a).add(a); renderer.render(root); expect(object.children).toEqual([bObject, aObject, mask]);
    const c = new UINode({ id: 'c', type: 'rect' }); c.zIndex = -5; root.add(c); renderer.render(root);
    const cObject = state.containers.at(-1);
    expect(object.children).toEqual([cObject, bObject, aObject, mask]);
    expect(root.children).toEqual([b, a, c]); expect(renderer.stats.nodes).toBe(4);
    root.remove(b); renderer.render(root); expect(object.children).toEqual([cObject, aObject, mask]);
    expect(bObject.destroy).toHaveBeenCalledOnce(); expect(mask.destroy).not.toHaveBeenCalled();
    root.clip = false; renderer.render(root); expect(object.mask).toBeNull();
    expect(object.children).toEqual([cObject, aObject]); expect(mask.destroy).toHaveBeenCalledOnce();
    root.clip = true; renderer.render(root); expect(object.mask).not.toBe(mask);
    expect(object.children).toEqual([cObject, aObject, object.mask]); renderer.destroy();
  });
  it('releases masks on toggles, entry pruning and destruction without destroying retained descendants', async () => {
    const renderer = new PixiRenderer(); await renderer.init(options);
    const root = new UINode({ id: 'root', type: 'container' });
    const a = new UINode({ id: 'a', type: 'container', width: 100, height: 50, clip: true });
    const b = new UINode({ id: 'b', type: 'container', width: 100, height: 50, clip: true });
    const child = new UINode({ id: 'child', type: 'rect', width: 50, height: 20, clip: true });
    root.add(a).add(b); a.add(child); renderer.render(root);
    const stage = state.backend.render.mock.calls.at(-1)[0].container;
    const rootObject = stage.children[0], aObject = rootObject.children[0], bObject = rootObject.children[1];
    const childObject = aObject.children[0], aMask = aObject.mask, bMask = bObject.mask, childMask = childObject.mask;
    b.add(child); root.remove(a); renderer.render(root);
    expect(aObject.destroy).toHaveBeenCalledOnce(); expect(aMask.destroy).toHaveBeenCalledOnce();
    expect(aObject.mask).toBeNull(); expect(aMask.parent).toBeNull();
    expect(bObject.children).toEqual([childObject, bMask]);
    expect(childObject.destroy).not.toHaveBeenCalled(); expect(childObject.mask).toBe(childMask);
    b.clip = false; renderer.render(root); expect(bObject.mask).toBeNull();
    expect(bMask.destroy).toHaveBeenCalledOnce(); expect(bObject.children).toEqual([childObject]);
    b.clip = true; renderer.render(root); const nextMask = bObject.mask;
    renderer.destroy(); renderer.destroy();
    for (const mask of [aMask, bMask, childMask, nextMask]) {
      expect(mask.destroy).toHaveBeenCalledOnce(); expect(mask.parent).toBeNull();
    }
    expect(childObject.destroy).toHaveBeenCalledOnce(); expect(state.backend.destroy).toHaveBeenCalledOnce();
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
