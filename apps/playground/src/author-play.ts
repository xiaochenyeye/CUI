import { isCuiEnabled, subscribeCui } from '../../../packages/antd/src/cui-switch';
import type { Clip } from '../../../packages/motion-author/src';
import { MOTION_IR_LIMITS, type Keyframe, type MotionDocument } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { UINode } from '@gpu-ui/scene';
import { createMeteorArt } from '../../../integrations/antd-docs/meteor-art.js';

interface TransitionOptions {
  clip: Clip;
  source: HTMLElement;
  target: HTMLElement;
  outgoing: HTMLElement;
  opening: boolean;
  signal?: AbortSignal;
}

const active = new WeakMap<HTMLElement, () => void>();
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
type Cleanup = (fn: () => void) => void;

// Restore only properties owned by this transition, including any inline priority.
function ownStyle(el: HTMLElement, name: string, value: string, cleanup: Cleanup) {
  const original = el.style.getPropertyValue(name);
  const priority = el.style.getPropertyPriority(name);
  cleanup(() => original ? el.style.setProperty(name, original, priority) : el.style.removeProperty(name));
  el.style.setProperty(name, value);
}

function overlay(stage: HTMLElement, cleanup: Cleanup) {
  const rect = stage.getBoundingClientRect();
  const el = stage.ownerDocument.createElement('div');
  el.inert = true;
  el.setAttribute('aria-hidden', 'true');
  el.dataset.authorTransition = '';
  el.style.cssText = `position:fixed;pointer-events:none;overflow:hidden;contain:strict;z-index:2147483646;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  stage.ownerDocument.body.append(el);
  cleanup(() => {
    el.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
    el.remove();
  });
  return { el, rect };
}

type Overlay = ReturnType<typeof overlay>;
function sharedVisual(layer: Overlay, from: HTMLElement, to: HTMLElement, role: 'surface' | 'cover' | 'title') {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  if (!a.width || !a.height || !b.width || !b.height) return;
  const start = getComputedStyle(from), end = getComputedStyle(to);
  // Only copy the visible surface, image and title. Never clone live controls or IDs.
  const el = layer.el.ownerDocument.createElement('div');
  el.style.cssText = `position:absolute;top:0;left:0;pointer-events:none;transform-origin:0 0;box-sizing:border-box;overflow:hidden;width:${a.width}px;height:${a.height}px;`;
  el.style.background = start.background;
  el.style.border = start.border;
  el.style.borderRadius = start.borderRadius;
  if (role === 'surface') el.style.boxShadow = start.boxShadow;
  if (role === 'cover') {
    const src = from.matches('img') ? from as HTMLImageElement : from.querySelector('img');
    if (src) {
      const img = layer.el.ownerDocument.createElement('img');
      img.alt = '';
      img.src = src.currentSrc || src.src;
      img.style.cssText = 'width:100%;height:100%;display:block';
      img.style.objectFit = getComputedStyle(src).objectFit;
      img.style.objectPosition = getComputedStyle(src).objectPosition;
      el.append(img);
    }
  } else if (role === 'title') {
    el.textContent = from.textContent;
    Object.assign(el.style, { font: start.font, color: start.color, letterSpacing: start.letterSpacing, textAlign: start.textAlign, whiteSpace: start.whiteSpace, padding: start.padding });
  }
  layer.el.append(el);
  const scaleX = b.width / a.width, scaleY = b.height / a.height;
  const fontScale = parseFloat(end.fontSize) / parseFloat(start.fontSize) || 1;
  return (p: number) => {
    const x = lerp(a.left, b.left, p) - layer.rect.left;
    const y = lerp(a.top, b.top, p) - layer.rect.top;
    const sx = lerp(1, role === 'title' ? fontScale : scaleX, p);
    const sy = lerp(1, role === 'title' ? fontScale : scaleY, p);
    el.style.transform = `translate3d(${x}px,${y}px,0) scale(${sx},${sy})`;
    el.style.opacity = String(clamp((1 - p) / .22));
  };
}

function meteor(layer: Overlay, incoming: HTMLElement, anchor: HTMLElement, duration: number, cleanup: Cleanup) {
  const { width, height, left, top } = layer.rect;
  const a = anchor.getBoundingClientRect(), b = incoming.getBoundingClientRect();
  const centerX = a.left + a.width * .5 - left;
  const centerY = a.top + a.height * .5 - top;
  const inside = centerX > 0 && centerX < width && centerY > 0 && centerY < height;
  // Navigation controls can sit outside the stage. Land inside the visible page.
  const hitX = inside ? centerX : width * .56;
  const hitY = inside ? centerY : height * .48;
  const x = left + hitX - b.left, y = top + hitY - b.top;
  const radius = Math.hypot(Math.max(Math.abs(x), Math.abs(b.width - x)), Math.max(Math.abs(y), Math.abs(b.height - y))) + 2;
  const art = createMeteorArt(layer.el, { width, height, launchX: -width * .16, launchY: -height * .2, hitX, hitY });
  const impact = .45;
  const flight = art.flight(duration * impact);
  flight.pause();
  cleanup(() => flight.cancel());
  ownStyle(incoming, 'clip-path', `circle(0px at ${x}px ${y}px)`, cleanup);
  let exploded = false;
  return (progress: number, reveal: number) => {
    if (!exploded) {
      flight.currentTime = Math.min(progress, impact) * duration;
      if (progress >= impact) {
        exploded = true;
        art.explode((1 - progress) * duration);
      }
    }
    incoming.style.clipPath = `circle(${radius * reveal}px at ${x}px ${y}px)`;
  };
}

/** Run after both sibling scenes are mounted and before paint. Completion and interruption both resolve. */
export async function playSceneTransition({ clip, source, target, outgoing, opening, signal }: TransitionOptions): Promise<void> {
  const stage = outgoing.parentElement;
  if (!stage) return;
  active.get(stage)?.();
  if (!isCuiEnabled()) return;
  const view = stage.ownerDocument.defaultView;
  const media = view?.matchMedia('(prefers-reduced-motion: reduce)');
  const duration = Math.min(MOTION_IR_LIMITS.maxDuration, clip.durationMs);
  let incoming = target;
  while (incoming.parentElement && incoming.parentElement !== stage) incoming = incoming.parentElement;
  if (!view || signal?.aborted || media?.matches || stage.ownerDocument.hidden || clip.effect === 'none' ||
      !Number.isFinite(duration) || duration <= 0 || incoming.parentElement !== stage || incoming === outgoing) return;

  await new Promise<void>((resolve, reject) => {
    const releases: Array<() => void> = [];
    const cleanup: Cleanup = fn => releases.push(fn);
    let frame = 0;
    let finished = false;
    const stop = () => {
      if (finished) return;
      finished = true;
      view.cancelAnimationFrame(frame);
      active.delete(stage);
      try { for (const release of releases.reverse()) release(); }
      finally { resolve(); }
    };
    active.set(stage, stop);
    cleanup(subscribeCui(() => { if (!isCuiEnabled()) stop(); }));
    const listeners = new AbortController();
    cleanup(() => listeners.abort());
    const options = { signal: listeners.signal };
    signal?.addEventListener('abort', stop, options);
    media?.addEventListener('change', stop, options);
    view.addEventListener('resize', stop, options);
    view.addEventListener('scroll', stop, { ...options, capture: true });
    stage.ownerDocument.addEventListener('visibilitychange', stop, options);

    try {
      const effect = clip.effect === 'meteor' && !incoming.animate ? 'fade' : clip.effect;
      const root = new UINode({ id: 'reveal', type: 'container' });
      const runtime = new MotionRuntime(root);
      cleanup(() => runtime.dispose());
      const frames: Keyframe[] = [{ at: 0, value: 0 }];
      if (effect === 'meteor') frames.push({ at: .45, value: 0 });
      frames.push({ at: 1, value: 1 });
      const motion: MotionDocument = {
        schemaVersion: '1.1', id: `author-${effect}`, name: 'Scene transition', metadata: { source: 'manual' },
        defaults: { duration, easing: { type: 'preset', name: effect === 'shared' ? 'easeInOut' : 'easeOut' } },
        targets: [{ id: 'page', selector: { type: 'componentId', value: root.id } }],
        timeline: [{ id: 'reveal', targetId: 'page', property: 'opacity', keyframes: frames }],
      };
      const handle = runtime.play(motion);
      let draw: (progress: number, reveal: number) => void;
      if (effect === 'meteor') {
        const layer = overlay(stage, cleanup);
        draw = meteor(layer, incoming, opening ? source : target, duration, cleanup);
      } else {
        const ghosts: Array<(p: number) => void> = [];
        if (effect === 'shared') {
          const layer = overlay(stage, cleanup);
          for (const role of ['surface', 'cover', 'title'] as const) {
            const selector = `[data-author-role="${role}"]`;
            const from = role === 'surface' ? source : source.querySelector<HTMLElement>(selector);
            const to = role === 'surface' ? target : target.querySelector<HTMLElement>(selector);
            if (!from || !to) continue;
            const project = sharedVisual(layer, from, to, role);
            if (project) {
              ghosts.push(project);
              if (role !== 'surface') {
                ownStyle(from, 'visibility', 'hidden', cleanup);
                const finalOpacity = Number(getComputedStyle(to).opacity);
                ownStyle(to, 'opacity', '0', cleanup);
                ghosts.push(p => { to.style.opacity = String(finalOpacity * clamp((p - .78) / .22)); });
              }
            }
          }
        }
        ownStyle(incoming, 'opacity', '0', cleanup);
        ownStyle(outgoing, 'opacity', '1', cleanup);
        draw = (_, p) => {
          incoming.style.opacity = String(p);
          outgoing.style.opacity = String(1 - p);
          for (const project of ghosts) project(p);
        };
      }
      draw(0, 0);
      let last = view.performance.now();
      const tick = (now: number) => {
        try {
          if (finished || !isCuiEnabled() || !stage.isConnected || !incoming.isConnected || !outgoing.isConnected) return stop();
          runtime.update(Math.max(0, now - last));
          last = Math.max(last, now);
          draw(handle.progress, root.opacity);
          if (handle.status === 'finished') stop();
          else frame = view.requestAnimationFrame(tick);
        } catch (error) { reject(error); stop(); }
      };
      frame = view.requestAnimationFrame(tick);
    } catch (error) { reject(error); stop(); }
  });
}
