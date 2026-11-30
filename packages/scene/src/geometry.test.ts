import { describe, expect, it } from 'vitest';
import { UINode } from './index';
import { getWorldBounds, getWorldTransform, hitTest, worldToLocal } from './geometry';
const rect = (id: string) => new UINode({ id, type: 'rect', width: 100, height: 50, interactive: true });
describe('scene geometry', () => {
  it('composes layout translation, visual offset, rotation and negative parent scale', () => {
    const parent = rect('parent'), child = rect('child'); parent.add(child);
    parent.transform.x = 100; parent.transform.y = 20; parent.transform.scaleX = -2;
    parent.transform.scaleY = 3; parent.transform.rotation = Math.PI / 2;
    child.layout.x = 10; child.layout.y = 5; child.transform.x = 2;
    const m = getWorldTransform(child);
    expect(m.tx).toBeCloseTo(85); expect(m.ty).toBeCloseTo(-4);
    const world = { x: m.a * 8 + m.c * 7 + m.tx, y: m.b * 8 + m.d * 7 + m.ty };
    const local = worldToLocal(child, world)!; expect(local.x).toBeCloseTo(8); expect(local.y).toBeCloseTo(7);
    const bounds = getWorldBounds(child);
    expect(bounds.x).toBeCloseTo(-65); expect(bounds.y).toBeCloseTo(-204);
    expect(bounds.width).toBeCloseTo(150); expect(bounds.height).toBeCloseTo(200);
    expect(hitTest(parent, world)).toBe(child);
  });
  it('orders siblings by zIndex then reverse insertion, without flattening descendants', () => {
    const root = new UINode({ id: 'root', type: 'container' }), a = rect('a'), b = rect('b'), child = rect('child');
    root.add(a).add(b); a.add(child); child.zIndex = 100;
    expect(hitTest(root, { x: 20, y: 20 })).toBe(b);
    a.zIndex = 1; expect(hitTest(root, { x: 20, y: 20 })).toBe(child);
    child.interactive = false; expect(hitTest(root, { x: 20, y: 20 })).toBe(a);
  });
  it('prunes hidden, transparent and destroyed ancestors even when queried below root', () => {
    const parent = rect('parent'), child = rect('child'); parent.add(child);
    parent.visible = false; expect(hitTest(child, { x: 10, y: 10 })).toBeNull();
    parent.visible = true; parent.opacity = 0; expect(hitTest(parent, { x: 10, y: 10 })).toBeNull();
    parent.opacity = 1; parent.disabled = true; expect(hitTest(child, { x: 10, y: 10 })).toBeNull();
    expect(hitTest(parent, { x: 10, y: 10 })).toBeNull();
    parent.disabled = false; parent.destroy(); expect(hitTest(child, { x: 10, y: 10 })).toBeNull();
  });
  it('checks rounded corners precisely and rejects singular transforms safely', () => {
    const a = rect('a'); a.style.radius = 20;
    expect(hitTest(a, { x: 1, y: 1 })).toBeNull();
    expect(hitTest(a, { x: 20, y: 0 })).toBe(a);
    expect(hitTest(a, { x: 6, y: 6 })).toBe(a);
    a.transform.scaleX = 0; expect(worldToLocal(a, { x: 0, y: 10 })).toBeNull();
    expect(hitTest(a, { x: 0, y: 10 })).toBeNull();
  });
  it('defaults clipping and transition flags off and accepts explicit options', () => {
    const node = rect('defaults');
    expect([node.clip, node.eventBlocked, node.renderSuppressed]).toEqual([false, false, false]);
    const configured = new UINode({ id: 'configured', type: 'rect', clip: true, eventBlocked: true, renderSuppressed: true });
    expect([configured.clip, configured.eventBlocked, configured.renderSuppressed]).toEqual([true, true, true]);
  });
  it.each(['eventBlocked', 'renderSuppressed'] as const)('prunes %s nodes and ancestors without mutating logical visibility', flag => {
    const root = new UINode({ id: 'root', type: 'container' });
    const background = rect('background'), parent = rect('parent'), child = rect('child');
    root.add(background).add(parent); parent.add(child);
    expect(hitTest(root, { x: 10, y: 10 })).toBe(child);
    const capturedBounds = getWorldBounds(child);
    parent[flag] = true;
    expect(getWorldBounds(child)).toEqual(capturedBounds);
    expect(hitTest(root, { x: 10, y: 10 })).toBe(background);
    expect(hitTest(child, { x: 10, y: 10 })).toBeNull();
    expect(parent.visible).toBe(true); expect(child.visible).toBe(true);
    parent[flag] = false; child[flag] = true;
    expect(hitTest(root, { x: 10, y: 10 })).toBe(parent);
    child[flag] = false; expect(hitTest(root, { x: 10, y: 10 })).toBe(child);
  });
  it('clips overflowing children and rounded corners only when explicitly enabled', () => {
    const parent = rect('parent'), child = rect('child');
    parent.style.radius = 20; parent.interactive = false;
    child.layout.width = 200; child.layout.height = 100; parent.add(child);
    expect(hitTest(parent, { x: 150, y: 20 })).toBe(child);
    expect(hitTest(parent, { x: 1, y: 1 })).toBe(child);
    parent.clip = true;
    for (const point of [{ x: 150, y: 20 }, { x: 1, y: 1 }]) {
      expect(hitTest(parent, point)).toBeNull();
      expect(hitTest(child, point)).toBeNull();
    }
    expect(hitTest(parent, { x: 20, y: 0 })).toBe(child);
    expect(hitTest(child, { x: 6, y: 6 })).toBe(child);
    parent.clip = false; expect(hitTest(parent, { x: 150, y: 20 })).toBe(child);
  });
  it('applies nested clip geometry in local coordinates through rotation and signed scale', () => {
    const outer = new UINode({ id: 'outer', type: 'container', width: 100, height: 100, radius: 20, clip: true });
    const inner = new UINode({ id: 'inner', type: 'rect', width: 50, height: 50, radius: 10, clip: true });
    const child = new UINode({ id: 'child', type: 'image', width: 200, height: 200, interactive: true });
    outer.add(inner); inner.add(child);
    outer.transform.x = 200; outer.transform.y = 100;
    outer.transform.scaleX = -2; outer.transform.scaleY = 3; outer.transform.rotation = Math.PI / 3;
    const m = getWorldTransform(outer);
    const world = (x: number, y: number) => ({ x: m.a * x + m.c * y + m.tx, y: m.b * x + m.d * y + m.ty });
    expect(hitTest(outer, world(25, 25))).toBe(child);
    expect(hitTest(child, world(1, 1))).toBeNull();
    expect(hitTest(outer, world(60, 25))).toBeNull(); // inside outer, outside inner
    inner.clip = false; expect(hitTest(outer, world(60, 25))).toBe(child);
    expect(hitTest(child, world(110, 25))).toBeNull(); // outer still clips subtree queries
    outer.transform.scaleX = 0; expect(hitTest(outer, world(25, 25))).toBeNull();
  });
  it('clamps clipping radius and rejects empty clip boxes', () => {
    const parent = new UINode({ id: 'clip', type: 'container', width: 100, height: 50, radius: 1000, clip: true });
    const child = rect('child'); parent.add(child);
    expect(hitTest(parent, { x: 1, y: 1 })).toBeNull();
    expect(hitTest(parent, { x: 25, y: 0 })).toBe(child);
    parent.style.radius = -10; expect(hitTest(parent, { x: 1, y: 1 })).toBe(child);
    parent.layout.width = 0; expect(hitTest(child, { x: 1, y: 1 })).toBeNull();
  });
  it('allows child overflow and checks text/image/container layout boxes', () => {
    const root = new UINode({ id: 'root', type: 'container' });
    const text = new UINode({ id: 'text', type: 'text', width: 20, height: 10, interactive: true });
    text.layout.x = 200; root.add(text);
    expect(hitTest(root, { x: 201, y: 1 })).toBe(text);
    expect(hitTest(root, { x: 230, y: 1 })).toBeNull();
  });
});
