import { describe, expect, it, vi } from 'vitest';
import { UINode } from '@gpu-ui/scene';
import { captureGeometry, createContentClone, CONTENT_CLONE_LIMITS } from './geometry';

const box = (id: string, type: 'rect' | 'container' | 'text' | 'image' = 'rect') => new UINode({ id, type, width: 20, height: 10, radius: 2 });

describe('root-relative geometry capture', () => {
  it('cancels a translated, rotated and scaled root and includes nested layout, scale and opacity', () => {
    const outer = box('outer', 'container'), root = box('root', 'container'), parent = box('parent', 'container'), node = box('node');
    outer.add(root); root.add(parent); parent.add(node);
    outer.transform.x = 700; root.transform.x = 30; root.transform.y = 50;
    root.transform.rotation = 0.7; root.transform.scaleX = 3; root.transform.scaleY = 2;
    parent.transform.x = 10; parent.transform.y = 20; parent.transform.scaleX = 2; parent.transform.scaleY = 3;
    parent.layout.x = 4; node.transform.x = 5; node.layout.y = 6;
    root.opacity = 0.1; parent.opacity = 0.5; node.opacity = 0.4; node.visible = false;
    const result = captureGeometry(node, root);
    expect(result.supported).toBe(true);
    expect(result.geometry.x).toBeCloseTo(24); expect(result.geometry.y).toBeCloseTo(38);
    expect(result.geometry.width).toBeCloseTo(40); expect(result.geometry.height).toBeCloseTo(30);
    expect(result.geometry.radius).toBeCloseTo(4); expect(result.geometry.opacity).toBeCloseTo(0.2);
  });
  it('rejects foreign or destroyed nodes without requiring the target to be visible', () => {
    const root = box('root', 'container'), node = box('node');
    expect(() => captureGeometry(node, root)).toThrow(/mounted/);
    root.add(node); node.destroy(); expect(() => captureGeometry(node, root)).toThrow(/destroyed/);
  });
  it.each(['container', 'text', 'image'] as const)('returns useful fallback bounds for %s surfaces', type => {
    const root = box('root', 'container'), node = box('node', type); root.add(node);
    const result = captureGeometry(node, root);
    expect(result.supported).toBe(false); expect(result.reason).toMatch(/rect/);
    expect(result.geometry).toMatchObject({ x: 0, y: 0, width: 20, height: 10 });
  });
  it('returns AABBs for rotation/mirroring and finite fallback bounds for a degenerate root', () => {
    const root = box('root', 'container'), node = box('node'); root.add(node);
    node.transform.rotation = Math.PI / 2;
    let result = captureGeometry(node, root);
    expect(result.supported).toBe(false); expect(result.geometry.width).toBeCloseTo(10); expect(result.geometry.height).toBeCloseTo(20);
    node.transform.rotation = 0; node.transform.scaleX = -2;
    result = captureGeometry(node, root); expect(result.supported).toBe(false); expect(result.geometry.x).toBe(-40);
    node.transform.scaleX = 1; root.transform.scaleX = 0;
    result = captureGeometry(node, root); expect(result.supported).toBe(false); expect(result.geometry.width).toBe(20);
  });
});

describe('bounded structural content clones', () => {
  it('copies children visuals but not surface, handlers, semantics or interaction; remains isolated', () => {
    const source = box('source'), text = box('text', 'text'), image = box('image', 'image');
    source.add(text); text.add(image); source.transform.x = 99; source.opacity = 0.3;
    text.text = 'Hello'; text.transform.rotation = 0.3; text.layout.x = 7; text.visible = false; text.opacity = 0.4; text.zIndex = 5;
    text.interactive = true; text.role = 'button'; text.morphId = 'match'; image.src = '/example.png';
    const handler = vi.fn(); text.on('tap', handler);
    const clone = createContentClone(source, { idPrefix: 'overlay' });
    expect(clone.type).toBe('container'); expect(clone.transform.x).toBe(0); expect(clone.opacity).toBe(1);
    const child = clone.children[0]; expect(child.id).not.toBe(text.id);
    expect(child.text).toBe('Hello'); expect(child.transform).toEqual(text.transform); expect(child.layout).toEqual(text.layout); expect(child.style).toEqual(text.style);
    expect(child).toMatchObject({ disabled: true, interactive: false, visible: false, opacity: 0.4, zIndex: 5, role: undefined, morphId: undefined });
    expect(child.children[0].src).toBe('/example.png'); child.emit('tap'); expect(handler).not.toHaveBeenCalled();
    child.transform.x = 500; expect(text.transform.x).toBe(0); clone.destroy(); expect(source.destroyed).toBe(false);
  });
  it('enforces 256 total nodes and depth 16 without changing the source', () => {
    const source = box('source');
    for (let i = 0; i < CONTENT_CLONE_LIMITS.maxNodes - 1; i++) source.add(box(`child-${i}`));
    expect(createContentClone(source, { idPrefix: 'within' }).children).toHaveLength(255);
    source.add(box('excess')); expect(() => createContentClone(source, { idPrefix: 'overflow' })).toThrow(/budget/);
    expect(source.children).toHaveLength(256); expect(source.children.every(child => !child.destroyed)).toBe(true);
    const deep = box('deep'); let parent = deep;
    for (let i = 0; i < 16; i++) { const child = box(`depth-${i}`); parent.add(child); parent = child; }
    expect(() => createContentClone(deep, { idPrefix: 'depth-ok' })).not.toThrow();
    parent.add(box('too-deep')); expect(() => createContentClone(deep, { idPrefix: 'depth-bad' })).toThrow(/budget/);
  });
});
