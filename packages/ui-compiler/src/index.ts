import { MotionRuntime, type AnimationHandle } from '@gpu-ui/motion-runtime';
import { PixiRenderer } from '@gpu-ui/renderer-pixi';
import type { UINode } from '@gpu-ui/scene';
import { createCompileSession, isTextMutation } from './session';
export { compileRegion, type SceneIRv1, type CompileResult, type CompileDiagnostic, type SceneNodeV1 } from './compile';
import { Projection } from './projection';

export { captureRegion } from './capture';
export { beginEntityTransition, transitionEntity } from './shared-transition';
export { captureMarkedLayout, playMarkedLayout } from './layout-transition';
export type { CapturedBox } from './capture';

export interface RegionHandle {
  readonly stats: Readonly<{ renders: number; captures: number; created: number }>;
  getNode(id: string): UINode | undefined;
  invalidate(): void;
  /** Commit a DOM layout change synchronously before starting its visual transition. */
  flushLayout(): void;
  play(document: unknown): AnimationHandle;
  destroy(): void;
}

const owners = new WeakSet<HTMLElement>();
const MAX_PIXELS = 8_388_608;

/** The host reserves the source's layout box. Critical CSS controls first visibility. */
export async function mountRegion(host: HTMLElement, signal?: AbortSignal): Promise<RegionHandle> {
  signal?.throwIfAborted();
  if (owners.has(host)) throw new Error('Region is already mounted');
  const root = host.querySelector<HTMLElement>(':scope > [data-gpu-root]');
  if (!root || host.children.length !== 1) {
    host.dataset.gpuState = 'fallback';
    throw new Error('Expected one direct data-gpu-root child');
  }
  owners.add(host);
  host.dataset.gpuState = 'pending';
  delete host.dataset.gpuReason;
  const compiler = createCompileSession(root);
  let textChanges: Set<HTMLElement> | undefined;
  const projection = new Projection();
  const motion = new MotionRuntime(projection.root);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.pointerEvents = 'none';
  host.append(canvas);
  const decoded = new Map<string, HTMLImageElement>();
  const renderer = new PixiRenderer(url => decoded.get(url));
  const listeners = new AbortController();
  let observer: MutationObserver | undefined;
  let resize: ResizeObserver | undefined;
  let frame = 0;
  let previousTime: number | undefined;
  let disposed = false;
  let dirty = true;
  let captures = 0;
  let renders = 0;
  let viewport = '';
  let active: AnimationHandle | undefined;

  function restore(reason?: string): void {
    if (disposed) return;
    disposed = true;
    host.dataset.gpuState = reason ? 'fallback' : 'dom';
    if (reason) host.dataset.gpuReason = reason;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    resize?.disconnect();
    listeners.abort();
    motion.dispose();
    canvas.remove();
    owners.delete(host);
    try { renderer.destroy(); } finally { projection.root.destroy(); decoded.clear(); }
  }

  function size() {
    const { width, height } = root!.getBoundingClientRect();
    // Supersample small desktop text without exceeding the existing GPU budget.
    const resolution = Math.min(2, Math.sqrt(MAX_PIXELS / (width * height)), 8192 / Math.max(width, height));
    if (!Number.isFinite(width + height) || resolution < 1 || width <= 0 || height <= 0 ||
        Math.max(width, height) * resolution > 8192 || width * height * resolution ** 2 > MAX_PIXELS) {
      throw new Error('Region exceeds the canvas size budget or has no layout box');
    }
    return { width, height, resolution };
  }

  function capture(): void {
    if (root!.parentElement !== host || host.children.length !== 2 || !host.isConnected) {
      throw new Error('Region host or source structure changed');
    }
    const result = compiler.compile(textChanges);
    textChanges = new Set();
    if (!result.ok) {
      const diagnostic = result.diagnostics[0];
      throw new Error(`${diagnostic.code} [${diagnostic.nodeId ?? 'region'}]: ${diagnostic.message}`);
    }
    captures++;
    const images = root!.querySelectorAll<HTMLImageElement>('img');
    decoded.clear();
    let texturePixels = 0;
    for (const img of images) {
      texturePixels += img.naturalWidth * img.naturalHeight;
      if (texturePixels > MAX_PIXELS) throw new Error('Region exceeds the total texture budget');
      decoded.set(img.currentSrc || img.src, img);
    }
    projection.patch(result.ir);
    const { width, height, resolution } = size();
    const key = `${width}/${height}/${resolution}`;
    if (viewport !== key) {
      renderer.resize(width, height, resolution);
      viewport = key;
    }
  }

  function paint(time: number): void {
    frame = 0;
    if (disposed) return;
    try {
      if (dirty) { dirty = false; capture(); }
      motion.update(previousTime === undefined ? 0 : Math.min(100, time - previousTime));
      motion.apply();
      renderer.render(projection.root);
      renders++;
      previousTime = time;
      if (active?.status === 'running') schedule();
      else previousTime = undefined;
    } catch (error) { restore(String(error)); }
  }

  function schedule(): void {
    if (!frame && !disposed) frame = requestAnimationFrame(paint);
  }
  function invalidate(): void { textChanges = undefined; dirty = true; schedule(); }

  function mutationBatch(records: MutationRecord[]): void {
    for (const record of records) {
      if (!textChanges) break;
      if (!isTextMutation(record)) { textChanges = undefined; break; }
      const element = record.target.nodeType === 1 ? record.target as HTMLElement : record.target.parentElement;
      if (element) textChanges.add(element);
    }
    dirty = true;
    schedule();
  }

  // Release ownership synchronously, even if a framework unmounts during GPU init.
  signal?.addEventListener('abort', () => restore(), { once: true, signal: listeners.signal });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const initialize = async () => {
      const initial = size();
      await renderer.init({ canvas, ...initial, backend: 'webgl', nativeEvents: false });
      if (disposed) return;
      const images = root.querySelectorAll('img');
      if (images.length > 64) throw new Error('Too many image resources');
      await Promise.all([...images].map(img => img.decode()));
      if (disposed) return;
      capture();
      renderer.render(projection.root);
      renders++;
      dirty = false;
      host.dataset.gpuState = 'ready';
      observer = new MutationObserver(mutationBatch);
      observer.observe(root, { attributes: true, childList: true, characterData: true, subtree: true });
      resize = new ResizeObserver(invalidate);
      resize.observe(root);
      // overflow:hidden containers can still scroll programmatically. Element scroll does not bubble.
      root.addEventListener('scroll', invalidate, { capture: true, passive: true, signal: listeners.signal });
      window.addEventListener('resize', invalidate, { signal: listeners.signal });
      document.fonts?.addEventListener('loadingdone', invalidate, { signal: listeners.signal });
      canvas.addEventListener('webglcontextlost', () => restore('WebGL context lost'), { signal: listeners.signal });
    };
    await Promise.race([initialize(), new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error('GPU first frame timed out')), 4000);
    })]);
    signal?.throwIfAborted();
  } catch (error) { restore(String(error)); throw error; }
  finally { clearTimeout(timeout); }

  return {
    get stats() { return { captures, renders, created: projection.created }; },
    getNode: id => projection.nodes.get(id),
    invalidate,
    flushLayout() {
      if (disposed) return;
      observer?.takeRecords();
      textChanges = undefined;
      try {
        capture();
        dirty = false;
        schedule();
      } catch (error) { restore(String(error)); }
    },
    play(document) {
      if (disposed) throw new Error('Region has been disposed');
      const next = motion.play(document);
      active?.cancel();
      active = next;
      schedule();
      // Controls can be called after the region has gone idle (e.g. seek or reverse).
      const control = (action: () => void): AnimationHandle => {
        if (!disposed && active === next) {
          action();
          previousTime = undefined;
          schedule();
        }
        return handle;
      };
      const handle: AnimationHandle = {
        get progress() { return next.progress; },
        get status() { return next.status; },
        get error() { return next.error; },
        get document() { return next.document; },
        play: () => control(() => next.play()),
        resume: () => control(() => next.resume()),
        pause: () => control(() => next.pause()),
        reverse: () => control(() => next.reverse()),
        seek: progress => control(() => next.seek(progress)),
        finish: () => control(() => next.finish()),
        cancel: () => control(() => next.cancel()),
      };
      return handle;
    },
    destroy: () => restore(),
  };
}
