import { tween } from '@gpu-ui/animation';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { UINode } from '@gpu-ui/scene';

/** Sample a linear motion track from slider or pointer input, including reverse seeks. */
export function createMotionProgress(options: { durationMs: number; frame: (progress: number) => void }) {
  const node = new UINode({ id: 'progress', type: 'container' });
  const runtime = new MotionRuntime(node);
  const track = tween({ id: 'scrub', target: { type: 'componentId', value: node.id },
    property: 'opacity', from: 0, to: 1, duration: options.durationMs, easing: { type: 'linear' } });
  const handle = runtime.play(track, { autoplay: false });
  return {
    seek(progress: number) {
      handle.seek(progress);
      if (!node.destroyed) options.frame(node.opacity);
    },
    destroy() { runtime.dispose(); node.destroy(); },
  };
}
