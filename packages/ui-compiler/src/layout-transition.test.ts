import { describe, expect, it, vi } from 'vitest';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { getWorldBounds, UINode } from '@gpu-ui/scene';
import { captureMarkedLayout, playMarkedLayout } from './layout-transition';

function setup() {
  const root = new UINode({ id: 'region', type: 'container' });
  const runtime = new MotionRuntime(root);
  const nodes = new Map<string, UINode>();
  function box(id: string, parent: UINode, x: number, y: number, width: number, height: number) {
    const node = new UINode({ id, type: 'rect', width, height });
    Object.assign(node.layout, { x, y });
    nodes.set(id, node);
    parent.add(node);
    return node;
  }
  const region = { getNode: (id: string) => nodes.get(id), play: vi.fn((doc: unknown) => runtime.play(doc)) };
  return { root, region, box };
}

describe('marked layout', () => {
  it('inverts through the new parent hierarchy for child-first marker IDs and fades entered content in one document', () => {
    const { root, box, region } = setup();
    const group = box('group', root, 10, 20, 200, 300);
    Object.assign(group.transform, { x: 2, y: -1, scaleX: 2, scaleY: 3 });
    const card = box('camera', group, 5, 7, 80, 40);
    const image = box('image', card, 5, 8, 20, 10);
    const before = captureMarkedLayout(region, ['image', 'camera', 'camera']);
    expect(before.get('image')).toEqual({ x: 32, y: 64, width: 40, height: 30 });
    root.add(card);
    Object.assign(card.layout, { x: 30, y: 4, width: 480, height: 240 });
    const wrap = box('wrapper', card, 10, 4, 100, 100);
    Object.assign(wrap.transform, { scaleX: 2, scaleY: 0.5 });
    wrap.add(image);
    Object.assign(image.layout, { x: 3, y: 10, width: 40, height: 8 });
    const copy = box('copy', card, 0, 0, 40, 12);
    copy.opacity = 0.8;
    const last = getWorldBounds(image);
    const animation = playMarkedLayout(region, before, 400, ['copy', 'copy', 'missing'])!;
    expect(region.play).toHaveBeenCalledTimes(1);
    for (const node of [card, image]) {
      const first = getWorldBounds(node);
      for (const key of ['x', 'y', 'width', 'height'] as const) expect(first[key]).toBeCloseTo(before.get(node.id)![key]);
    }
    expect(copy.opacity).toBe(0);
    animation.seek(0.5);
    expect(copy.opacity).toBeGreaterThan(0);
    expect(copy.opacity).toBeLessThan(0.8);
    animation.finish();
    expect(getWorldBounds(image)).toEqual(last);
    expect(copy.opacity).toBe(0.8);
  });

  it('captures the in-flight frame and restores the latest layout on a reduced-motion transition', () => {
    const { root, box, region } = setup();
    const card = box('camera', root, 0, 20, 40, 30);
    const before = captureMarkedLayout(region, ['camera']);
    Object.assign(card.layout, { x: 100, width: 80 });
    const first = playMarkedLayout(region, before, 200)!;
    first.seek(0.5);
    const presented = getWorldBounds(card);
    const interrupted = captureMarkedLayout(region, ['camera']);
    card.layout.x = 10;
    const second = playMarkedLayout(region, interrupted, 200)!;
    expect(first.status).toBe('cancelled');
    expect(getWorldBounds(card)).toEqual(presented);
    second.seek(0.25);
    const reduced = captureMarkedLayout(region, ['camera']);
    card.layout.width = 90;
    expect(playMarkedLayout(region, reduced, 0)?.status).toBe('finished');
    expect(getWorldBounds(card)).toEqual({ x: 10, y: 20, width: 90, height: 30 });
  });

  it('skips hidden, absent, rotated and degenerate markers and omits stationary tracks', () => {
    const { root, box, region } = setup();
    const stable = box('stable', root, 0, 0, 10, 20);
    const hidden = box('hidden', root, 0, 0, 10, 20);
    hidden.renderSuppressed = true;
    box('child', hidden, 2, 4, 8, 12);
    const invalidated = box('invalidated', root, 0, 0, 6, 9);
    const gone = box('gone', root, 0, 0, 6, 9);
    const turned = box('turned', root, 0, 0, 4, 3);
    turned.transform.rotation = 1;
    const snapshot = captureMarkedLayout(region, [stable.id, 'child', 'turned', 'absent', gone.id, invalidated.id]);
    expect([...snapshot.keys()]).toEqual(['stable', 'gone', 'invalidated']);
    invalidated.layout.width = 0;
    gone.destroy();
    expect(playMarkedLayout(region, snapshot, 300)).toBeUndefined();
    expect(region.play).not.toHaveBeenCalled();
    expect(() => playMarkedLayout(region, snapshot, NaN)).toThrow(RangeError);
  });
});
