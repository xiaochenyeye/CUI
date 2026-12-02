import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { UINode } from '@gpu-ui/scene';

/** Drive the leading edge and both content groups with one bounded IR clock. */
export function playDrawerReveal(paint: (progress: number) => void, finish: () => void) {
  const node = new UINode({ id: 'edge', type: 'container' });
  const runtime = new MotionRuntime(node);
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let ended = false;
  function cancel() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    media.removeEventListener('change', settle);
    document.removeEventListener('visibilitychange', visibility);
    runtime.dispose();
    node.destroy();
  }
  function settle() { cancel(); paint(1); finish(); }
  function visibility() { if (document.hidden) settle(); }
  if (media.matches || document.hidden) { settle(); return cancel; }
  const handle = runtime.play({ schemaVersion: '1.0', id: 'drawer-edge', name: 'Edge reveal', metadata: { source: 'manual' },
    defaults: { duration: 380, easing: { type: 'preset', name: 'easeOut' } },
    targets: [{ id: 'surface', selector: { type: 'componentId', value: 'edge' } }],
    timeline: [{ id: 'progress', targetId: 'surface', property: 'opacity', keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }],
  });
  let last = performance.now();
  function tick(now: number) {
    runtime.update(Math.max(0, now - last));
    last = now;
    if (handle.status === 'finished') { settle(); return; }
    paint(node.opacity);
    frame = requestAnimationFrame(tick);
  }
  paint(0);
  media.addEventListener('change', settle);
  document.addEventListener('visibilitychange', visibility);
  frame = requestAnimationFrame(tick);
  return cancel;
}
