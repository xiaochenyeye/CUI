import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { UINode } from '@gpu-ui/scene';
import { material } from './particles-geometry';

const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** A right-facing Genie. Adjacent texture columns travel together, with the far edge leading. */
export function playDrawerReveal(trigger: HTMLElement, panel: HTMLElement, finish: () => void) {
  const media = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  if (media.matches || document.hidden) { finish(); return () => {}; }
  const end = panel.getBoundingClientRect();
  const source = trigger.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || !end.width || !end.height) { finish(); return () => {}; }
  const x0 = Math.min(source.right, end.right - 8), y0 = source.top + source.height / 2;
  const x = Math.floor(Math.min(x0, end.left));
  const y = Math.floor(Math.min(y0, end.top));
  const width = Math.ceil(end.right - x), height = Math.ceil(Math.max(end.bottom, y0) - y);
  const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1_000_000 / (width * height)));
  const texture = material(panel, end, dpr, false).canvas;
  canvas.width = Math.ceil(width * dpr);
  canvas.height = Math.ceil(height * dpr);
  canvas.dataset.drawerGenie = '';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'fixed', left: x+'px', top: y+'px', width: width+'px', height: height+'px', pointerEvents: 'none', zIndex: getComputedStyle(panel).zIndex });
  panel.before(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, -x*dpr, -y*dpr);
  const node = new UINode({ id: 'genie', type: 'container' });
  const runtime = new MotionRuntime(node);
  const handle = runtime.play({ schemaVersion: '1.0', id: 'drawer-genie', name: 'Drawer Genie', metadata: { source: 'manual' },
    defaults: { duration: 460, easing: { type: 'linear' } }, targets: [{ id: 'panel', selector: { type: 'componentId', value: 'genie' } }],
    timeline: [{ id: 'travel', targetId: 'panel', property: 'opacity', keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }] });
  // Blend a shallow initial tangent into a smooth shoulder at the broad end.
  const profile = (u: number) => 3 * (1 - u) ** 2 * u * .075 + u * u * (3 - 2 * u);
  const strips = Math.min(32, Math.ceil(end.width / 8));
  function paint(p: number) {
    ctx!.clearRect(x, y, width + 1, height + 1);
    const release = smooth((p - .58) / .42);
    const back = x0 + (end.left - x0) * release;
    const front = x0 + 2 + (end.right - x0 - 2) * smooth(p / .88);
    const span = front - back;
    const sweep = smooth(p / .78);
    const top = (amount: number) => y0 + (end.top - y0) * amount;
    const bottom = (amount: number) => y0 + (end.bottom - y0) * amount;
    const shoulder = release + (sweep - release) * .075;
    ctx!.save();
    ctx!.beginPath();
    ctx!.moveTo(back, top(release));
    ctx!.bezierCurveTo(back + span / 3, top(shoulder), front - span / 3, top(sweep), front, top(sweep));
    ctx!.lineTo(front, bottom(sweep));
    ctx!.bezierCurveTo(front - span / 3, bottom(sweep), back + span / 3, bottom(shoulder), back, bottom(release));
    ctx!.closePath();
    ctx!.clip();
    for (let i = 0; i < strips; i++) {
      const left = Math.round((back + span * i / strips) * dpr) / dpr;
      const right = Math.round((back + span * (i + 1) / strips) * dpr) / dpr;
      if (right <= left) continue;
      // Cover the entire curved clip within this column, including rounded raster bounds.
      const u = Math.min(1, ((right - back) + 1 / dpr) / span);
      const amount = release + (sweep - release) * profile(u);
      const y = top(amount) - 1 / dpr;
      ctx!.drawImage(texture, texture.width*i/strips, 0, texture.width/strips, texture.height,
        left, y, right-left, bottom(amount) + 1 / dpr - y);
    }
    ctx!.restore();
    canvas.dataset.progress = String(p);
  }
  let frame = 0, last = performance.now(), ended = false;
  let deadline = 0;
  const listeners = new AbortController();
  function cancel() {
    ended = true; clearTimeout(deadline); listeners.abort(); cancelAnimationFrame(frame); canvas.remove(); runtime.dispose(); node.destroy();
  }
  function settle() {
    if (ended) return;
    ended = true; cancelAnimationFrame(frame); clearTimeout(deadline); finish();
  }
  function tick(now: number) {
    runtime.update(Math.max(0, now - last)); last = now;
    if (handle.status === 'finished') { settle(); return; }
    try { paint(node.opacity); } catch { settle(); return; }
    frame = requestAnimationFrame(tick);
  }
  deadline = window.setTimeout(settle, 560);
  try { paint(0); frame = requestAnimationFrame(tick); } catch { cancel(); finish(); return () => {}; }
  const options = { signal: listeners.signal };
  media.addEventListener('change', settle, options);
  window.addEventListener('resize', settle, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); }, options);
  return cancel;
}
