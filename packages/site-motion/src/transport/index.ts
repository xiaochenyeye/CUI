import { defineDissolveMotion } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { UINode } from '@gpu-ui/scene';
import { createParticlePainter } from './particles';
import { resolveRecipe } from './transition-recipe';
export { createStagedParticleTransfer } from './staged';
export type { StagedTransfer, StagedOptions, StagedPhase, StagedResult } from './staged';

export interface ParticleTransferOptions {
  keepTrigger?: boolean;
  /** Use one CSS pixel for each grain and cap the added arc to one CSS pixel. */
  pixelLocal?: boolean;
  zIndex?: number;
  /** A data-* attribute name or its camelCase dataset key. */
  marker?: string;
  recipe?: unknown;
}
export interface ParticleTransferCallbacks {
  frame?(progress: number, nativePanel: number, nativeButton: number, canvasOpacity: number): void;
  finish(): void;
}
export interface ParticleTransfer {
  play(open: boolean, callbacks: ParticleTransferCallbacks): void;
  rest(): void;
  moved(): boolean;
  dispose(): void;
}

const clamp = (p: number) => Math.max(0, Math.min(1, p));
const smooth = (p: number) => p * p * (3 - 2 * p);

/** Prepare both materials while the endpoints are measurable. Playback can outlive the target DOM. */
export function createParticleTransfer(source: HTMLElement, target: HTMLElement, options: ParticleTransferOptions = {}): ParticleTransfer {
  const doc = source.ownerDocument;
  const win = doc.defaultView;
  if (!win || target.ownerDocument !== doc || !source.isConnected || !target.isConnected) {
    throw Error('Particle endpoints must be attached to the same document');
  }
  const recipe = resolveRecipe(options.recipe, win.crypto.getRandomValues(new Uint32Array(1))[0]);
  const keepTrigger = options.keepTrigger === true;
  const bounds = () => [source, target].flatMap(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x, y, width, height];
  }).concat(win.innerWidth, win.innerHeight, win.devicePixelRatio);
  const initial = bounds();
  if (!initial.every(Number.isFinite)) throw Error('Invalid particle bounds');
  const canvas = doc.createElement('canvas');
  const marker = options.marker ?? 'particleTransfer';
  const attribute = marker.startsWith('data-') ? marker : 'data-' + marker.replace(/[A-Z]/g, s => '-' + s.toLowerCase());
  if (!/^data-[a-z][a-z0-9-]*$/.test(attribute)) throw Error('Invalid particle canvas marker');
  canvas.setAttribute(attribute, '');
  canvas.dataset.seed = String(recipe.particles.seed);
  canvas.inert = true;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;opacity:0';
  canvas.style.zIndex = String(options.zIndex ?? 30);
  const node = new UINode({ id: 'particle-transfer', type: 'rect' });
  const runtime = new MotionRuntime(node);
  let painter: ReturnType<typeof createParticlePainter> | undefined;
  let epoch = 0, raf = 0, deadline = 0, disposed = false;
  let fraction: number | undefined;

  function cancel() {
    ++epoch;
    win!.cancelAnimationFrame(raf);
    win!.clearTimeout(deadline);
  }
  function rest() {
    cancel();
    canvas.hidden = true;
    canvas.style.opacity = '0';
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    rest();
    canvas.remove();
    painter?.destroy();
    runtime.dispose();
    node.destroy();
  }
  try {
    doc.body.append(canvas);
    painter = createParticlePainter(canvas);
    painter.prepare(source, target, recipe, options.pixelLocal === true);
    const clock = runtime.play(defineDissolveMotion(node.id, 1000), { autoplay: false });
    rest();
    return {
      rest, dispose,
      moved: () => !disposed && source.isConnected && target.isConnected && bounds().some((v, i) => Math.abs(v - initial[i]) > .5),
      play(open, callbacks) {
        if (disposed) return;
        cancel();
        const token = epoch;
        const from = fraction ?? (open ? 0 : 1), to = open ? 1 : 0;
        const duration = Math.abs(to - from) * (open ? recipe.timing.openMs : recipe.timing.closeMs);
        const start = win.performance.now();
        canvas.hidden = false;
        function draw(p: number) {
          fraction = p;
          clock.seek(p);
          painter!.draw(node.effectDissolve, open, keepTrigger);
          const nativeButton = keepTrigger ? 1 : clamp((.16 - p) / .16);
          const nativePanel = keepTrigger ? smooth(clamp((p - .35) / .5)) : open ? smooth(clamp((p - .34) / .51)) : clamp((p - .8) / .2);
          // Popovers may remove their native panel before the first closing frame.
          const opacity = keepTrigger ? (open ? 1 - nativePanel : 1) : 1 - Math.max(nativePanel, nativeButton);
          canvas.style.opacity = String(opacity);
          callbacks.frame?.(p, nativePanel, nativeButton, opacity);
        }
        function finish() {
          if (epoch !== token) return;
          cancel();
          const completing = epoch;
          fraction = to;
          canvas.style.opacity = '0';
          try { callbacks.frame?.(to, to, keepTrigger ? 1 : 1 - to, 0); }
          finally { if (epoch === completing) callbacks.finish(); }
        }
        function tick(now: number) {
          if (token !== epoch) return;
          const t = duration > 0 ? clamp((now - start) / duration) : 1;
          if (t === 1 || doc.hidden) { finish(); return; }
          try { draw(from + (to - from) * t); }
          catch { finish(); return; }
          if (token === epoch) raf = win!.requestAnimationFrame(tick);
        }
        deadline = win.setTimeout(finish, duration + 160);
        tick(start);
      },
    };
  } catch (error) { dispose(); throw error; }
}
