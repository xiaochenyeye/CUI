/** Submit one opacity animation per group when playback starts or reverses. */
export function playParticleOpacity(groups: readonly { element: Element | null; start: number; end: number }[],
  from: number, to: number, duration: number, startTime: number) {
  const animations: Animation[] = [];
  for (const { element, start, end } of groups) {
    if (!element) continue;
    const thresholds = [start, end].filter(p => p > Math.min(from,to) && p < Math.max(from,to));
    if (to < from) thresholds.reverse();
    const frames = [from, ...thresholds, to].map(p => ({
      offset: (p-from)/(to-from),
      opacity: end === start ? Number(p >= end) : Math.max(0, Math.min(1, (p-start)/(end-start))),
    }));
    const animation = element.animate(frames, { duration, fill: 'both' });
    animation.startTime = startTime;
    animations.push(animation);
  }
  return () => animations.forEach(animation => animation.cancel());
}
