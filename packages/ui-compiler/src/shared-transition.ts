import type { Bounds } from '@gpu-ui/scene';
import type { RegionHandle } from './index';
import { captureMarkedLayout, playMarkedLayout } from './layout-transition';

type Region = Pick<RegionHandle, 'getNode' | 'flushLayout' | 'play'>;

/** Shared names are local to a business entity. Scene IDs may differ between views. */
function markers(root: HTMLElement, entity: string) {
  const owners = [...root.querySelectorAll<HTMLElement>('[data-motion-entity]')];
  if (root.hasAttribute('data-motion-entity')) owners.unshift(root);
  const matches = owners.filter(node => node.dataset.motionEntity === entity);
  const shared = new Map<string, string>();
  const enter: string[] = [];
  const owner = matches[0];
  if (matches.length > 1) throw new Error(`Ambiguous motion entity: ${entity}`);
  if (owner) {
    for (const element of [owner, ...owner.querySelectorAll<HTMLElement>('[data-motion-shared], [data-motion-enter]')]) {
      if (element.closest('[data-motion-entity]') !== owner) continue;
      const id = element.dataset.motionId;
      const name = element.dataset.motionShared;
      if (!id) throw new Error(`Missing motion ID in ${entity}`);
      if (name !== undefined) {
        if (!name.trim() || shared.has(name)) throw new Error(`Invalid or duplicate shared marker in ${entity}: ${name}`);
        shared.set(name, id);
      }
      if (element.hasAttribute('data-motion-enter')) enter.push(id);
    }
  }
  return { shared, enter };
}

const pending = new WeakMap<Region, symbol>();

/** Capture presented bounds now. Only the newest pending transaction per region may commit. */
export function beginEntityTransition(region: Region, root: HTMLElement, entity: string) {
  const before = markers(root, entity).shared;
  const bounds = captureMarkedLayout(region, [...before.values()]);
  const token = Symbol();
  pending.set(region, token);

  return {
    cancel(): void {
      if (pending.get(region) === token) pending.delete(region);
    },
    commit(mutator: () => void, duration: number) {
      if (pending.get(region) !== token) return;
      pending.delete(region);
      mutator();
      region.flushLayout();
      if (root.parentElement?.dataset.gpuState !== 'ready') return;
      const after = markers(root, entity);
      const remapped = new Map<string, Readonly<Bounds>>();
      for (const [name, newId] of after.shared) {
        const oldId = before.get(name);
        const previous = oldId && bounds.get(oldId);
        if (previous) remapped.set(newId, previous);
      }
      const rootId = root.dataset.motionId;
      const enter = !remapped.size && rootId ? [rootId] : after.enter;
      return playMarkedLayout(region, remapped, duration, enter);
    },
  };
}

/** Synchronous shorthand for capturing and immediately committing a view change. */
export function transitionEntity(region: Region, root: HTMLElement, entity: string, commit: () => void, duration: number) {
  return beginEntityTransition(region, root, entity).commit(commit, duration);
}
