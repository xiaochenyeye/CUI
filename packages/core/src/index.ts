import { UINode } from '@gpu-ui/scene';
import type { Renderer } from '@gpu-ui/renderer-core';
import { LayoutEngine } from '@gpu-ui/layout';
import { InteractionTracker } from '@gpu-ui/interaction';
import { InputController } from './input';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { MorphController } from '@gpu-ui/morph';
import { negotiateMotion, createMotionCapabilities, type CapabilityReport } from '@gpu-ui/motion-capabilities';
export { InputController } from './input';

/** Own resources in reverse acquisition order. Removing a registration transfers ownership. */
export class ResourceManager {
  private disposers = new Set<() => void>();
  private disposed = false;
  add(dispose: () => void): () => void {
    if (this.disposed) throw new Error('ResourceManager is destroyed');
    this.disposers.add(dispose);
    return () => { this.disposers.delete(dispose); };
  }
  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    const errors: unknown[] = [];
    for (const dispose of [...this.disposers].reverse()) {
      try { dispose(); } catch (error) { errors.push(error); }
    }
    this.disposers.clear();
    if (errors.length) throw new AggregateError(errors, 'Resource cleanup failed');
  }
}

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  renderer: Renderer;
  backend?: 'webgl' | 'webgpu';
  host?: HTMLElement;
  maxDpr?: number;
  autoStart?: boolean;
  /** Enable scene-owned DOM input. False retains adapter-native events for headless/custom hosts. */
  input?: boolean;
}
export interface FrameInfo { time: number; delta: number; frame: number }
export type EngineState = 'ready' | 'running' | 'stopped' | 'destroyed';

/** The engine owns one frame scheduler; adapters must never start their own ticker. */
export class Engine {
  readonly resources = new ResourceManager();
  readonly root = new UINode({ id: 'engine-root', type: 'container' });
  state: EngineState = 'ready';
  readonly viewport = { width: 1, height: 1, dpr: 1 };
  private raf: number | undefined;
  private previous: number | undefined;
  private time = 0;
  private frame = 0;
  private listeners = new Set<(frame: FrameInfo) => void>();
  readonly layout = new LayoutEngine();
  readonly interaction: InteractionTracker;
  readonly motion: MotionRuntime;
  readonly morph: MorphController;
  /** Motion/renderer snapshot; call again after renderer reinitialization. */
  get motionCapabilities() { return createMotionCapabilities(this.options.renderer.capabilities); }
  /** Static protocol/backend preflight; live Scene target resolution remains in MotionRuntime. */
  negotiateMotion(input: unknown): CapabilityReport {
    return negotiateMotion(input, this.motionCapabilities);
  }
  input: InputController | undefined;
  private constructor(readonly options: EngineOptions) {
    this.interaction = new InteractionTracker(this.root);
    this.resources.add(() => this.interaction.dispose());
    this.motion = new MotionRuntime(this.root);
    this.resources.add(() => this.motion.dispose());
    this.morph = new MorphController(this.root, this.motion);
    this.resources.add(() => this.morph.dispose());
  }

