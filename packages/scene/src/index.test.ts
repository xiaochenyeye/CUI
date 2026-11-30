import { describe, expect, it } from 'vitest';
import { Scene, UINode } from './index';
const node = (id: string) => new UINode({ id, type: 'container' });
describe('scene tree', () => {
  it('reparents without duplicates and rejects cycles', () => {
    const a = node('a'), b = node('b'), c = node('c');
    a.add(c).add(c); expect(a.children).toEqual([c]);
    b.add(c); expect(a.children).toEqual([]); expect(c.parent).toBe(b);
    expect(() => c.add(b)).toThrow(/cycles/);
    b.remove(c); expect(c.parent).toBeNull();
  });
  it('traverses depth first and recursively destroys', () => {
    const scene = new Scene(), a = node('a'), b = node('b');
    scene.root.add(a); a.add(b);
    const ids: string[] = []; scene.traverse(n => ids.push(n.id));
    expect(ids).toEqual(['root', 'a', 'b']); expect(scene.find('b')).toBe(b);
    scene.destroy(); scene.destroy();
    expect(b.destroyed).toBe(true); expect(b.parent).toBeNull();
    expect(() => a.add(node('c'))).toThrow(/destroyed/);
  });
  it('bubbles events with stable target, supports unsubscribe and stopPropagation', () => {
    const a = node('a'), b = node('b'); a.add(b);
    const calls: string[] = [];
    const off = a.on('tap', e => { expect(e.target).toBe(b); expect(e.currentTarget).toBe(a); calls.push('a'); });
    b.on('tap', () => calls.push('b')); b.emit('tap');
    expect(calls).toEqual(['b', 'a']); off(); b.emit('tap'); expect(calls).toEqual(['b', 'a', 'b']);
    a.on('stop', () => calls.push('unexpected'));
    b.on('stop', e => e.stopPropagation?.()); b.emit('stop');
    expect(calls).not.toContain('unexpected');
  });
});
