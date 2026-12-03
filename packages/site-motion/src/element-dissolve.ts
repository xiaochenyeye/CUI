import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import { defineDissolveMotion, MOTION_IR_LIMITS } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { createDissolveRenderer } from '@gpu-ui/renderer-pixi/dissolve';
import { UINode } from '@gpu-ui/scene';
import { capture, paint, visible } from './capture';

type Result = 'finished' | 'cancelled';
export interface ElementDissolveOptions {
  durationMs?: number;
  seed?: number;
  onFinish?: () => void;
}
export interface ElementDissolveHandle {
  finished: Promise<Result>;
  cancel(): void;
}
const active = new WeakMap<HTMLElement, ElementDissolveHandle>();

// Keep unrelated inline writes made by the application during playback.
function suppress(element: HTMLElement) {
  const before = element.getAttribute('style');
  const style = element.style;
  const properties = ['opacity', 'transition-property'] as const;
  const saved = properties.map(name => [style.getPropertyValue(name), style.getPropertyPriority(name)] as const);
  style.setProperty('transition-property', 'none', 'important');
  style.setProperty('opacity', '0', 'important');
  const applied = element.getAttribute('style');
  const inert = element.inert;
  element.inert = true;
  return () => {
    element.inert = inert;
    if (element.getAttribute('style') === applied) {
      if (before === null) element.removeAttribute('style');
      else element.setAttribute('style', before);
    } else {
      properties.forEach((name, i) => style.setProperty(name, ...saved[i]));
    }
  };
}

/** Dissolve one DOM element, committing `hidden` only at the endpoint. */
export function dissolveElement(element: HTMLElement, options: ElementDissolveOptions = {}): ElementDissolveHandle {
  active.get(element)?.cancel();
  const doc = element.ownerDocument;
  const win = doc.defaultView;
  let resolve!: (result: Result) => void;
  const finished = new Promise<Result>(done => { resolve = done; });
  let settled = false;
  let raf = 0;
  let canvas: HTMLCanvasElement | undefined;
  let renderer: ReturnType<typeof createDissolveRenderer> | undefined;
  let runtime: MotionRuntime | undefined;
  let node: UINode | undefined;
  let events: AbortController | undefined;
  let unsubscribe: (() => void) | undefined;
  let restore: (() => void) | undefined;
  function settle(result: Result) {
    if (settled) return;
    settled = true;
    active.delete(element);
    events?.abort();
    unsubscribe?.();
    if (raf) win?.cancelAnimationFrame(raf);
    canvas?.remove();
    if (result === 'finished') element.hidden = true;
    restore?.();
    runtime?.dispose();
    node?.destroy();
    try { renderer?.destroy(); } finally {
      canvas = renderer = runtime = node = restore = events = unsubscribe = undefined;
      if (result === 'finished' && options.onFinish) queueMicrotask(options.onFinish);
      resolve(result);
    }
  }
  const commit = () => settle('finished');
  const handle = { finished, cancel: () => settle('cancelled') };
  active.set(element, handle);
  try {
    const duration = options.durationMs ?? 450;
    if (!win || !isCuiEnabled() || doc.hidden || element.hidden || !(duration > 0) || !Number.isFinite(duration)) {
      commit(); return handle;
    }
    const media = win.matchMedia('(prefers-reduced-motion: reduce)');
    if (media.matches) { commit(); return handle; }
    const area = visible(element);
    if (!area) { commit(); return handle; }
    const { box } = area;
    const dpr = win.devicePixelRatio || 1;
    const padding = 32;
    const left = Math.floor((box.x - padding) * dpr) / dpr;
    const top = Math.floor((box.y - padding) * dpr) / dpr;
    const width = Math.ceil((box.x + box.w + padding - left) * dpr);
    const height = Math.ceil((box.y + box.h + padding - top) * dpr);
    if (width * height > 1_048_576 || Math.max(width, height) > 2048) { commit(); return handle; }
    const marks = capture(element, box);
    if (!marks.length) { commit(); return handle; }

    canvas = doc.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.dataset.siteMotion = 'element-dissolve';
    canvas.inert = true;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = `all:initial;position:fixed;display:block;pointer-events:none!important;z-index:var(--site-motion-z,999);left:${left}px;top:${top}px;width:${width/dpr}px;height:${height/dpr}px`;
    renderer = createDissolveRenderer(canvas);
    const source = doc.createElement('canvas');
    source.width = width;
    source.height = height;
    try {
      const ctx = source.getContext('2d');
      if (!ctx) { commit(); return handle; }
      ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
      paint(ctx, marks);
      renderer.upload(source);
    } finally { source.width = source.height = 1; }

    node = new UINode({ id: 'element-dissolve', type: 'rect', width: box.w, height: box.h });
    runtime = new MotionRuntime(node);
    const animation = runtime.play(defineDissolveMotion(node.id, Math.min(duration, MOTION_IR_LIMITS.maxDuration)));
    const rgb = area.base.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    const background: [number, number, number] = rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : [255, 255, 255];
    const drawOptions = { edge: 'element' as const, seed: (options.seed ?? 1061) >>> 0, originY: top + win.scrollY, background, dpr };
    renderer.draw(node, drawOptions);
    doc.body.append(canvas);
    restore = suppress(element);
    events = new AbortController();
    const listener = { signal: events.signal, passive: true, capture: true };
    for (const event of ['resize', 'scroll', 'pagehide']) win.addEventListener(event, commit, listener);
    canvas.addEventListener('webglcontextlost', commit, listener);
    doc.addEventListener('visibilitychange', commit, listener);
    media.addEventListener('change', commit, listener);
    unsubscribe = subscribeCui(() => { if (!isCuiEnabled()) commit(); });
    let last = win.performance.now();
    const frame = (now: number) => {
      if (settled) return;
      try {
        if (!element.isConnected || win.devicePixelRatio !== dpr) { commit(); return; }
        runtime!.update(Math.max(0, now - last));
        last = Math.max(last, now);
        if (animation.status !== 'running') { commit(); return; }
        renderer!.draw(node!, drawOptions);
        raf = win.requestAnimationFrame(frame);
      } catch { commit(); }
    };
    raf = win.requestAnimationFrame(frame);
  } catch { commit(); }
  return handle;
}
