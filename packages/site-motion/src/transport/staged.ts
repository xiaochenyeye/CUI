import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import { defineDissolveMotion } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { UINode } from '@gpu-ui/scene';
import { createStagedSurface } from './staged-render';

export type StagedResult = 'finished' | 'cancelled' | 'timeout' | 'fallback';
export type StagedPhase = 'departing' | 'waiting' | 'arriving' | StagedResult;
export interface StagedTransfer {
  readonly phase: StagedPhase;
  readonly finished: Promise<StagedResult>;
  attachTarget(target: HTMLElement): boolean;
  cancel(): void;
}
export interface StagedOptions { departureMs?: number; arrivalMs?: number; timeoutMs?: number }

// Each document has one navigation owner. Handles from an earlier navigation stay closed.
const owners = new WeakMap<Document, StagedTransfer>();

function visualOwner(el: HTMLElement) {
  const opacity = el.style.getPropertyValue('opacity');
  const priority = el.style.getPropertyPriority('opacity');
  const transition = el.style.getPropertyValue('transition-property');
  const transitionPriority = el.style.getPropertyPriority('transition-property');
  const full = Number(getComputedStyle(el).opacity);
  el.style.setProperty('transition-property', 'none', 'important');
  return {
    show(fraction: number) { el.style.setProperty('opacity', String(full * fraction), 'important'); },
    restore() {
      el.style.setProperty('opacity', opacity, priority);
      el.style.setProperty('transition-property', transition, transitionPriority);
    },
  };
}

/** Synchronously freezes the source. Supply the destination after its layout and images are ready. */
export function createStagedParticleTransfer(source: HTMLElement, options: StagedOptions = {}): StagedTransfer {
  const doc = source.ownerDocument, win = doc.defaultView;
  const { departureMs = 280, arrivalMs = 400, timeoutMs = 2500 } = options;
  for (const ms of [departureMs, arrivalMs, timeoutMs]) {
    if (!Number.isFinite(ms) || ms < 0 || ms > 60_000) throw new RangeError('Expected duration in [0, 60000] ms');
  }
  owners.get(doc)?.cancel();
  let phase: StagedPhase = 'departing', complete = false, raf = 0, timer = 0;
  let target: HTMLElement | undefined, surface: ReturnType<typeof createStagedSurface> | undefined;
  let srcStyle: ReturnType<typeof visualOwner> | undefined, dstStyle: ReturnType<typeof visualOwner> | undefined;
  let unsubscribe: (() => void) | undefined;
  const events = new AbortController();
  const node = new UINode({ id: 'staged-particles', type: 'rect' });
  const runtime = new MotionRuntime(node);
  const clock = runtime.play(defineDissolveMotion(node.id), { autoplay: false });
  let resolve!: (result: StagedResult) => void;
  const finished = new Promise<StagedResult>(r => { resolve = r; });
  function end(result: StagedResult) {
    if (complete) return;
    complete = true; phase = result;
    win?.cancelAnimationFrame(raf); win?.clearTimeout(timer);
    events.abort(); unsubscribe?.();
    dstStyle?.restore(); srcStyle?.restore(); surface?.dispose(); runtime.dispose(); node.destroy();
    if (owners.get(doc) === handle) owners.delete(doc);
    resolve(result);
  }
  function animate(arriving: boolean) {
    const began = win!.performance.now(), duration = arriving ? arrivalMs : departureMs;
    function tick(now: number) {
      if (complete) return;
      if (target && !target.isConnected) { end('cancelled'); return; }
      try {
        const p = duration ? Math.max(0, Math.min(1, (now-began)/duration)) : 1;
        clock.seek(p);
        if (arriving) {
          surface!.drawArrival(node.effectDissolve);
          const u = Math.max(0, Math.min(1, (p-.45)/.45));
          dstStyle!.show(u*u*(3-2*u));
        } else surface!.drawDeparture(node.effectDissolve);
        if (p < 1) { raf = win!.requestAnimationFrame(tick); return; }
        if (arriving) { raf = win!.requestAnimationFrame(() => end('finished')); return; }
        phase = 'waiting';
        if (target) arrive();
        else timer = win!.setTimeout(() => end('timeout'), timeoutMs);
      } catch { end('fallback'); }
    }
    tick(began);
  }
  function arrive() {
    win!.clearTimeout(timer);
    phase = 'arriving'; animate(true);
  }
  const handle: StagedTransfer = {
    get phase() { return phase; }, finished,
    cancel() { end('cancelled'); },
    attachTarget(el) {
      if (complete || target || el === source || el.ownerDocument !== doc || !el.isConnected) return false;
      const bounds = el.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return false;
      try {
        surface!.attachTarget(el); target = el; dstStyle = visualOwner(el); dstStyle.show(0);
        if (phase === 'waiting') arrive();
        return true;
      } catch { end('fallback'); return false; }
    },
  };
  owners.set(doc, handle);
  const quiet = win?.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  if (!win || !source.isConnected || !isCuiEnabled() || doc.hidden || quiet?.matches) { end('fallback'); return handle; }
  try {
    surface = createStagedSurface(source);
    srcStyle = visualOwner(source); srcStyle.show(0);
    const abort = () => end('cancelled');
    for (const event of ['resize','pagehide']) win.addEventListener(event, abort, {capture:true, passive:true, signal:events.signal});
    // Routers often restore scroll before mounting the new screen. The frozen source
    // lives in viewport space; only an already-measured destination can go stale.
    win.addEventListener('scroll', () => { if (target) abort(); }, {capture:true, passive:true, signal:events.signal});
    doc.addEventListener('visibilitychange', abort, {signal:events.signal});
    doc.addEventListener('webglcontextlost', e => { if ((e.target as HTMLElement)?.matches?.('canvas[data-staged-transfer]')) end('fallback'); }, {capture:true,signal:events.signal});
    quiet?.addEventListener('change', abort, {signal:events.signal});
    unsubscribe = subscribeCui(() => { if (!isCuiEnabled()) end('fallback'); });
    animate(false);
  } catch { end('fallback'); }
  return handle;
}
