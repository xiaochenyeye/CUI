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
  it('allows child overflow and checks text/image/container layout boxes', () => {
    const root = new UINode({ id: 'root', type: 'container' });
    const text = new UINode({ id: 'text', type: 'text', width: 20, height: 10, interactive: true });
    text.layout.x = 200; root.add(text);
    expect(hitTest(root, { x: 201, y: 1 })).toBe(text);
    expect(hitTest(root, { x: 230, y: 1 })).toBeNull();
  });
});
