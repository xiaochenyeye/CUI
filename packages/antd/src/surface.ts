import type { MotionDocument, MotionProperty } from '@gpu-ui/motion-ir';
import { MotionRuntime, type AnimationHandle } from '@gpu-ui/motion-runtime';
import { PixiRenderer } from '@gpu-ui/renderer-pixi';
import { UINode } from '@gpu-ui/scene';

export interface ModalSurface {
  /** False after initialization failure, context loss, or disposal. */
  readonly available: boolean;
  /** Place the decoration between this dialog's mask and wrapper, preserving its stacking context. */
  attach(wrapper: HTMLElement): void;
  /** Rects are in viewport CSS pixels, in travel order (dialog → button when closing). */
  animate(from: DOMRectReadOnly, to: DOMRectReadOnly, opening: boolean, done: () => void): void;
  /** Abort without committing the abandoned DOM state or firing its callback. */
  cancel(): void;
  destroy(): void;
}

const button = { fill: 0x1677ff, radius: 6 };
const dialog = { fill: 0xffffff, radius: 8 };
const endpoint = (rect: DOMRectReadOnly, style: typeof button) => ({
  x: rect.left, y: rect.top, width: rect.width, height: rect.height, ...style,
});
type Shape = ReturnType<typeof endpoint>;
const channels: readonly [keyof Shape, MotionProperty][] = [
  ['x', 'transform.x'], ['y', 'transform.y'], ['width', 'bounds.width'],
  ['height', 'bounds.height'], ['radius', 'radius'], ['fill', 'fill.color'],
];
function transition(from: Shape, to: Shape, opening: boolean): MotionDocument {
  return {
    schemaVersion: '1.1', id: 'modal-transition', name: 'AntD shared surface', metadata: { source: 'manual' },
    defaults: { duration: opening ? 300 : 220, easing: { type: 'preset', name: 'easeInOut' } },
    targets: [{ id: 'surface', selector: { type: 'componentId', value: 'antd-modal-surface' } }],
    timeline: channels.map(([key, property]) => ({ id: key, property, targetId: 'surface',
      keyframes: [{ at: 0, value: from[key] }, { at: 1, value: to[key] }],
    })),
  };
}

/** Decorative only: AntD owns focus, keyboard, mask, portal, and all text. */
export async function createModalSurface(onUnavailable?: () => void): Promise<ModalSurface> {
  const canvas = document.createElement('canvas');
  canvas.dataset.modalSurface = '';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  canvas.style.cssText = 'display:none;position:fixed;top:0;left:0;pointer-events:none;z-index:1001;background:transparent';
  // Existing adapter's decoded-image mode clears to transparent. No images are requested.
  const renderer = new PixiRenderer(() => undefined);
  const node = new UINode({ type: 'rect', id: 'antd-modal-surface' });
  const runtime = new MotionRuntime(node);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let handle: AnimationHandle | undefined;
  let callback: (() => void) | undefined;
  let raf: number | undefined;
  let destroyed = false;
  const cancel = () => {
    callback = undefined;
    if (raf !== undefined) cancelAnimationFrame(raf);
    raf = undefined;
    handle?.cancel();
    handle = undefined;
    canvas.style.display = 'none';
    canvas.hidden = true;
  };
  const finish = () => { const done = callback; cancel(); done?.(); };
  const listeners = new AbortController();
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    listeners.abort();
    cancel();
    canvas.remove();
    runtime.dispose();
    node.destroy();
    renderer.destroy();
  };
  const gpuFailed = () => { const done = callback; try { destroy(); } finally { onUnavailable?.(); done?.(); } };
  try {
    await renderer.init({ canvas, width: 1, height: 1, resolution: 1, backend: 'webgl', nativeEvents: false });
    document.body.append(canvas);
    const opts = { signal: listeners.signal, passive: true };
    // Rects are snapshots; reveal native DOM rather than animating to stale coordinates.
    window.addEventListener('resize', finish, opts);
    window.addEventListener('scroll', finish, { ...opts, capture: true });
    window.visualViewport?.addEventListener('resize', finish, opts);
    window.visualViewport?.addEventListener('scroll', finish, opts);
    document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); }, opts);
    reduced.addEventListener('change', () => { if (reduced.matches) finish(); }, opts);
    canvas.addEventListener('webglcontextlost', gpuFailed, opts);
  } catch { try { destroy(); } catch { /* Some partially initialized backends cannot be destroyed. */ } }

  return {
    get available() { return !destroyed; },
    attach(wrapper) {
      if (destroyed) return;
      canvas.style.zIndex = getComputedStyle(wrapper).zIndex;
      wrapper.before(canvas);
    },
    animate(from, to, opening, done) {
      // Sample the last *painted* frame before cancelling; reverse never snaps back to a DOM endpoint.
      const start = handle ? { x: node.transform.x, y: node.transform.y, width: node.layout.width,
        height: node.layout.height, radius: node.style.radius, fill: node.style.fill } : endpoint(from, opening ? button : dialog);
      const end = endpoint(to, opening ? dialog : button);
      cancel();
      if (destroyed || reduced.matches || document.hidden || ![start, end].every(shape =>
        Object.values(shape).every(Number.isFinite) && shape.width > 0 && shape.height > 0)) { done(); return; }
      callback = done;
      try {
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4_000_000 / (w * h)), 4096 / Math.max(w, h));
        renderer.resize(w, h, dpr);
        handle = runtime.play(transition(start, end, opening));
        renderer.render(node);
        canvas.hidden = false;
        canvas.style.display = 'block';
        let previous = performance.now();
        const frame = (now: number) => {
          raf = undefined;
          try {
            runtime.update(Math.max(0, now - previous));
            previous = now;
            if (handle?.status === 'running') {
              renderer.render(node);
              raf = requestAnimationFrame(frame);
              return;
            }
          } catch { gpuFailed(); return; }
          finish();
        };
        raf = requestAnimationFrame(frame);
      } catch { gpuFailed(); }
    }, cancel, destroy,
  };
}
