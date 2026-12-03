import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import { defineDissolveMotion } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { createDissolveRenderer } from '@gpu-ui/renderer-pixi/dissolve';
import { UINode } from '@gpu-ui/scene';
import { visible } from './capture';

let stopActive: (() => void) | undefined;

/** Play a decorative material contour while the real element retains focus and hit testing. */
export function pulse(element: HTMLElement | null, kind: 'gather' | 'burst'): void {
  stopActive?.();
  if (!element || !isCuiEnabled()) return;
  const doc = element.ownerDocument;
  const win = doc.defaultView;
  if (!win || doc.hidden) return;
  const media = win.matchMedia('(prefers-reduced-motion: reduce)');
  if (media.matches) return;
  const area = visible(element);
  if (!area) return;
  const style = win.getComputedStyle(element);
  if (style.visibility !== 'visible' || Number(style.opacity) === 0) return;

  const { x, y, w, h } = area.box;
  const padding = 60;
  const width = w + 2 * padding, height = h + 2 * padding;
  // Budget the padded overlay, even for a full-width card on a high-DPI screen.
  const dpr = Math.min(win.devicePixelRatio || 1, 2, 2048 / width, 2048 / height, Math.sqrt(524288 / (width * height)));
  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  canvas.dataset.siteMotion = `pulse-${kind}`;
  canvas.inert = true;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = `all:initial;display:block;position:fixed;pointer-events:none!important;opacity:0;z-index:var(--site-motion-z,999);left:${x - padding}px;top:${y - padding}px;width:${width}px;height:${height}px`;
  let renderer: ReturnType<typeof createDissolveRenderer> | undefined;
  const node = new UINode({ id: 'element-pulse', type: 'rect', width: w, height: h });
  const runtime = new MotionRuntime(node);
  const events = new AbortController();
  let unsubscribe: (() => void) | undefined;
  let raf = 0;
  function stop() {
    if (stopActive !== stop) return;
    stopActive = undefined;
    events.abort();
    unsubscribe?.();
    win!.cancelAnimationFrame(raf);
    canvas.remove();
    runtime.dispose();
    node.destroy();
    renderer?.destroy();
  }
  stopActive = stop;
  try {
    const source = doc.createElement('canvas');
    source.width = canvas.width;
    source.height = canvas.height;
    const ctx = source.getContext('2d');
    if (!ctx) { stop(); return; }
    ctx.scale(source.width / width, source.height / height);
    ctx.strokeStyle = style.color;
    const accent = style.getPropertyValue('--site-motion-accent').trim();
    if (accent) ctx.strokeStyle = accent;
    const radius = Math.min(w / 2, h / 2, parseFloat(style.borderTopLeftRadius) || 0);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(padding - 2, padding - 2, w + 4, h + 4, radius + 2);
    ctx.stroke();
    try {
      renderer = createDissolveRenderer(canvas);
    } catch (error) {
      // A shader/link failure can happen after the renderer has obtained its context.
      const gl = canvas.getContext('webgl2');
      if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
      throw error;
    }
    try { renderer.upload(source); } finally { source.width = source.height = 1; }
    const animation = runtime.play(defineDissolveMotion(node.id, 420));
    if (kind === 'gather') animation.seek(1).reverse();
    const drawOptions = { edge: 'element' as const, originY: y + win.scrollY - padding,
      background: [0, 0, 0] as const, seed: 6127, dpr };
    renderer.draw(node, drawOptions);
    const opts = { signal: events.signal, passive: true, capture: true };
    for (const event of ['resize', 'scroll', 'pagehide']) win.addEventListener(event, stop, opts);
    doc.addEventListener('visibilitychange', stop, opts);
    media.addEventListener('change', stop, opts);
    canvas.addEventListener('webglcontextlost', stop, opts);
    unsubscribe = subscribeCui(() => { if (!isCuiEnabled()) stop(); });
    // Append to the top layer if the control lives in a native modal/popover.
    (element.closest('dialog[open], [popover]:popover-open') || doc.body).append(canvas);
    let last = win.performance.now();
    const frame = (now: number) => {
      if (stopActive !== stop) return;
      try {
        if (!element.isConnected) { stop(); return; }
        runtime.update(Math.max(0, now - last));
        last = Math.max(last, now);
        if (animation.status !== 'running') { stop(); return; }
        renderer!.draw(node, drawOptions);
        const t = kind === 'burst' ? animation.progress : 1 - animation.progress;
        canvas.style.opacity = String(Math.min(1, t / 0.12, (1 - t) / 0.18));
        raf = win.requestAnimationFrame(frame);
      } catch { stop(); }
    };
    raf = win.requestAnimationFrame(frame);
  } catch { stop(); }
}
