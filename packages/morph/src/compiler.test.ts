import { describe, expect, it } from 'vitest';
import { UINode } from '@gpu-ui/scene';
import { validateMotionDocument } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { createMorphDocument, type CreateMorphDocumentOptions } from './compiler';

const options = (): CreateMorphDocumentOptions => ({ id: 'morph', surfaceId: 'surface', sourceContentId: 'source', targetContentId: 'target',
  from: { x: 10, y: 20, width: 40, height: 50, radius: 2, fill: 0xff0000, opacity: 0.5 },
  to: { x: 110, y: 220, width: 240, height: 450, radius: 22, fill: 0x0000ff, opacity: 0.9 },
  duration: 1000, easing: { type: 'linear' }, backdropId: 'backdrop' });

describe('morph IR compiler', () => {
  it('emits validated standalone IR1.1 without morph extensions and isolates inputs', () => {
    const input = options(), document = createMorphDocument(input);
    expect(document.schemaVersion).toBe('1.1'); expect(validateMotionDocument(document)).toEqual({ valid: true, errors: [] });
    expect(document.timeline).toHaveLength(10); expect(document.targets).toHaveLength(4);
    expect(document.timeline.map(track => track.property)).not.toContain('morph.progress');
    input.from.x = 999; input.easing!.type = 'linear'; expect(document.timeline[0].keyframes[0].value).toBe(10);
    const noBackdrop = options(); delete noBackdrop.backdropId;
    expect(createMorphDocument(noBackdrop).targets).toHaveLength(3);
  });
  it('executes bounds, RGB color, effective opacity and delayed crossfade at quarter points', () => {
    const root = new UINode({ id: 'root', type: 'container' });
    const surface = new UINode({ id: 'surface', type: 'rect' }), source = new UINode({ id: 'source', type: 'container' });
    const target = new UINode({ id: 'target', type: 'container' }), backdrop = new UINode({ id: 'backdrop', type: 'rect' });
    root.add(backdrop).add(surface); surface.add(source).add(target);
    const runtime = new MotionRuntime(root), handle = runtime.play(createMorphDocument(options()));
    expect(source.opacity).toBe(1); expect(target.opacity).toBe(0); expect(surface.opacity).toBe(0.5);
    for (const t of [0.25, 0.5, 0.75, 1]) {
      handle.seek(t);
      expect(surface.transform.x).toBeCloseTo(10 + 100 * t); expect(surface.transform.y).toBeCloseTo(20 + 200 * t);
      expect(surface.layout.width).toBeCloseTo(40 + 200 * t); expect(surface.layout.height).toBeCloseTo(50 + 400 * t);
      expect(surface.style.radius).toBeCloseTo(2 + 20 * t); expect(surface.opacity).toBeCloseTo(0.5 + 0.4 * t);
      expect(source.opacity).toBe(0); expect(target.opacity).toBeCloseTo(Math.max(0, Math.min(1, (t - 0.35) / 0.5)));
      expect(backdrop.opacity).toBeCloseTo(0.55 * t);
      if (t === 0.5) expect(surface.style.fill).toBe(0x800080);
    }
    handle.seek(0.35); expect(target.opacity).toBe(0);
    handle.seek(0.85); expect(target.opacity).toBe(1);
  });
  it('supports custom backdrop ranges, zero duration and extended easing; rejects invalid values', () => {
    const input = options(); input.backdropFrom = 0.55; input.backdropTo = 0; input.duration = 0;
    input.easing = { type: 'spring', stiffness: 100, damping: 15, mass: 1 };
    const doc = createMorphDocument(input); expect(doc.defaults.duration).toBe(0);
    expect(doc.timeline.at(-1)?.keyframes).toEqual([{ at: 0, value: 0.55 }, { at: 1, value: 0 }]);
    input.duration = -1; expect(() => createMorphDocument(input)).toThrow(/duration/);
    input.duration = 500; input.to.width = -1; expect(() => createMorphDocument(input)).toThrow(/value/);
  });
});
