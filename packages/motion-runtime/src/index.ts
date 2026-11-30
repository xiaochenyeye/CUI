import { defineMotion, parseMotionDocument, validateMotionDocument } from '@gpu-ui/motion-ir';
import type { MotionDocument, MotionProperty, MotionTarget, TimelineTrack } from '@gpu-ui/motion-ir';
import { evaluateEasing } from '@gpu-ui/animation';
import type { UINode } from '@gpu-ui/scene';
import { getPropertyBinding, normalizePropertyValue } from './properties';
import type { PropertyBinding } from './properties';
export * from './properties';

export type AnimationStatus = 'idle' | 'running' | 'paused' | 'finished' | 'cancelled';
export type ReadonlyMotionDocument = DeepReadonly<MotionDocument>;
type DeepReadonly<T> = T extends readonly (infer U)[] ? readonly DeepReadonly<U>[] : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;
export interface PlayOptions { autoplay?: boolean }
export interface AnimationHandle {
  readonly document: ReadonlyMotionDocument;
  readonly progress: number;
  readonly status: AnimationStatus;
  readonly error: Error | undefined;
  play(): this;
  pause(): this;
  resume(): this;
  reverse(): this;
  seek(progress: number): this;
  cancel(): this;
  finish(): this;
}
interface CompiledTrack { readonly track: TimelineTrack; readonly first: number; readonly last: number }
interface BindingGroup {
  readonly node: UINode;
  readonly binding: PropertyBinding;
  readonly baseline: number;
  readonly tracks: CompiledTrack[];
  lastValue?: number;
}
interface CompiledDocument { readonly targets: readonly UINode[]; readonly groups: readonly BindingGroup[] }
interface Sample { readonly group: BindingGroup; readonly value: number }
interface BoundsOverride { readonly binding: PropertyBinding; readonly value: number; readonly token: symbol }
const isBounds = (property: MotionProperty): boolean => property === 'bounds.width' || property === 'bounds.height';
const toError = (error: unknown): Error => error instanceof Error ? error : new Error(String(error));
function freezeJson<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeJson(child);
    Object.freeze(value);
  }
  return value;
}
function validatedCopy(input: unknown): MotionDocument {
  if (typeof input === 'string') return freezeJson(defineMotion(parseMotionDocument(input)));
  const result = validateMotionDocument(input);
  if (!result.valid) throw new Error(`Invalid MotionDocument:\n${result.errors.map(error => `- ${error}`).join('\n')}`);
  return freezeJson(defineMotion(input as MotionDocument));
}
function selectorMatches(node: UINode, target: MotionTarget): boolean {
  switch (target.selector.type) {
    case 'componentId': return node.id === target.selector.value;
    case 'morphId': return node.morphId === target.selector.value;
    case 'role': return node.role === target.selector.value;
  }
}
function trackValue(track: TimelineTrack, progress: number, document: MotionDocument): number {
  const frames = track.keyframes;
  if (progress <= frames[0].at) return frames[0].value;
  const last = frames[frames.length - 1];
  if (progress >= last.at) return last.value;
  for (let index = 1; index < frames.length; index++) {
    const to = frames[index], from = frames[index - 1];
    if (progress === to.at) return to.value;
    if (progress < to.at) {
      const local = (progress - from.at) / (to.at - from.at);
      const eased = evaluateEasing(from.easing ?? document.defaults.easing, local, (to.at - from.at) * document.defaults.duration);
      return getPropertyBinding(track.property).interpolate(from.value, to.value, eased);
    }
  }
  return last.value;
}
function samplesAt(handle: RuntimeHandle, progress: number): Sample[] {
  return handle.compiled.groups.map(group => {
    // The most recently started track owns the binding. Future tracks cannot overwrite its holds.
    let selected = group.tracks[0];
    for (const candidate of group.tracks) {
      if (progress < candidate.first) break;
      selected = candidate;
    }
    const track = selected.track;
    const interpolated = trackValue(track, progress, handle.motion);
    const composed = track.composite === 'add' ? group.baseline + interpolated
      : track.composite === 'multiply' ? group.baseline * interpolated : interpolated;
    return { group, value: normalizePropertyValue(group.binding, composed) };
  });
}

