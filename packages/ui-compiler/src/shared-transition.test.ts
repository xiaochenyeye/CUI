import { describe, expect, it, vi } from 'vitest';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { getWorldBounds, UINode } from '@gpu-ui/scene';
import { beginEntityTransition, transitionEntity } from './shared-transition';

function setup() {
  const scene = new UINode({ id: 'scene', type: 'container' });
  const runtime = new MotionRuntime(scene);
  const source = new UINode({ id: 'list', type: 'rect', width: 30, height: 10, x: 5 });
  const target = new UINode({ id: 'detail', type: 'rect', width: 90, height: 40 });
  target.layout.x = 100;
  scene.add(source);
  scene.add(target);
  const region = {
    getNode: (id: string) => [source, target].find(node => node.id === id),
    flushLayout: vi.fn(), play: vi.fn((doc: unknown) => runtime.play(doc)),
  };
  const owner = {
    dataset: { motionId: source.id, motionEntity: 'camera', motionShared: 'photo' },
    querySelectorAll: () => [], closest: (): unknown => owner, hasAttribute: () => false,
  };
  const host = { dataset: { gpuState: 'ready' } };
  const root = { dataset: {}, parentElement: host, querySelectorAll: () => [owner], hasAttribute: () => false } as unknown as HTMLElement;
  const mutate = vi.fn(() => { owner.dataset.motionId = target.id; });
  return { region, root, host, source, target, mutate };
}

describe('entity transitions', () => {
  it('captures in-flight geometry at begin and commits once across distinct scene IDs', () => {
    const { region, root, source, target, mutate } = setup();
    const before = getWorldBounds(source);
    const tx = beginEntityTransition(region, root, 'camera');
    source.transform.x += 64;
    const handle = tx.commit(mutate, 100)!;
    expect(getWorldBounds(target)).toEqual(before);
    expect(tx.commit(mutate, 100)).toBeUndefined();
    tx.cancel();
    handle.finish();
    expect(getWorldBounds(target).x).toBe(100);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(region.flushLayout).toHaveBeenCalledTimes(1);
  });

  it('allows only the newest pending transaction per region, even after stale cancellation', () => {
    const a = setup(), b = setup();
    const old = beginEntityTransition(a.region, a.root, 'other');
    const newest = beginEntityTransition(a.region, a.root, 'camera');
    const independent = beginEntityTransition(b.region, b.root, 'camera');
    old.cancel();
    expect(old.commit(a.mutate, 0)).toBeUndefined();
    expect(a.mutate).not.toHaveBeenCalled();
    expect(newest.commit(a.mutate, 100)).toBeDefined();
    expect(independent.commit(b.mutate, 100)).toBeDefined();
  });

  it('ignores late commits after explicit cancellation', () => {
    const { region, root, mutate } = setup();
    const tx = beginEntityTransition(region, root, 'camera');
    tx.cancel();
    tx.cancel();
    expect(tx.commit(mutate, 100)).toBeUndefined();
    expect(mutate).not.toHaveBeenCalled();
    expect(region.flushLayout).not.toHaveBeenCalled();
    expect(region.play).not.toHaveBeenCalled();
  });

  it('consumes the transaction before invoking a reentrant or throwing mutator', () => {
    const { region, root, mutate } = setup();
    const tx = beginEntityTransition(region, root, 'camera');
    expect(() => tx.commit(() => {
      tx.commit(mutate, 100);
      throw new Error('view failed');
    }, 100)).toThrow('view failed');
    expect(tx.commit(mutate, 100)).toBeUndefined();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('preserves synchronous shorthand and DOM fallback', () => {
    const { region, root, host, mutate } = setup();
    const old = beginEntityTransition(region, root, 'camera');
    expect(transitionEntity(region, root, 'camera', mutate, 0)?.status).toBe('finished');
    expect(old.commit(mutate, 0)).toBeUndefined();
    host.dataset.gpuState = 'fallback';
    expect(transitionEntity(region, root, 'camera', mutate, 0)).toBeUndefined();
    expect(mutate).toHaveBeenCalledTimes(2);
    expect(region.flushLayout).toHaveBeenCalledTimes(2);
    expect(region.play).toHaveBeenCalledTimes(1);
  });
});
