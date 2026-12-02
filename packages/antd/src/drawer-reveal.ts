const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** Animate the native surface using a fixed set of browser-interpolated keyframes. */
export function playDrawerReveal(trigger: HTMLElement, panel: HTMLElement, finish: () => void) {
  const media = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const surface = panel.firstElementChild;
  if (!(surface instanceof HTMLElement) || media.matches || document.hidden) {
    finish();
    return () => {};
  }
  const end = surface.getBoundingClientRect();
  const from = trigger.getBoundingClientRect();
  if (!end.width || !end.height) { finish(); return () => {}; }
  const tip = Math.min(from.right, end.right - 2);
  const anchor = Math.min(1, Math.max(0, (from.top + from.height / 2 - end.top) / end.height));
  const frames: Keyframe[] = [];
  for (let step = 0; step <= 20; step++) {
    const t = step / 20;
    const release = smooth((t - .45) / .55);
    const leadingEdge = smooth(t / .88);
    const left = tip + (end.left - tip) * release;
    const right = tip + 2 + (end.right - tip - 2) * leadingEdge;
    const height = .005 + .995 * smooth(t / .82);
    const top: string[] = [], bottom: string[] = [];
    for (let column = 0; column <= 16; column++) {
      const u = column / 16;
      const flare = release + (1 - release) * (smooth(u) + .225 * u * (1 - u) ** 2);
      top.push(`${100*u}% ${(100*anchor*(1-flare)).toFixed(2)}%`);
      bottom.push(`${100*u}% ${(100*(anchor+(1-anchor)*flare)).toFixed(2)}%`);
    }
    frames.push({ offset: t, transformOrigin: `0 ${anchor*100}%`,
      transform: `translateX(${left-end.left}px) scale(${(right-left)/end.width},${height})`,
      clipPath: `polygon(${top.concat(bottom.reverse()).join(',')})` });
  }
  const animation = surface.animate(frames, { duration: 360, fill: 'both' });
  const mask = panel.closest('.ant-drawer')?.querySelector('.cui-genie-mask');
  const maskAnimation = mask?.animate([{ opacity: 0 }, { opacity: 1, offset: .75 }, { opacity: 1 }], { duration: 360, fill: 'both' });
  // Both effects use exactly the same document timeline timestamp, including on a warm portal.
  const startTime = document.timeline.currentTime;
  if (startTime !== null) {
    animation.startTime = startTime;
    if (maskAnimation) maskAnimation.startTime = startTime;
  }
  panel.dataset.drawerGenie = '';
  const listeners = new AbortController();
  let settled = false;
  function settle() { if (!settled) { settled = true; finish(); } }
  const deadline = setTimeout(settle, 460);
  animation.onfinish = settle;
  animation.oncancel = settle;
  media.addEventListener('change', settle, { signal: listeners.signal });
  window.addEventListener('resize', settle, { signal: listeners.signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); }, { signal: listeners.signal });
  return () => {
    settled = true;
    clearTimeout(deadline);
    listeners.abort();
    animation.oncancel = null;
    animation.cancel();
    maskAnimation?.cancel();
    delete panel.dataset.drawerGenie;
  };
}