/** A single externally driven clock. No RAF, ticker, timeout or Promise is created here. */
export class MotionRuntime {
  private readonly handles = new Set<RuntimeHandle>();
  private readonly owners = new Map<UINode, Map<MotionProperty, RuntimeHandle>>();
  private readonly boundsOverrides = new Map<UINode, Map<MotionProperty, BoundsOverride>>();
  private disposed = false;
  constructor(readonly root: UINode) {}

  /** Running and paused handles; idle/finished/cancelled handles do not count. */
  get activeCount(): number {
    let count = 0;
    for (const handle of this.handles) if (handle.status === 'running' || handle.status === 'paused') count++;
    return count;
  }

  play(input: unknown, options: PlayOptions = {}): AnimationHandle {
    this.assertAlive();
    if (!options || typeof options !== 'object' || Array.isArray(options) || (options.autoplay !== undefined && typeof options.autoplay !== 'boolean')) {
      throw new Error('Motion play options.autoplay must be boolean');
    }
    const document = validatedCopy(input);
    const compiled = this.compile(document);
    const handle = new RuntimeHandle(this, document, compiled);
    // Calculate even for idle input, so invalid interpolation/baselines never displace an old owner.
    const initialProgress = document.defaults.duration === 0 && options.autoplay !== false ? 1 : 0;
    const initial = samplesAt(handle, initialProgress);
    this.assertTargets(compiled);
    this.acquire(handle);
    if (options.autoplay === false) return handle;
    handle.position = initialProgress;
    handle.elapsedMs = initialProgress * document.defaults.duration;
    handle.state = 'running';
    this.write(initial);
    if (document.defaults.duration === 0) this.complete(handle);
    return handle;
  }

