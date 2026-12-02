import { timed } from './particle-timing';
import { MotionRuntime, type AnimationHandle } from '@gpu-ui/motion-runtime';
import type { MotionDocument } from '@gpu-ui/motion-ir';
import { UINode } from '@gpu-ui/scene';
import { createParticlePainter } from './particles';
import { resolveRecipe, type ResolvedRecipe } from './transition-recipe';
export * from './transition-recipe';
export { playParticleOpacity } from './particle-opacity';

export interface TransitionPainter {
  prepare(source: HTMLElement, target: HTMLElement, recipe: ResolvedRecipe): void;
  draw(progress: number): void;
  destroy(): void;
}
export type PainterFactory = (canvas: HTMLCanvasElement) => TransitionPainter;
const extensions = new Map<string, PainterFactory>();
/** Associate a trusted effect implementation with a resolved preset's ID. */
export function registerTransitionPainter(id: string, factory: PainterFactory) {
  if (!id || typeof factory !== 'function' || extensions.has(id)) throw new Error('Invalid or duplicate painter registration');
  extensions.set(id, factory);
  return () => { if (extensions.get(id) === factory) extensions.delete(id); };
}
export interface ParticleTransitionOptions {
  source: HTMLElement;
  target: HTMLElement;
  wrapper: HTMLElement;
  recipe?: unknown;
  onProgress?(progress: number): void;
  onPlayback?(from: number, to: number, duration: number, startTime: number): void;
  onEndpoint(open: boolean): void;
  onFallback?(reason: string): void;
}

/** The host commits its native endpoint then calls release() from a layout effect. */
export function createParticleTransition(options: ParticleTransitionOptions) {
  const { source, target, wrapper } = options;
  const recipe = resolveRecipe(options.recipe);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas = source.ownerDocument.createElement('canvas');
  canvas.dataset.particleTransition = '';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;visibility:hidden';
  canvas.style.zIndex = getComputedStyle(wrapper).zIndex;
  const root = new UINode({ id: 'progress', type: 'container' });
  const runtime = new MotionRuntime(root);
  let painter: TransitionPainter | undefined;
  let failed = false;
  let proxy: HTMLDivElement | undefined;
  let fromBox: DOMRect | undefined;
  let toBox: DOMRect | undefined;
  let fromColor = '', toColor = '';
  function prepareFallback() {
    fromBox = source.getBoundingClientRect();
    toBox = target.getBoundingClientRect();
    fromColor = getComputedStyle(source).backgroundColor;
    toColor = getComputedStyle(target).backgroundColor;
    proxy = document.createElement('div');
    proxy.setAttribute('aria-hidden', 'true');
    proxy.style.cssText = 'position:fixed;pointer-events:none;';
    proxy.style.zIndex = getComputedStyle(wrapper).zIndex;
    wrapper.before(proxy);
  }
  function draw(at: number) {
    if (painter) { painter.draw(at); return; }
    if (!proxy || !fromBox || !toBox) return;
    const t = at * at * (3 - 2 * at);
    const lerp = (a: number, b: number) => `${a + (b - a) * t}px`;
    Object.assign(proxy.style, { left: lerp(fromBox.left, toBox.left), top: lerp(fromBox.top, toBox.top),
      width: lerp(fromBox.width, toBox.width), height: lerp(fromBox.height, toBox.height), borderRadius: lerp(6, 8),
      backgroundColor: `color-mix(in srgb, ${fromColor} ${(1 - t) * 100}%, ${toColor})` });
  }
  let dead = false;
  let progress: number | undefined;
  let destination = 0;
  let frame = 0;
  let handle: AnimationHandle | undefined;
  const events = new AbortController();
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    handle?.cancel();
    handle = undefined;
  }
  function endpoint() {
    stop();
    progress = destination;
    options.onProgress?.(progress);
    options.onEndpoint(destination === 1);
  }
  function release() {
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.style.visibility = 'hidden';
    const oldPainter = painter;
    painter = undefined;
    oldPainter?.destroy();
    proxy?.remove(); proxy = undefined;
    const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.remove(); canvas = replacement;
  }
  function failure(error: unknown) {
    failed = true;
    options.onFallback?.(error instanceof Error ? error.message : String(error));
    endpoint();
  }
  const settle = () => { if (frame) endpoint(); };
  const listen = { passive: true, signal: events.signal };
  window.addEventListener('resize', settle, listen);
  window.addEventListener('scroll', settle, { ...listen, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); }, listen);
  reduced.addEventListener('change', () => { if (reduced.matches) settle(); }, listen);
  function lost() { if (!dead && painter) failure('WebGL context lost'); }
  function play(open: boolean) {
    if (dead) return;
    stop();
    destination = open ? 1 : 0;
    progress ??= open ? 0 : 1;
    if (failed || reduced.matches || document.hidden || progress === destination) { endpoint(); return; }
    try {
      if (!painter && !proxy) {
        wrapper.before(canvas);
        try {
          painter = timed('renderer-init', () => (extensions.get(recipe.id) ?? createParticlePainter)(canvas));
          painter.prepare(source, target, recipe);
          canvas.addEventListener('webglcontextlost', lost, listen);
        } catch (error) {
          release();
          prepareFallback();
          options.onFallback?.(`已使用表面形变 · ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      const duration = (open ? recipe.timing.openMs : recipe.timing.closeMs) * Math.abs(destination - progress);
      if (duration < 1) { endpoint(); return; }
      const motion: MotionDocument = { schemaVersion: '1.0', id: 'effect-progress', name: recipe.id, metadata: { source: 'manual' },
        defaults: { duration: Math.ceil(duration), easing: { type: 'linear' } },
        targets: [{ id: 'clock', selector: { type: 'componentId', value: 'progress' } }],
        timeline: [{ id: 'phase', targetId: 'clock', property: 'opacity', keyframes: [{ at: 0, value: progress }, { at: 1, value: destination }] }] };
      handle = runtime.play(motion);
      const initial = progress;
      timed('first-draw', () => draw(initial));
      canvas.style.visibility = 'visible';
      Reflect.set(canvas, 'cuiProgress', progress);
      options.onProgress?.(progress);
      let previous = Number(document.timeline.currentTime ?? performance.now());
      options.onPlayback?.(progress, destination, Math.ceil(duration), previous);
      const tick = (now: number) => {
        try {
          runtime.update(Math.max(0, now - previous));
          previous = now;
          progress = root.opacity;
          draw(progress);
          Reflect.set(canvas, 'cuiProgress', progress);
          options.onProgress?.(progress);
          if (handle?.status === 'running') frame = requestAnimationFrame(tick);
          else endpoint();
        } catch (error) { failure(error); }
      };
      frame = requestAnimationFrame(tick);
    } catch (error) { failure(error); }
  }
  return { play, release, destroy() {
    if (dead) return;
    dead = true;
    events.abort(); stop(); release(); canvas.remove(); runtime.dispose(); root.destroy();
  } };
}
