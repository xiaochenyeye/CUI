import { describe, expect, it, vi } from 'vitest';
import { UINode } from '@gpu-ui/scene';
import { parallel, sequence, tween } from '@gpu-ui/animation';
import { defineDissolveMotion } from '@gpu-ui/motion-ir';
import type { EasingSpec, MotionDocument, MotionProperty, TimelineTrack } from '@gpu-ui/motion-ir';
import { MotionRuntime, PROPERTY_REGISTRY, getPropertyBinding } from './index';

function fixture() {
  const root = new UINode({ id: 'root', type: 'container' });
  const node = new UINode({ id: 'box', type: 'rect', x: 10, y: 20, width: 40, height: 50, radius: 3, fill: 0xff0000, morphId: 'shape', role: 'button' });
  root.add(node);
  return { root, node, runtime: new MotionRuntime(root) };
}
function document(property: MotionProperty = 'transform.x', from = 0, to = 100, easing: EasingSpec = { type: 'linear' }): MotionDocument {
  return tween({ id: 'move', target: { type: 'componentId', value: 'box' }, property, from, to, duration: 1000, easing });
}
function extraTrack(source: MotionDocument, property: MotionProperty, from = 0, to = 100): MotionDocument {
  source.timeline.push({ id: `extra-${source.timeline.length}`, targetId: source.targets[0].id, property, keyframes: [{ at: 0, value: from }, { at: 1, value: to }] });
  return source;
}

describe('closed property registry', () => {
  it('exposes all explicit get/set/interpolate bindings, never object paths', () => {
    const { node } = fixture();
    expect(Object.keys(PROPERTY_REGISTRY)).toHaveLength(11);
    for (const entry of Object.values(PROPERTY_REGISTRY)) {
      const value = entry.kind === 'color' ? 0x123456 : 0.5;
      entry.set(node, value);
      expect(entry.get(node)).toBe(value);
    }
    expect(PROPERTY_REGISTRY).toBe(Object.freeze(PROPERTY_REGISTRY));
    expect(Object.isFrozen(PROPERTY_REGISTRY['transform.x'])).toBe(true);
    expect(() => getPropertyBinding('__proto__' as MotionProperty)).toThrow(/Unsupported/);
    expect(() => PROPERTY_REGISTRY.opacity.set(node, Number.NaN)).toThrow(/finite/);
  });
  it('uses RGB channel interpolation instead of packed integer interpolation', () => {
    const { node, runtime } = fixture();
    runtime.play(document('fill.color', 0xff0000, 0x0000ff));
    runtime.update(500);
    expect(node.style.fill).toBe(0x800080);
  });
});