  static async create(options: EngineOptions): Promise<Engine> {
    if (!Number.isFinite(options.maxDpr ?? 2) || (options.maxDpr ?? 2) <= 0) throw new Error('maxDpr must be positive');
    const engine = new Engine(options);
    let rendererOwned = false;
    try {
      engine.measure();
      await options.renderer.init({ canvas: options.canvas, ...engine.viewport, resolution: engine.viewport.dpr, backend: options.backend ?? 'webgl', nativeEvents: options.input === false });
      engine.resources.add(() => options.renderer.destroy());
      rendererOwned = true;
      if (options.input !== false) {
        engine.input = new InputController(options.canvas, engine.root, () => engine.viewport);
        engine.resources.add(() => engine.input?.destroy());
      }
      const resize = () => engine.resize();
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(resize);
        observer.observe(options.host ?? options.canvas.parentElement ?? options.canvas);
        engine.resources.add(() => observer.disconnect());
      }
      window.addEventListener('resize', resize);
      engine.resources.add(() => window.removeEventListener('resize', resize));
      const visibility = () => { engine.previous = undefined; };
      document.addEventListener('visibilitychange', visibility);
      engine.resources.add(() => document.removeEventListener('visibilitychange', visibility));
      if (options.autoStart !== false) engine.start();
      return engine;
    } catch (error) {
      // init may fail after allocating a GPU context.
      try {
        engine.resources.destroy();
        if (!rendererOwned) options.renderer.destroy();
      } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Engine initialization and cleanup failed'); }
      throw error;
    }
  }
  private assertAlive(): void { if (this.state === 'destroyed') throw new Error('Engine is destroyed'); }
  private measure(): void {
    const { canvas, host, maxDpr = 2 } = this.options;
    const bounds = (host ?? canvas.parentElement ?? canvas).getBoundingClientRect();
    this.viewport.width = Math.max(1, bounds.width);
    this.viewport.height = Math.max(1, bounds.height);
    this.viewport.dpr = Math.min(maxDpr, Math.max(0.1, window.devicePixelRatio || 1));
  }
  resize(): void {
    this.assertAlive(); this.measure();
    this.options.renderer.resize(this.viewport.width, this.viewport.height, this.viewport.dpr);
    if (this.state !== 'running') this.render();
  }
  mount(node: UINode): void { this.assertAlive(); this.root.add(node); }
  /** Unmount preserves the subtree for later mounting. */
  unmount(node: UINode): void { this.assertAlive(); this.root.remove(node); }
  onFrame(listener: (frame: FrameInfo) => void): () => void {
    this.assertAlive(); this.listeners.add(listener); return () => { this.listeners.delete(listener); };
  }
  /** Register an interactive node for sequential keyboard focus and activation. */
  registerInteractive(node: UINode, label: string): () => void {
    this.assertAlive();
    return this.input?.register(node, label, input => this.activate(node, input)) ?? (() => {});
  }
  activate(node: UINode, input: 'pointer' | 'keyboard' | 'programmatic' = 'programmatic'): void {
    this.assertAlive();
    const activationRecord = this.interaction.record(node, { input });
    if (activationRecord) node.emit('activate', { input, activationRecord });
  }
  render(): void {
    this.assertAlive();
    this.root.layout.width = this.viewport.width; this.root.layout.height = this.viewport.height;
    this.layout.layout(this.root, this.viewport);
    this.motion.apply();
    this.morph.sync();
    this.input?.refresh();
    this.options.renderer.render(this.root);
  }
  start(): void {
    this.assertAlive(); if (this.state === 'running') return;
    this.state = 'running'; this.previous = undefined;
    const tick = (timestamp: number) => {
      if (this.state !== 'running') return;
      this.raf = undefined;
      try {
        if (!document.hidden) {
          // DPR can change without a host resize (moving between monitors).
          const dpr = Math.min(this.options.maxDpr ?? 2, Math.max(0.1, window.devicePixelRatio || 1));
          if (dpr !== this.viewport.dpr) this.resize();
          const delta = this.previous === undefined ? 0 : Math.min(100, Math.max(0, timestamp - this.previous));
          this.previous = timestamp; this.time += delta;
          this.motion.update(delta);
          const info = { time: this.time, delta, frame: ++this.frame };
          for (const listener of this.listeners) listener(info);
          if (this.state === 'running') this.render();
        } else this.previous = undefined;
      } catch (error) { this.stop(); throw error; }
      if (this.state === 'running') this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop(): void {
    this.assertAlive();
    if (this.raf !== undefined) cancelAnimationFrame(this.raf);
    this.raf = undefined; this.previous = undefined; this.state = 'stopped';
  }
  destroy(): void {
    if (this.state === 'destroyed') return;
    this.stop(); this.state = 'destroyed'; this.listeners.clear();
    try { this.resources.destroy(); } finally { this.root.destroy(); }
  }
}
export const createEngine = (options: EngineOptions): Promise<Engine> => Engine.create(options);
