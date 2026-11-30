import { describe, expect, it } from 'vitest';
import { UINode } from '../../scene/src/index';
import { LayoutEngine } from './index';
const node = (id: string, width = 0, height = 0) => new UINode({ id, type: 'container', width, height });

describe('LayoutEngine', () => {
  it('measures nested auto content, padding and gaps without changing visual transforms', () => {
    const root = node('root'), column = node('column'), a = node('a', 20, 10), b = node('b', 30, 15);
    root.add(column); column.add(a).add(b); a.transform.x = 9;
    const engine = new LayoutEngine();
    engine.set(root, { mode: 'row', width: 'auto', height: 'auto', padding: 10 });
    engine.set(column, { mode: 'column', width: 'auto', height: 'auto', gap: 5, padding: 2, align: 'end' });
    engine.layout(root);
    expect(root.layout).toMatchObject({ width: 54, height: 54 });
    expect(column.layout).toMatchObject({ x: 10, y: 10, width: 34, height: 34 });
    expect(a.layout).toMatchObject({ x: 12, y: 2 });
    expect(b.layout).toMatchObject({ x: 2, y: 17 }); expect(a.transform.x).toBe(9);
  });
  it('shares fill space with min/max constraints and recomputes on viewport resize', () => {
    const root = node('root'), a = node('a'), b = node('b'), c = node('c', 20, 10);
    root.add(a).add(b).add(c);
    const engine = new LayoutEngine();
    engine.set(root, { mode: 'row', width: 'fill', height: 'fill', padding: 10, gap: 5, align: 'stretch' });
    engine.set(a, { width: 'fill', maxWidth: 40 }); engine.set(b, { width: 'fill', minWidth: 30 });
    engine.layout(root, { width: 200, height: 80 });
    expect(a.layout).toMatchObject({ width: 40, height: 60 });
    expect(b.layout.x).toBe(55); expect(b.layout.width).toBeCloseTo(110); expect(b.layout.height).toBe(60);
    engine.layout(root, { width: 100, height: 50 });
    expect(a.layout.width).toBeCloseTo(20); expect(b.layout.width).toBe(30); expect(c.layout.x).toBeCloseTo(70);
    expect(a.layout.height).toBe(30);
  });
  it('balances fill sizes when minima and maxima constrain opposite children', () => {
    const root = node('root', 100, 20), a = node('a'), b = node('b'); root.add(a).add(b);
    const engine = new LayoutEngine(); engine.set(root, { mode: 'row' });
    engine.set(a, { width: 'fill', maxWidth: 20 }); engine.set(b, { width: 'fill', minWidth: 70 });
    engine.layout(root); expect(a.layout.width).toBe(20); expect(b.layout.width).toBeCloseTo(80);
    engine.set(a, { width: 'fill', minWidth: 80 }); engine.set(b, { width: 'fill', maxWidth: 30 });
    engine.layout(root); expect(a.layout.width).toBe(80); expect(b.layout.width).toBeCloseTo(20);
  });
  it('aligns and justifies stack/column children and honors explicit absolute positions', () => {
    const root = node('root', 200, 100), a = node('a', 40, 20), b = node('b', 10, 10);
    root.add(a).add(b); const engine = new LayoutEngine();
    engine.set(root, { mode: 'stack', padding: 10, align: 'end', justify: 'center' }); engine.layout(root);
    expect(a.layout).toMatchObject({ x: 150, y: 40 });
    engine.set(root, { mode: 'column', padding: 10, gap: 5, align: 'center', justify: 'end' }); engine.layout(root);
    expect(a.layout).toMatchObject({ x: 80, y: 55 }); expect(b.layout.y).toBe(80);
    engine.set(root, { mode: 'absolute', padding: { left: 8, top: 6 } });
    engine.set(a, { x: 3, y: 4, width: 70, maxWidth: 50, height: 5, minHeight: 15 }); engine.layout(root);
    expect(a.layout).toMatchObject({ x: 11, y: 10, width: 50, height: 15 });
    engine.layout(root); expect(a.layout.x).toBe(11);
  });
  it('uses optional intrinsic text measurement and sees tree/spec/manual size changes', () => {
    const root = node('root'), text = new UINode({ id: 'text', type: 'text', text: 'hello' }); root.add(text);
    const engine = new LayoutEngine({ measureText: n => ({ width: n.text.length * 8, height: 16 }) });
    engine.set(root, { mode: 'row', width: 'auto', height: 'auto' }).set(text, { width: 'auto', height: 'auto' });
    engine.layout(root); expect(root.layout.width).toBe(40);
    text.text = 'longer'; engine.layout(root); expect(root.layout.width).toBe(48);
    const extra = node('extra', 20, 10); root.add(extra); engine.layout(root); expect(root.layout.width).toBe(68);
    extra.layout.width = 30; engine.layout(root); expect(root.layout.width).toBe(78);
    expect(engine.remove(text)).toBe(true); expect(engine.remove(text)).toBe(false);
    text.layout.width = 12; engine.layout(root); expect(root.layout.width).toBe(42);
  });
});
