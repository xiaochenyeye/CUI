import { UINode } from '@gpu-ui/scene';
import type { EasingSpec, MotionDocument } from '@gpu-ui/motion-ir';
import type { AnimationHandle, MotionRuntime } from '@gpu-ui/motion-runtime';
import type { TransitionTransaction } from '@gpu-ui/interaction';
import { captureGeometry, createContentClone, type MorphGeometry } from './geometry';
import { createMorphDocument } from './compiler';
export * from './geometry';
export * from './compiler';

export interface MorphOptions {
  from?: UINode; to: UINode; transaction?: TransitionTransaction;
  duration?: number; easing?: EasingSpec; reducedMotion?: boolean;
  backdrop?: boolean;
}
export type MorphState = 'opening' | 'open' | 'closing' | 'closed' | 'cancelled';
interface Saved { node: UINode; visible: boolean; blocked: boolean; suppressed: boolean }
let nextId = 0;
/** Shared retained visual layer; every animated value is evaluated by the existing MotionRuntime. */
export class MorphController {
  private sessions = new Set<MorphSession>();
  private disposed = false;
  constructor(readonly root: UINode, readonly motion: MotionRuntime) {}
  open(options: MorphOptions): MorphSession {
    if (this.disposed) throw new Error('MorphController is disposed');
    const session = new MorphSession(this, options, `morph-${++nextId}`);
    // Validate and build before displacing another presentation.
    try { session.prepare(); } catch (error) { session.layer.destroy(); throw error; }
    for (const previous of [...this.sessions]) previous.cancel();
    this.sessions.add(session);
    try { session.begin(); } catch (error) { session.cancel(); throw error; }
    return session;
  }
  /** Called after managed layout and MotionRuntime.apply(), before rendering. */
  sync(): void { if (!this.disposed) for (const session of [...this.sessions]) session.sync(); }
  remove(session: MorphSession): void { this.sessions.delete(session); }
  dispose(): void { if (this.disposed) return; for (const session of [...this.sessions]) session.cancel(); this.disposed = true; }
}