describe('untrusted input and atomic compilation', () => {
  it('accepts JSON text and isolates/freezes the validated document', () => {
    const { node, runtime } = fixture();
    const source = document();
    const handle = runtime.play(source);
    source.timeline[0].keyframes[1].value = 900;
    expect(Object.isFrozen(handle.document)).toBe(true);
    expect(Object.isFrozen(handle.document.timeline[0].keyframes)).toBe(true);
    runtime.update(500);
    expect(node.transform.x).toBe(50);
    runtime.play(JSON.stringify(document('transform.y'))).finish();
    expect(node.transform.y).toBe(100);
  });
  it.each(['manual', 'ai', 'imported'] as const)('does not trust metadata source %s', source => {
    const { node, runtime } = fixture();
    const input: any = document(); input.metadata.source = source;
    input.timeline[0].property = 'style.__proto__.polluted';
    expect(() => runtime.play(input)).toThrow(/Invalid MotionDocument/);
    expect(node.transform.x).toBe(10);
    expect(runtime.activeCount).toBe(0);
  });
  it('rejects malformed/unknown input and accessors without invoking getters or mutating scene', () => {
    const { node, runtime } = fixture();
    const getter = vi.fn(() => 'manual');
    const accessors: any = document(); Object.defineProperty(accessors.metadata, 'source', { get: getter, enumerable: true });
    for (const value of [null, undefined, [], {}, '{bad json', accessors, { ...document(), timing: { delay: 4 } }]) {
      expect(() => runtime.play(value)).toThrow();
      expect(node.transform.x).toBe(10);
    }
    expect(getter).not.toHaveBeenCalled();
  });
  it('resolves componentId, morphId and role selectors to exactly one mounted node', () => {
    const { root, node, runtime } = fixture();
    for (const selector of [{ type: 'componentId', value: 'box' }, { type: 'morphId', value: 'shape' }, { type: 'role', value: 'button' }] as const) {
      const input = document(); input.targets[0].selector = selector;
      runtime.play(input).cancel();
      root.add(new UINode({ id: 'box', type: 'rect', morphId: 'shape', role: 'button' }));
      expect(() => runtime.play(input)).toThrow(/exactly one.*found 2/);
      root.remove(root.children[1]);
    }
    const missing = document(); missing.targets[0].selector.value = 'missing';
    expect(() => runtime.play(missing)).toThrow(/found 0/);
    expect(node.transform.x).toBe(0);
  });
  it('validates unused target declarations too', () => {
    const { node, runtime } = fixture();
    const input = document(); input.targets.push({ id: 'unused', selector: { type: 'role', value: 'missing' } });
    expect(() => runtime.play(input)).toThrow(/unused.*exactly one/);
    expect(node.transform.x).toBe(10);
  });
  it('detects overlapping actual node/property aliases before cancelling an old handle', () => {
    const { node, runtime } = fixture();
    const old = runtime.play(document()); runtime.update(200);
    const input = document();
    input.targets.push({ id: 'alias', selector: { type: 'morphId', value: 'shape' } });
    input.timeline.push({ ...input.timeline[0], id: 'duplicate', targetId: 'alias', keyframes: input.timeline[0].keyframes.map(frame => ({ ...frame })) });
    expect(() => runtime.play(input)).toThrow(/Overlapping/);
    expect(old.status).toBe('running'); expect(node.transform.x).toBe(20);
    runtime.update(100); expect(node.transform.x).toBeCloseTo(30);
  });
  it('rejects endpoint composite overflow before taking ownership or writing another property', () => {
    const { node, runtime } = fixture(); node.transform.x = Number.MAX_VALUE;
    const old = runtime.play(document('transform.x', 0, 100), { autoplay: false });
    const input = extraTrack(document('transform.y'), 'transform.x', 1, 2); input.timeline[1].composite = 'multiply';
    expect(() => runtime.play(input)).toThrow(/finite/); expect(old.status).toBe('idle');
    expect(node.transform.x).toBe(Number.MAX_VALUE); expect(node.transform.y).toBe(20);
  });
  it('preflights every track/baseline and illegal color composite before writing any track', () => {
    const { node, runtime } = fixture();
    const input = extraTrack(document(), 'fill.color', 0, 0xffffff);
    input.timeline[1].composite = 'add';
    expect(() => runtime.play(input)).toThrow(/only supports replace/);
    expect(node.transform.x).toBe(10); expect(node.style.fill).toBe(0xff0000);
    node.opacity = Number.NaN;
    expect(() => runtime.play(extraTrack(document(), 'opacity', 0, 1))).toThrow(/baseline/);
    expect(node.transform.x).toBe(10);
  });
});

