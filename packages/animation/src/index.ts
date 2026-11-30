import { defineMotion, type EasingSpec, type MotionDocument, type MotionProperty, type MotionTarget } from '@gpu-ui/motion-ir';
export type { EasingSpec } from '@gpu-ui/motion-ir';

const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x));
const finite = (x: number): void => { if (!Number.isFinite(x)) throw new RangeError('Expected a finite number'); };

/** Pure, absolute-time easing. Progress is clamped; exact endpoints override spring/step discontinuities. */
export function evaluateEasing(spec: EasingSpec, progress: number, durationMs: number): number {
  finite(progress); finite(durationMs);
  if (durationMs < 0) throw new RangeError('durationMs must be non-negative');
  const p = clamp(progress);
  if (p === 0 || p === 1) return p;
  switch (spec.type) {
    case 'linear': return p;
    case 'preset':
      if (spec.name === 'easeIn') return p * p;
      if (spec.name === 'easeOut') return 1 - (1 - p) ** 2;
      return p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    case 'steps': return Math.min(spec.count, Math.floor(p * spec.count) + (spec.position === 'start' ? 1 : 0)) / spec.count;
    case 'cubicBezier': {
      const bezier = (t: number, a: number, b: number): number => 3 * (1-t)**2 * t * a + 3 * (1-t) * t*t * b + t**3;
      // Bisection is stable even when the x derivative vanishes (e.g. x1=x2=0).
      let lo = 0, hi = 1;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (bezier(mid, spec.x1, spec.x2) < p) lo = mid; else hi = mid;
      }
      return bezier((lo + hi) / 2, spec.y1, spec.y2);
    }
    case 'spring': {
      const { stiffness: k, damping: c, mass: m } = spec;
      const v = spec.initialVelocity ?? 0;
      const alpha = c / (2 * m), omega2 = k / m, t = p * durationMs / 1000;
      const discriminant = alpha * alpha - omega2;
      // Solve displacement y=x-1 with y(0)=-1 and x'(0)=initialVelocity.
      if (Math.abs(discriminant) <= 1e-12 * Math.max(1, omega2, alpha * alpha)) {
        return 1 + Math.exp(-alpha * t) * (-1 + (v - alpha) * t);
      }
      if (discriminant < 0) {
        const omega = Math.sqrt(-discriminant);
        return 1 + Math.exp(-alpha * t) * (-Math.cos(omega*t) + (v-alpha)/omega * Math.sin(omega*t));
      }
      const root = Math.sqrt(discriminant);
      // Stable slow root avoids catastrophic subtraction at high damping.
      const r1 = -omega2 / (alpha + root), r2 = -alpha - root;
      const a = (v + r2) / (r1 - r2), b = -1 - a;
      return 1 + a * Math.exp(r1*t) + b * Math.exp(r2*t);
    }
  }
}

export function interpolateNumber(from: number, to: number, progress: number): number {
  finite(from); finite(to); finite(progress);
  if (progress === 0) return from;
  if (progress === 1) return to;
  return from + (to - from) * progress;
}
/** Integer RGB, no packed-integer interpolation or gamma conversion; channels round and clamp. */
export function interpolateColor(from: number, to: number, progress: number): number {
  finite(progress);
  for (const color of [from, to]) if (!Number.isInteger(color) || color < 0 || color > 0xffffff) throw new RangeError('Expected integer RGB color');
  let result = 0;
  for (const shift of [16, 8, 0]) result += Math.round(clamp(interpolateNumber((from >> shift) & 255, (to >> shift) & 255, progress), 0, 255)) * 2 ** shift;
  return result;
}

export interface TweenOptions {
  id: string; name?: string; target: MotionTarget['selector']; property: MotionProperty;
  from: number; to: number; duration: number; easing?: EasingSpec;
}
export function tween(options: TweenOptions): MotionDocument {
  return defineMotion({
    schemaVersion: '1.1', id: options.id, name: options.name ?? options.id, metadata: { source: 'manual' },
    defaults: { duration: options.duration, easing: options.easing ?? { type: 'linear' } },
    targets: [{ id: 'target', selector: options.target }],
    timeline: [{ id: 'track', targetId: 'target', property: options.property, keyframes: [{ at: 0, value: options.from }, { at: 1, value: options.to }] }],
  });
}
export interface CompositionOptions { id: string; name?: string }
function compose(documents: MotionDocument[], options: CompositionOptions, sequential: boolean): MotionDocument {
  if (!Array.isArray(documents) || documents.length > 100) throw new RangeError('Composition requires an array of at most 100 documents');
  const sources = documents.map(defineMotion);
  const duration = sequential ? sources.reduce((sum, doc) => sum + doc.defaults.duration, 0) : Math.max(0, ...sources.map(doc => doc.defaults.duration));
  if (duration > 5000) throw new RangeError('Composition duration exceeds 5000ms');
  const output: MotionDocument = {
    schemaVersion: '1.1', id: options.id, name: options.name ?? options.id, metadata: { source: 'manual' },
    defaults: { duration, easing: { type: 'linear' } }, targets: [], timeline: [],
  };
  let offset = 0;
  sources.forEach((doc, i) => {
    if (duration > 0 && doc.defaults.duration === 0 && doc.timeline.length) throw new RangeError('Cannot flatten instantaneous tracks into a positive-duration composition');
    const ids = new Map<string, string>();
    doc.targets.forEach((target, j) => {
      const id = `d${i}-target${j}`; ids.set(target.id, id);
      output.targets.push({ id, selector: { ...target.selector } });
    });
    doc.timeline.forEach((track, j) => output.timeline.push({
      ...track, id: `d${i}-track${j}`, targetId: ids.get(track.targetId)!,
      keyframes: track.keyframes.map(frame => ({
        ...frame,
        at: duration === 0 ? frame.at : (offset + frame.at * doc.defaults.duration) / duration,
        easing: { ...(frame.easing ?? doc.defaults.easing) },
      })),
    }));
    if (sequential) offset += doc.defaults.duration;
  });
  // Preserve first/last activity boundaries. Runtime holds first before activation and last after completion,
  // and resolves non-overlapping tracks on the same actual target/property in chronological order.
  return defineMotion(output);
}
export function sequence(documents: MotionDocument[], options: CompositionOptions): MotionDocument { return compose(documents, options, true); }
export function parallel(documents: MotionDocument[], options: CompositionOptions): MotionDocument { return compose(documents, options, false); }