export class MorphSession {
  state: MorphState = 'opening';
  readonly source: UINode | undefined;
  readonly target: UINode;
  readonly layer: UINode;
  readonly surface: UINode;
  readonly backdrop: UINode;
  readonly sourceContent: UINode;
  readonly targetContent: UINode;
  fallbackReason: string | undefined;
  private handle: AnimationHandle | undefined;
  private saved: Saved[] = [];
  private desiredOpen = true;
  private fromGeometry!: MorphGeometry;
  private toGeometry!: MorphGeometry;
  private sourceSize = { width: 1, height: 1 };
  private targetSize = { width: 1, height: 1 };
  private destinationKey = '';
  private preparedDocument!: MotionDocument;
  private duration: number;
  constructor(private controller: MorphController, private options: MorphOptions, readonly id: string) {
    if (options.transaction && (options.transaction.state === 'consumed' || options.transaction.state === 'cancelled')) throw new Error('Morph requires an unconsumed transaction');
    this.source = options.from ?? options.transaction?.source;
    this.target = options.to;
    this.duration = options.duration ?? 620;
    if (!Number.isFinite(this.duration) || this.duration < 0 || this.duration > 5000) throw new Error('Morph duration must be in [0,5000]');
    this.layer = new UINode({ id: `${id}-layer`, type: 'container' }); this.layer.zIndex = 1_000_000;
    this.backdrop = new UINode({ id: `${id}-backdrop`, type: 'rect', fill: 0x080d0c, interactive: true });
    this.backdrop.opacity = 0;
    this.surface = new UINode({ id: `${id}-surface`, type: 'rect', clip: true, eventBlocked: true });
    this.sourceContent = new UINode({ id: `${id}-source`, type: 'container' });
    this.targetContent = new UINode({ id: `${id}-target`, type: 'container' });
    this.surface.add(this.sourceContent).add(this.targetContent);
    this.layer.add(this.backdrop).add(this.surface);
  }
  get progress(): number { return this.handle?.progress ?? (this.state === 'open' ? 1 : 0); }
  get document(): AnimationHandle['document'] | undefined { return this.handle?.document; }
  get animationStatus(): AnimationHandle['status'] | undefined { return this.handle?.status; }
  private mounted(node: UINode | undefined): node is UINode {
    if (!node || node.destroyed) return false;
    for (let n: UINode | null = node; n; n = n.parent) if (n === this.controller.root) return !n.destroyed;
    return false;
  }
  prepare(): void {
    if (!this.mounted(this.target)) throw new Error('Morph target must be mounted in this Engine');
    if (this.source === this.target) throw new Error('Morph source and target must differ');
    // Ancestor/descendant pairs cannot be hidden independently.
    for (let n = this.target.parent; n; n = n.parent) if (n === this.source) throw new Error('Morph endpoints cannot contain one another');
    for (let n = this.source?.parent; n; n = n.parent) if (n === this.target) throw new Error('Morph endpoints cannot contain one another');
    if (this.source && !this.mounted(this.source)) {
      // Detached source is a supported fade fallback; foreign live roots must not be hidden.
      let top: UINode = this.source as UINode; while (top.parent) top = top.parent;
      if (top !== this.source && top !== this.controller.root) throw new Error('Morph source belongs to another Engine');
    }
    const to = captureGeometry(this.target, this.controller.root);
    this.toGeometry = to.geometry;
    this.targetSize = { width: Math.max(1, this.target.layout.width), height: Math.max(1, this.target.layout.height) };
    if (this.mounted(this.source)) {
      const from = captureGeometry(this.source, this.controller.root);
      this.fromGeometry = from.geometry;
      this.sourceSize = { width: Math.max(1, this.source.layout.width), height: Math.max(1, this.source.layout.height) };
      if (!from.supported || !to.supported) this.fallbackReason = from.reason ?? to.reason ?? 'Unsupported geometry';
    } else { this.fromGeometry = { ...to.geometry, opacity: 0 }; this.fallbackReason = 'Source unavailable: fade fallback'; }
    if (this.fallbackReason) this.fromGeometry = { ...this.toGeometry, opacity: 0 };
    try {
      if (this.source && this.mounted(this.source) && !this.fallbackReason) this.sourceContent.add(createContentClone(this.source, { idPrefix: `${this.id}-source-clone` }));
      this.targetContent.add(createContentClone(this.target, { idPrefix: `${this.id}-target-clone` }));
      this.preparedDocument = this.buildDocument(this.fromGeometry, this.toGeometry, this.options.reducedMotion ? 0 : this.duration);
    } catch (error) { this.layer.destroy(); throw error; }
  }
  begin(): void {
    if (this.options.transaction) this.options.transaction.bindTarget(this.target).consume();
    for (const node of [this.source, this.target]) if (node && this.mounted(node)) this.saved.push({ node, visible: node.visible, blocked: node.eventBlocked, suppressed: node.renderSuppressed });
    this.controller.root.add(this.layer);
    if (this.source && this.mounted(this.source)) { this.source.renderSuppressed = true; this.source.eventBlocked = true; }
    this.target.renderSuppressed = true; this.target.eventBlocked = true;
    this.sourceContent.opacity = 1; this.targetContent.opacity = 0;
    this.handle = this.controller.motion.play(this.preparedDocument);
    this.destinationKey = this.key(this.toGeometry);
    this.scaleContent(); this.sync();
  }
  private buildDocument(from: MorphGeometry, to: MorphGeometry, duration: number): MotionDocument {
    const document = createMorphDocument({ id: `${this.id}-motion`, surfaceId: this.surface.id, sourceContentId: this.sourceContent.id,
      targetContentId: this.targetContent.id, from, to, duration, ...(this.options.easing ? { easing: this.options.easing } : {}),
      backdropId: this.backdrop.id, backdropFrom: this.backdrop.opacity, backdropTo: this.desiredOpen && this.options.backdrop !== false ? .55 : 0 });
    if (!this.desiredOpen) for (const track of document.timeline) {
      if (track.targetId === 'sourceContent') track.keyframes = [{ at: 0, value: 0 }, { at: .65, value: 0 }, { at: 1, value: 1 }];
      if (track.targetId === 'targetContent') track.keyframes = [{ at: 0, value: 1 }, { at: .25, value: 0 }, { at: 1, value: 0 }];
    }
    return document;
  }
  private key(g: MorphGeometry): string { return `${g.x}/${g.y}/${g.width}/${g.height}/${g.radius}/${g.fill}/${g.opacity}`; }
  private currentGeometry(): MorphGeometry {
    return { x: this.surface.transform.x, y: this.surface.transform.y, width: this.surface.layout.width, height: this.surface.layout.height,
      radius: this.surface.style.radius, fill: this.surface.style.fill, opacity: this.surface.opacity };
  }
  private scaleContent(): void {
    this.sourceContent.transform.scaleX = this.surface.layout.width / this.sourceSize.width;
    this.sourceContent.transform.scaleY = this.surface.layout.height / this.sourceSize.height;
    this.targetContent.transform.scaleX = this.surface.layout.width / this.targetSize.width;
    this.targetContent.transform.scaleY = this.surface.layout.height / this.targetSize.height;
    this.backdrop.layout.width = this.controller.root.layout.width; this.backdrop.layout.height = this.controller.root.layout.height;
  }
  sync(): void {
    if (this.state === 'cancelled' || this.state === 'closed') return;
    if (!this.mounted(this.target)) { this.cancel(); return; }
    if (this.state === 'open') { this.scaleContent(); return; }
    if (this.handle?.status === 'cancelled') { this.cancel(); return; }
    const endpoint = this.desiredOpen ? this.target : this.source;
    if (this.mounted(endpoint)) {
      const capture = captureGeometry(endpoint, this.controller.root);
      const geometry = capture.geometry;
      if (this.key(geometry) !== this.destinationKey) {
        // Retarget from the displayed geometry, never from an obsolete source rectangle.
        const from = this.currentGeometry(); const sourceOpacity = this.sourceContent.opacity, targetOpacity = this.targetContent.opacity;
        const paused = this.handle?.status === 'paused';
        this.handle?.cancel();
        const document = this.buildDocument(from, geometry, this.options.reducedMotion ? 0 : Math.max(80, this.duration * (1 - (this.handle?.progress ?? 0))));
        for (const track of document.timeline) {
          if (track.targetId === 'sourceContent') track.keyframes[0].value = sourceOpacity;
          if (track.targetId === 'targetContent') track.keyframes[0].value = targetOpacity;
        }
        this.handle = this.controller.motion.play(document);
        if (paused) this.handle.pause();
        this.destinationKey = this.key(geometry);
      }
    }
    this.scaleContent();
    if (this.handle?.status === 'finished') this.handoff();
  }
  private handoff(): void {
    this.surface.renderSuppressed = true;
    this.layer.renderSuppressed = true;
    if (this.desiredOpen) {
      this.target.visible = true; this.target.renderSuppressed = false;
      this.target.eventBlocked = this.saved.find(s => s.node === this.target)?.blocked ?? false;
      this.state = 'open';
      // Drop proxy content and runtime overrides after the handoff. Rebuild only for close.
      this.surface.traverse(node => this.controller.motion.release(node));
      for (const child of [...this.sourceContent.children, ...this.targetContent.children]) child.destroy();
    } else {
      this.target.visible = false;
      this.target.renderSuppressed = this.saved.find(s => s.node === this.target)?.suppressed ?? false;
      this.target.eventBlocked = this.saved.find(s => s.node === this.target)?.blocked ?? false;
      if (this.source && this.mounted(this.source)) {
        const saved = this.saved.find(s => s.node === this.source);
        this.source.renderSuppressed = saved?.suppressed ?? false; this.source.eventBlocked = saved?.blocked ?? false;
      }
      this.state = 'closed'; this.cleanup(); this.controller.remove(this);
    }
  }
  close(): this {
    if (this.state === 'closed' || this.state === 'cancelled' || !this.desiredOpen) return this;
    this.desiredOpen = false;
    if (this.state === 'opening' && this.handle) {
      this.handle.reverse(); this.state = 'closing';
      this.destinationKey = this.mounted(this.source) ? this.key(captureGeometry(this.source, this.controller.root).geometry) : '';
      this.sync(); return this;
    }
    if (!this.mounted(this.target)) { this.cancel(); return this; }
    for (const child of [...this.sourceContent.children, ...this.targetContent.children]) child.destroy();
    if (this.source && this.mounted(this.source) && !this.fallbackReason) this.sourceContent.add(createContentClone(this.source, { idPrefix: `${this.id}-close-source` }));
    this.targetContent.add(createContentClone(this.target, { idPrefix: `${this.id}-close-target` }));
    this.targetSize = { width: Math.max(1, this.target.layout.width), height: Math.max(1, this.target.layout.height) };
    this.layer.renderSuppressed = false;
    this.surface.renderSuppressed = false;
    const from = captureGeometry(this.target, this.controller.root).geometry;
    const to = this.mounted(this.source) ? captureGeometry(this.source, this.controller.root).geometry : { ...from, opacity: 0 };
    this.target.renderSuppressed = true; this.target.eventBlocked = true;
    const document = this.buildDocument(from, to, this.options.reducedMotion ? 0 : this.duration);
    this.handle = this.controller.motion.play(document);
    this.destinationKey = this.key(to); this.state = 'closing'; this.sync(); return this;
  }
  reverse(): this {
    if (this.state === 'open') return this.close();
    if (this.state === 'closed' || this.state === 'cancelled' || !this.handle) return this;
    this.desiredOpen = !this.desiredOpen; this.handle.reverse();
    this.state = this.desiredOpen ? 'opening' : 'closing';
    const endpoint = this.desiredOpen ? this.target : this.source;
    this.destinationKey = this.mounted(endpoint) ? this.key(captureGeometry(endpoint, this.controller.root).geometry) : '';
    this.sync(); return this;
  }
  pause(): this { this.handle?.pause(); return this; }
  resume(): this { this.handle?.resume(); return this; }
  seek(progress: number): this {
    if (this.state !== 'opening' && this.state !== 'closing') return this;
    this.handle?.pause(); this.handle?.seek(progress); this.sync(); return this;
  }
  finish(): this {
    if (this.state !== 'opening' && this.state !== 'closing') return this;
    this.handle?.finish(); this.sync(); return this;
  }
  cancel(): this {
    if (this.state === 'cancelled' || this.state === 'closed') return this;
    this.handle?.cancel();
    for (const saved of this.saved) if (!saved.node.destroyed) {
      saved.node.visible = saved.visible; saved.node.eventBlocked = saved.blocked; saved.node.renderSuppressed = saved.suppressed;
    }
    this.state = 'cancelled'; this.cleanup(); this.controller.remove(this); return this;
  }
  private cleanup(): void {
    this.handle?.cancel();
    this.surface.traverse(node => this.controller.motion.release(node));
    this.controller.motion.release(this.backdrop); this.layer.destroy();
  }
}