describe('single external clock and deterministic handles', () => {
  it('starts at first frame, advances only by update, clamps endpoints, and releases finished handles', () => {
    const { node, runtime } = fixture();
    const handle = runtime.play(document());
    expect(handle.status).toBe('running'); expect(handle.progress).toBe(0); expect(runtime.activeCount).toBe(1);
    expect(node.transform.x).toBe(0);
    runtime.update(250); expect(handle.progress).toBe(0.25); expect(node.transform.x).toBe(25);
    runtime.update(10_000); expect(handle.progress).toBe(1); expect(handle.status).toBe('finished'); expect(node.transform.x).toBe(100);
    expect(runtime.activeCount).toBe(0);
    node.transform.x = 123; runtime.update(100); runtime.apply(); expect(node.transform.x).toBe(123);
  });
  it('finishes exactly after duration split into repeated updates', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document());
    for (let frame = 0; frame < 10; frame++) runtime.update(100);
    expect(handle.progress).toBe(1); expect(handle.status).toBe('finished'); expect(node.transform.x).toBe(100);
  });
  it('creates no scheduler and does not advance paused handles during apply', () => {
    const raf = vi.fn(), timer = vi.spyOn(globalThis, 'setTimeout');
    vi.stubGlobal('requestAnimationFrame', raf);
    try {
      const { node, runtime } = fixture(); const handle = runtime.play(document());
      handle.pause(); runtime.update(600); runtime.apply();
      expect(handle.progress).toBe(0); expect(node.transform.x).toBe(0);
      expect(raf).not.toHaveBeenCalled(); expect(timer).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); timer.mockRestore(); }
  });
  it('supports idle play, pause/resume, replay and seek from finished as paused', () => {
    const { node, runtime } = fixture();
    const handle = runtime.play(document(), { autoplay: false });
    expect(handle.status).toBe('idle'); expect(runtime.activeCount).toBe(0); expect(node.transform.x).toBe(10);
    runtime.update(200); runtime.apply(); expect(node.transform.x).toBe(10);
    handle.play(); runtime.update(200); handle.pause(); runtime.update(200);
    expect(handle.progress).toBe(0.2); expect(runtime.activeCount).toBe(1);
    handle.resume(); runtime.update(300); expect(handle.progress).toBe(0.5);
    handle.finish(); expect(handle.status).toBe('finished'); expect(node.transform.x).toBe(100);
    handle.seek(0.25); expect(handle.status).toBe('paused'); expect(node.transform.x).toBe(25);
    handle.play().finish().play(); expect(handle.status).toBe('running'); expect(handle.progress).toBe(0);
  });
  it('reverses a running handle continuously, and restarts a finished handle backwards', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document());
    runtime.update(600); handle.reverse(); runtime.update(100);
    expect(handle.progress).toBe(0.5); expect(node.transform.x).toBe(50);
    runtime.update(500); expect(handle.status).toBe('finished'); expect(handle.progress).toBe(0);
    handle.reverse(); runtime.update(1000); expect(handle.progress).toBe(1); expect(handle.status).toBe('finished');
    handle.reverse(); runtime.update(200); expect(handle.progress).toBe(0.8); expect(node.transform.x).toBe(80);
  });
  it('seeks deterministic absolute progress without accumulated delta errors', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document());
    handle.seek(0.75); expect(node.transform.x).toBe(75);
    handle.seek(0.1); expect(node.transform.x).toBe(10);
    handle.seek(0.75); expect(node.transform.x).toBe(75);
    expect(handle.status).toBe('running');
    for (const bad of [-1, 1.01, Number.NaN, Infinity]) expect(() => handle.seek(bad)).toThrow(/progress/);
    expect(node.transform.x).toBe(75); expect(handle.progress).toBe(0.75);
  });
  it('rejects invalid delta and options without changing scene or handle state', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document()); runtime.update(100);
    for (const bad of [-1, Number.NaN, Infinity]) expect(() => runtime.update(bad)).toThrow(/deltaMs/);
    expect(node.transform.x).toBe(10); expect(handle.progress).toBe(0.1);
    expect(() => runtime.play(document(), { autoplay: 'yes' } as any)).toThrow(/autoplay/);
    expect(handle.status).toBe('running');
  });
  it('cancels without rollback or promises and makes later controls harmless', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document()); runtime.update(400);
    expect(handle.cancel()).toBe(handle); expect(handle.status).toBe('cancelled'); expect(runtime.activeCount).toBe(0);
    handle.play().resume().reverse().seek(0.9).finish(); runtime.update(1000); runtime.apply();
    expect(node.transform.x).toBe(40); expect('then' in handle).toBe(false);
  });
  it('finishes zero-duration documents immediately, including idle-to-play', () => {
    const { node, runtime } = fixture(); const input = document(); input.defaults.duration = 0;
    const handle = runtime.play(input); expect(handle.status).toBe('finished'); expect(handle.progress).toBe(1); expect(node.transform.x).toBe(100);
    handle.reverse(); expect(handle.progress).toBe(0); expect(node.transform.x).toBe(0);
    const idle = runtime.play(input, { autoplay: false }); expect(idle.status).toBe('idle'); idle.play(); expect(idle.status).toBe('finished'); expect(node.transform.x).toBe(100);
  });
  it('disposes idempotently, cancels active handles, rejects new documents and leaves current values', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document()); runtime.update(200);
    runtime.dispose(); runtime.dispose(); runtime.update(100); runtime.apply();
    expect(handle.status).toBe('cancelled'); expect(runtime.activeCount).toBe(0); expect(node.transform.x).toBe(20);
    expect(() => runtime.play(document())).toThrow(/disposed/);
  });
});

