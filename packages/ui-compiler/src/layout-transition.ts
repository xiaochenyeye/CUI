import type { AnimationHandle, ReadonlyMotionDocument } from '@gpu-ui/motion-runtime';
import type { Bounds, UINode } from '@gpu-ui/scene';
import type { RegionHandle } from './index';

type Region = Pick<RegionHandle, 'getNode' | 'play'>;
export type MarkedLayoutSnapshot = ReadonlyMap<string, Readonly<Bounds>>;
type Frame = { x: number; y: number; sx: number; sy: number };
const origin: Frame = { x: 0, y: 0, sx: 1, sy: 1 };

/** Resolve a node in projection coordinates, including the inverted frames of any marked ancestors. */
function frameResolver(overrides: Map<UINode, Frame> = new Map()) {
  const cache = new Map<UINode, Frame | null>();
  function frame(node: UINode | null): Frame | null {
    if (!node) return origin;
    if (overrides.has(node)) return overrides.get(node)!;
    if (cache.has(node)) return cache.get(node)!;
    const p = frame(node.parent), t = node.transform;
    let result: Frame | null = null;
    if (p && node.visible && node.opacity > 0 && !node.destroyed && !node.renderSuppressed &&
        t.rotation === 0 && t.scaleX > 0 && t.scaleY > 0) {
      const x = p.x + (node.layout.x + t.x) * p.sx;
      const y = p.y + (node.layout.y + t.y) * p.sy;
      const sx = p.sx * t.scaleX, sy = p.sy * t.scaleY;
      if ([x, y, sx, sy].every(Number.isFinite) && sx > 0 && sy > 0) result = { x, y, sx, sy };
    }
    cache.set(node, result);
    return result;
  }
  return frame;
}

function boundsOf(node: UINode, frame: Frame | null): Bounds | undefined {
  if (!frame) return;
  const width = node.layout.width * frame.sx, height = node.layout.height * frame.sy;
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
    return { x: frame.x, y: frame.y, width, height };
  }
}

/** Capture presented bounds before modifying the DOM, including in-flight motion. */
export function captureMarkedLayout(region: Pick<Region, 'getNode'>, ids: readonly string[]): MarkedLayoutSnapshot {
  const snapshot = new Map<string, Readonly<Bounds>>();
  const frame = frameResolver();
  for (const id of new Set(ids)) {
    const node = region.getNode(id);
    const bounds = node && boundsOf(node, frame(node));
    if (bounds) snapshot.set(id, Object.freeze(bounds));
  }
  return snapshot;
}

/** Call after flushLayout(). Marked transforms settle at the DOM layout (identity). */
export function playMarkedLayout(region: Region, snapshot: MarkedLayoutSnapshot, duration: number,
  enterIds: readonly string[] = []): AnimationHandle | undefined {
  if (!Number.isFinite(duration) || duration < 0 || duration > 5000) throw new RangeError('Duration must be 0..5000 ms');
  const targets = new Map<string, ReadonlyMotionDocument['targets'][number]>();
  const timeline: ReadonlyMotionDocument['timeline'][number][] = [];
  function track(node: UINode, property: ReadonlyMotionDocument['timeline'][number]['property'], from: number, to: number) {
    let target = targets.get(node.id);
    if (!target) {
      target = { id: `t${targets.size}`, selector: { type: 'componentId', value: node.id } };
      targets.set(node.id, target);
    }
    timeline.push({ id: `k${timeline.length}`, targetId: target.id, property,
      keyframes: [{ at: 0, value: from }, { at: 1, value: to }] });
  }

  const current = frameResolver();
  const inverted = new Map<UINode, Frame>();
  const initial = frameResolver(inverted);
  // Parent-first planning lets intermediate unmarked containers inherit the solved frame.
  const candidates = [...snapshot].flatMap(([id, bounds]) => {
    const node = region.getNode(id);
    if (!node || !boundsOf(node, current(node))) return [];
    let depth = 0;
    for (let p = node.parent; p; p = p.parent) depth++;
    return [{ node, bounds, depth }];
  }).sort((a, b) => a.depth - b.depth);

  for (const { node, bounds } of candidates) {
    const p = initial(node.parent);
    if (!p) continue;
    const sx = bounds.width / node.layout.width, sy = bounds.height / node.layout.height;
    const values = [
      ['x', (bounds.x - p.x) / p.sx - node.layout.x, 0],
      ['y', (bounds.y - p.y) / p.sy - node.layout.y, 0],
      ['scaleX', sx / p.sx, 1], ['scaleY', sy / p.sy, 1],
    ] as const;
    if (!values.every(([, v]) => Number.isFinite(v) && Math.abs(v) <= 1_000_000) || !(sx > 0 && sy > 0)) continue;
    inverted.set(node, { x: bounds.x, y: bounds.y, sx, sy });
    for (const [key, from, to] of values) {
      if (from !== to || node.transform[key] !== to) track(node, `transform.${key}`, from, to);
    }
  }
  for (const id of new Set(enterIds)) {
    const node = region.getNode(id);
    if (node && boundsOf(node, current(node))) track(node, 'opacity', 0, node.opacity);
  }
  if (!timeline.length) return;
  const document: ReadonlyMotionDocument = {
    schemaVersion: '1.0', id: 'marked-layout', name: 'Marked layout transition', metadata: { source: 'manual' },
    defaults: { duration, easing: { type: 'preset', name: 'easeInOut' } }, targets: [...targets.values()], timeline,
  };
  return region.play(document);
}
