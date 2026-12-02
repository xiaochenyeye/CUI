// Keep the last sample of each phase visible in Chrome Performance's Timings track.
export function timed<T>(phase: string, work: () => T): T {
  const start = performance.now();
  try { return work(); } finally {
    const name = `CUI Modal / ${phase}`;
    performance.clearMeasures(name);
    performance.measure(name, { start, end: performance.now() });
  }
}