describe('keyframes, easing, composites and sequence selection', () => {
  it('uses the starting frame easing for each segment and exact keyframe values', () => {
    const { node, runtime } = fixture(); const input = document();
    input.timeline[0].keyframes = [{ at: 0, value: 0, easing: { type: 'preset', name: 'easeIn' } }, { at: 0.5, value: 40 }, { at: 1, value: 100 }];
    const handle = runtime.play(input); runtime.update(250); expect(node.transform.x).toBe(10);
    handle.seek(0.5); expect(node.transform.x).toBe(40); handle.seek(0.75); expect(node.transform.x).toBe(70);
  });
  it('supports 1.0 presets and all 1.1 easing families', () => {
    const { node, runtime } = fixture(); const old = document(); old.schemaVersion = '1.0'; runtime.play(old).finish(); expect(node.transform.x).toBe(100);
    for (const easing of [{ type: 'cubicBezier', x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 }, { type: 'steps', count: 4, position: 'end' }, { type: 'spring', stiffness: 100, damping: 10, mass: 1 }] as EasingSpec[]) {
      const handle = runtime.play(document('transform.x', 0, 100, easing)); handle.seek(0.33);
      expect(Number.isFinite(node.transform.x)).toBe(true); handle.finish(); expect(node.transform.x).toBe(100);
    }
  });
  it('allows positional spring overshoot but clamps opacity, sizes, scales and radius', () => {
    const { node, runtime } = fixture(); const spring: EasingSpec = { type: 'spring', stiffness: 100, damping: 1, mass: 1 };
    runtime.play(document('transform.x', 0, 100, spring)).seek(0.3); expect(node.transform.x).toBeGreaterThan(100);
    runtime.play(document('opacity', 0, 1, spring)).seek(0.3); expect(node.opacity).toBe(1);
    runtime.play(document('bounds.width', 100, 0, spring)).seek(0.3); expect(node.layout.width).toBe(0);
    runtime.play(document('transform.scaleX', 1, 0, spring)).seek(0.3); expect(node.transform.scaleX).toBe(0);
    runtime.play(document('radius', 10, 0, spring)).seek(0.3); expect(node.style.radius).toBe(0);
  });
  it.each(['add', 'multiply'] as const)('computes %s from the binding-time baseline with no drift across update/seek/apply', composite => {
    const { node, runtime } = fixture(); const input = document('transform.x', composite === 'add' ? 0 : 1, composite === 'add' ? 10 : 2);
    input.timeline[0].composite = composite; const handle = runtime.play(input);
    runtime.update(500); const expected = composite === 'add' ? 15 : 15;
    expect(node.transform.x).toBe(expected); runtime.apply(); runtime.apply(); expect(node.transform.x).toBe(expected);
    handle.seek(0.5); expect(node.transform.x).toBe(expected); handle.finish(); expect(node.transform.x).toBe(20);
  });
  it('holds the earliest first frame, then previous last in gaps, and never prewrites a future track', () => {
    const { node, runtime } = fixture(); const input = document();
    const first: TimelineTrack = { ...input.timeline[0], keyframes: [{ at: 0.1, value: 10 }, { at: 0.3, value: 30 }] };
    const second: TimelineTrack = { ...input.timeline[0], id: 'later', keyframes: [{ at: 0.6, value: 60 }, { at: 0.8, value: 80 }] };
    input.timeline = [second, first]; const handle = runtime.play(input);
    expect(node.transform.x).toBe(10); handle.seek(0.2); expect(node.transform.x).toBeCloseTo(20);
    handle.seek(0.5); expect(node.transform.x).toBe(30); handle.seek(0.6); expect(node.transform.x).toBe(60);
    handle.seek(0.9); expect(node.transform.x).toBe(80); handle.seek(0); expect(node.transform.x).toBe(10);
  });
  it('runs authoring sequences sharing a target/property, choosing the later track at an exact shared boundary', () => {
    const { node, runtime } = fixture();
    const input = sequence([document('transform.x', 0, 100), document('transform.x', 200, 300)], { id: 'sequence' });
    const handle = runtime.play(input); handle.seek(0.25); expect(node.transform.x).toBe(50);
    handle.seek(0.5); expect(node.transform.x).toBe(200); handle.seek(0.75); expect(node.transform.x).toBe(250);
    handle.finish(); expect(node.transform.x).toBe(300);
  });
  it('supports parallel independent properties and rejects overlapping parallel same property', () => {
    const { node, runtime } = fixture();
    runtime.play(parallel([document(), document('transform.y')], { id: 'parallel' })).seek(0.5);
    expect(node.transform.x).toBe(50); expect(node.transform.y).toBe(50);
    expect(() => runtime.play(parallel([document(), document()], { id: 'overlap' }))).toThrow(/Overlapping/);
  });
});