  /** Advance running handles only. Invalid deltas fail before any time or scene mutation. */
  update(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) throw new Error('Motion deltaMs must be finite and non-negative');
    if (this.disposed) return;
    this.pruneOverrides();
    const batches: Array<{ handle: RuntimeHandle; samples: Sample[]; progress: number; elapsedMs: number; finished: boolean }> = [];
    for (const handle of [...this.handles]) {
      if (!this.checkTargets(handle)) continue;
      if (handle.state !== 'running') continue;
      const duration = handle.motion.defaults.duration;
      const elapsedMs = Math.max(0, Math.min(duration, handle.elapsedMs + handle.direction * deltaMs));
      const progress = duration === 0 ? (handle.direction === 1 ? 1 : 0) : elapsedMs / duration;
      try {
        batches.push({ handle, progress, elapsedMs, samples: samplesAt(handle, progress), finished: handle.direction === 1 ? progress === 1 : progress === 0 });
      } catch (error) { this.cancelHandle(handle, false, toError(error)); }
    }
    // All target checks and calculations precede writes, including all tracks within each handle.
    for (const batch of batches) {
      if (!this.checkTargets(batch.handle)) continue;
      batch.handle.position = batch.progress;
      batch.handle.elapsedMs = batch.elapsedMs;
      this.write(batch.samples);
      if (batch.finished) this.complete(batch.handle);
    }
  }

  /** Reapply current visual values after layout, without advancing time. Idle handles do not write. */
  apply(): void {
    if (this.disposed) return;
    this.pruneOverrides();
    const batches: Array<{ handle: RuntimeHandle; samples: Sample[] }> = [];
    for (const handle of [...this.handles]) {
      if (!this.checkTargets(handle) || handle.state === 'idle') continue;
      try { batches.push({ handle, samples: samplesAt(handle, handle.position) }); }
      catch (error) { this.cancelHandle(handle, false, toError(error)); }
    }
    for (const [node, properties] of this.boundsOverrides) {
      for (const snapshot of properties.values()) snapshot.binding.set(node, snapshot.value);
    }
    for (const batch of batches) if (this.checkTargets(batch.handle)) this.write(batch.samples);
  }

  /** Return finished/cancelled bounds to managed layout; active bindings still own their properties. */
  release(node: UINode, property?: MotionProperty): void {
    if (property === undefined) this.boundsOverrides.delete(node);
    else {
      const properties = this.boundsOverrides.get(node);
      properties?.delete(property);
      if (properties?.size === 0) this.boundsOverrides.delete(node);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    for (const handle of [...this.handles]) this.cancelHandle(handle, false);
    this.handles.clear(); this.owners.clear(); this.boundsOverrides.clear(); this.disposed = true;
  }

  /** @internal Handle controls share the same preflight/ownership path as new documents. */
  control(handle: RuntimeHandle, action: 'play' | 'resume' | 'reverse' | 'seek' | 'finish', progress?: number): void {
    if (handle.state === 'cancelled') return;
    this.assertAlive();
    if (action === 'resume' && (handle.state === 'running' || handle.state === 'finished')) return;
    if (action === 'play' && handle.state === 'running') return;
    let position = handle.position;
    let direction = handle.direction;
    let status: AnimationStatus = 'running';
    if (action === 'reverse') direction = direction === 1 ? -1 : 1;
    if (action === 'play' && handle.state === 'finished') position = direction === 1 ? 0 : 1;
    if (action === 'seek') {
      position = progress!;
      status = handle.state === 'running' ? 'running' : 'paused';
    }
    const finishing = action === 'finish' || (handle.motion.defaults.duration === 0 && action !== 'seek');
    if (finishing) position = direction === 1 ? 1 : 0;
    if (!this.checkTargets(handle)) return;
    // Samples must be valid before an old conflicting handle is cancelled or anything is written.
    const samples = samplesAt(handle, position);
    this.acquire(handle);
    handle.position = position; handle.elapsedMs = position * handle.motion.defaults.duration; handle.direction = direction; handle.state = status;
    this.write(samples);
    if (finishing) this.complete(handle);
  }

  /** @internal Cancellation is terminal and never rejects a Promise. */
  cancelHandle(handle: RuntimeHandle, preserveBounds = true, error?: Error): void {
    if (handle.state === 'cancelled') return;
    // Terminal handles no longer own bindings. They may only remove their own snapshot,
    // never resurrect stale bounds over a later owner (including after dispose/release).
    if (handle.state !== 'finished' && !this.disposed && preserveBounds && this.targetsAlive(handle.compiled)) this.rememberBounds(handle);
    else this.forgetBounds(handle);
    this.dropOwnership(handle);
    handle.state = 'cancelled';
    if (error) handle.failure = error;
  }

  private assertAlive(): void { if (this.disposed) throw new Error('MotionRuntime is disposed'); }
  private isMounted(node: UINode): boolean {
    if (this.root.destroyed || node.destroyed) return false;
    for (let current: UINode | null = node; current; current = current.parent) if (current === this.root) return true;
    return false;
  }
  private targetsAlive(compiled: CompiledDocument): boolean { return compiled.targets.every(node => this.isMounted(node)); }
  private assertTargets(compiled: CompiledDocument): void {
    if (!this.targetsAlive(compiled)) throw new Error('Motion target is destroyed or unmounted');
  }
  private checkTargets(handle: RuntimeHandle): boolean {
    if (this.targetsAlive(handle.compiled)) return true;
    this.cancelHandle(handle, false, new Error('Motion target is destroyed or unmounted'));
    return false;
  }
  private compile(document: MotionDocument): CompiledDocument {
    if (this.root.destroyed) throw new Error('Motion root is destroyed');
    const nodes: UINode[] = [];
    this.root.traverse(node => { if (!node.destroyed) nodes.push(node); });
    const targets = new Map<string, UINode>();
    for (const target of document.targets) {
      const matches = nodes.filter(node => selectorMatches(node, target));
      if (matches.length !== 1) throw new Error(`Motion target '${target.id}' must resolve to exactly one node (found ${matches.length})`);
      targets.set(target.id, matches[0]);
    }
    const byNode = new Map<UINode, Map<MotionProperty, BindingGroup>>();
    const groups: BindingGroup[] = [];
    for (const track of document.timeline) {
      const node = targets.get(track.targetId)!;
      const binding = getPropertyBinding(track.property);
      if (binding.kind === 'color' && track.composite !== undefined && track.composite !== 'replace') {
        throw new Error(`Motion color '${track.property}' only supports replace composite`);
      }
      let properties = byNode.get(node);
      if (!properties) byNode.set(node, properties = new Map());
      let group = properties.get(track.property);
      if (!group) {
        const baseline = binding.get(node);
        if (!Number.isFinite(baseline) || (binding.range && (baseline < binding.range[0] || baseline > binding.range[1])) || (binding.kind === 'color' && !Number.isInteger(baseline))) {
          throw new Error(`Motion baseline '${track.property}' is invalid`);
        }
        group = { node, binding, baseline, tracks: [] };
        properties.set(track.property, group); groups.push(group);
      }
      for (const frame of track.keyframes) {
        const value = track.composite === 'add' ? group.baseline + frame.value
          : track.composite === 'multiply' ? group.baseline * frame.value : frame.value;
        normalizePropertyValue(binding, value);
      }
      group.tracks.push({ track, first: track.keyframes[0].at, last: track.keyframes[track.keyframes.length - 1].at });
    }
    for (const group of groups) {
      group.tracks.sort((a, b) => a.first - b.first);
      for (let index = 1; index < group.tracks.length; index++) {
        const previous = group.tracks[index - 1], next = group.tracks[index];
        if (next.first < previous.last) throw new Error(`Overlapping motion tracks '${previous.track.id}' and '${next.track.id}' for node '${group.node.id}', property '${group.binding.property}'`);
      }
    }
    return { targets: [...new Set(targets.values())], groups };
  }
  private acquire(handle: RuntimeHandle): void {
    const conflicts = new Set<RuntimeHandle>();
    for (const group of handle.compiled.groups) {
      const previous = this.owners.get(group.node)?.get(group.binding.property);
      if (previous && previous !== handle) conflicts.add(previous);
    }
    for (const previous of conflicts) this.cancelHandle(previous);
    for (const group of handle.compiled.groups) {
      let properties = this.owners.get(group.node);
      if (!properties) this.owners.set(group.node, properties = new Map());
      properties.set(group.binding.property, handle);
      this.release(group.node, group.binding.property);
    }
    this.handles.add(handle);
  }
  private dropOwnership(handle: RuntimeHandle): void {
    this.handles.delete(handle);
    for (const group of handle.compiled.groups) {
      const properties = this.owners.get(group.node);
      if (properties?.get(group.binding.property) === handle) properties.delete(group.binding.property);
      if (properties?.size === 0) this.owners.delete(group.node);
    }
  }
  private write(samples: readonly Sample[]): void {
    for (const { group, value } of samples) {
      group.binding.set(group.node, value);
      group.lastValue = value;
    }
  }
  private complete(handle: RuntimeHandle): void {
    this.rememberBounds(handle);
    this.dropOwnership(handle);
    handle.state = 'finished';
  }
  private rememberBounds(handle: RuntimeHandle): void {
    for (const group of handle.compiled.groups) {
      if (!isBounds(group.binding.property) || group.lastValue === undefined || !this.isMounted(group.node)) continue;
      let properties = this.boundsOverrides.get(group.node);
      if (!properties) this.boundsOverrides.set(group.node, properties = new Map());
      properties.set(group.binding.property, { binding: group.binding, value: group.lastValue, token: handle.token });
    }
  }
  private forgetBounds(handle: RuntimeHandle): void {
    for (const group of handle.compiled.groups) {
      const properties = this.boundsOverrides.get(group.node);
      if (properties?.get(group.binding.property)?.token === handle.token) properties.delete(group.binding.property);
      if (properties?.size === 0) this.boundsOverrides.delete(group.node);
    }
  }
  private pruneOverrides(): void {
    for (const node of this.boundsOverrides.keys()) if (!this.isMounted(node)) this.boundsOverrides.delete(node);
  }
}

class RuntimeHandle implements AnimationHandle {
  state: AnimationStatus = 'idle';
  position = 0;
  elapsedMs = 0;
  direction: 1 | -1 = 1;
  failure: Error | undefined;
  readonly token = Symbol('motion bounds owner');
  constructor(private readonly runtime: MotionRuntime, readonly motion: MotionDocument, readonly compiled: CompiledDocument) {}
  get document(): ReadonlyMotionDocument { return this.motion; }
  get progress(): number { return this.position; }
  get status(): AnimationStatus { return this.state; }
  get error(): Error | undefined { return this.failure; }
  play(): this { this.runtime.control(this, 'play'); return this; }
  pause(): this { if (this.state === 'running') this.state = 'paused'; return this; }
  resume(): this { this.runtime.control(this, 'resume'); return this; }
  reverse(): this { this.runtime.control(this, 'reverse'); return this; }
  seek(progress: number): this {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) throw new Error('Motion seek progress must be finite and in [0, 1]');
    this.runtime.control(this, 'seek', progress); return this;
  }
  cancel(): this { this.runtime.cancelHandle(this); return this; }
  finish(): this { this.runtime.control(this, 'finish'); return this; }
}