describe('ownership, target lifecycle and layout reapplication', () => {
  it('new conflicting owner cancels the entire old handle, while disjoint handles continue', () => {
    const { node, runtime } = fixture();
    const old = runtime.play(extraTrack(document(), 'transform.y'));
    const independent = runtime.play(document('opacity', 1, 0)); runtime.update(250);
    const replacement = runtime.play(document('transform.x', 25, 75));
    expect(old.status).toBe('cancelled'); expect(independent.status).toBe('running'); expect(replacement.status).toBe('running');
    runtime.update(500); expect(node.transform.x).toBe(50); expect(node.transform.y).toBe(25); expect(node.opacity).toBe(0.25);
    expect(runtime.activeCount).toBe(2);
  });
  it('failed target/composite preflight cannot cancel a live owner or write its other tracks', () => {
    const { node, runtime } = fixture(); const old = runtime.play(document()); runtime.update(250);
    const invalid = extraTrack(document(), 'fill.color', 0, 100); invalid.timeline[1].composite = 'multiply';
    expect(() => runtime.play(invalid)).toThrow(); expect(old.status).toBe('running'); expect(node.transform.x).toBe(25);
    const missing = document(); missing.targets[0].selector.value = 'missing'; expect(() => runtime.play(missing)).toThrow();
    runtime.update(250); expect(node.transform.x).toBe(50);
  });
  it.each(['unmount', 'destroy'] as const)('%s of any target cancels the whole handle before writing surviving tracks', lifecycle => {
    const { root, node, runtime } = fixture(); const other = new UINode({ id: 'other', type: 'rect' }); root.add(other);
    const input = document(); input.targets.push({ id: 'other-target', selector: { type: 'componentId', value: 'other' } });
    input.timeline.push({ ...input.timeline[0], id: 'other-track', targetId: 'other-target', keyframes: input.timeline[0].keyframes.map(frame => ({ ...frame })) });
    const handle = runtime.play(input); runtime.update(200);
    if (lifecycle === 'unmount') root.remove(other); else other.destroy();
    runtime.update(200); runtime.apply();
    expect(handle.status).toBe('cancelled'); expect(handle.error?.message).toMatch(/destroyed or unmounted/);
    expect(node.transform.x).toBe(20); expect(other.transform.x).toBe(20); expect(runtime.activeCount).toBe(0);
  });
  it('checks paused and idle targets during apply/update too', () => {
    const { root, node, runtime } = fixture(); const paused = runtime.play(document()).pause(); root.remove(node); runtime.apply(); expect(paused.status).toBe('cancelled');
    root.add(node); const idle = runtime.play(document(), { autoplay: false }); node.destroy(); runtime.update(0); expect(idle.status).toBe('cancelled');
  });
  it('reapplies running/paused bounds after managed layout without advancing the clock', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document('bounds.width', 40, 100)); runtime.update(500);
    node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(70); expect(handle.progress).toBe(0.5);
    handle.pause(); node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(70); expect(handle.progress).toBe(0.5);
  });
  it('retains only terminal bounds snapshots, releases them explicitly, and does not reapply terminal styles/transforms', () => {
    const { node, runtime } = fixture(); runtime.play(extraTrack(document('bounds.width', 40, 100), 'transform.x')).finish();
    expect(runtime.activeCount).toBe(0); node.layout.width = 40; node.transform.x = 321; runtime.apply();
    expect(node.layout.width).toBe(100); expect(node.transform.x).toBe(321);
    runtime.release(node, 'bounds.width'); node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(40);
    runtime.play(document('bounds.width', 40, 80)).finish(); runtime.release(node); node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(40);
  });
  it('cancelled bounds preserve current size until release, without retaining active handles', () => {
    const { node, runtime } = fixture(); const handle = runtime.play(document('bounds.width', 40, 100)); runtime.update(500); handle.cancel();
    node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(70); expect(runtime.activeCount).toBe(0);
    runtime.release(node); node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(40);
  });
  it('old finished cancellation never resurrects stale bounds over a new owner or release', () => {
    const { node, runtime } = fixture(); const old = runtime.play(document('bounds.width', 40, 100)).finish();
    runtime.play(document('bounds.width', 100, 200)).finish(); old.cancel();
    node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(200);
    const released = runtime.play(document('bounds.width', 200, 300)).finish(); runtime.release(node); released.cancel();
    node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(40);
    const disposed = runtime.play(document('bounds.width', 40, 500)).finish(); runtime.dispose(); disposed.cancel();
    node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(40);
  });
  it('prunes terminal bounds when nodes unmount or runtime disposes', () => {
    const { root, node, runtime } = fixture(); runtime.play(document('bounds.width', 40, 100)).finish(); root.remove(node); runtime.apply();
    root.add(node); node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(40);
    runtime.play(document('bounds.width', 40, 100)).finish(); runtime.dispose(); node.layout.width = 40; runtime.apply(); expect(node.layout.width).toBe(40);
  });
});


it('seeks and reverses a single node dissolve while preserving its opacity', () => {
  const { node, runtime } = fixture();
  node.opacity = 0.6;
  expect(node.effectDissolve).toBe(0);
  const handle = runtime.play(JSON.stringify(defineDissolveMotion('box', 400)));
  handle.seek(0.75);
  expect(node.effectDissolve).toBe(0.75);
  handle.reverse();
  runtime.update(100);
  expect(node.effectDissolve).toBe(0.5);
  handle.finish();
  expect(node.effectDissolve).toBe(0);
  handle.reverse();
  runtime.update(400);
  expect(node.effectDissolve).toBe(1);
  expect(node.opacity).toBe(0.6);
});
