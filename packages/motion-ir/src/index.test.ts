import { describe, expect, it } from 'vitest';
import { defineMotion, parseMotionDocument, validateMotionDocument, type MotionDocument } from './index';

const valid: MotionDocument = {
  schemaVersion: '1.0', id: 'fade', name: 'Fade', metadata: { source: 'manual' },
  defaults: { duration: 250, easing: { type: 'preset', name: 'easeOut' } },
  targets: [{ id: 'button', selector: { type: 'componentId', value: 'save' } }],
  timeline: [{ id: 'opacity', targetId: 'button', property: 'opacity', keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }],
};

describe('@gpu-ui/motion-ir', () => {
  it('accepts supported documents and serializes/parses them', () => {
    expect(validateMotionDocument(valid)).toEqual({ valid: true, errors: [] });
    expect(parseMotionDocument(JSON.stringify(valid))).toEqual(valid);
  });
  it('defineMotion validates and returns a detached deep copy', () => {
    const copy = defineMotion(valid);
    expect(copy).toEqual(valid);
    expect(copy).not.toBe(valid);
    expect(copy.targets[0]).not.toBe(valid.targets[0]);
  });
  it('rejects unknown keys, unsupported features and paths', () => {
    const bad = { ...valid, surprise: true, effects: [], timeline: [{ ...valid.timeline[0], property: 'morph.progress' }] };
    const result = validateMotionDocument(bad);
    expect(result.valid).toBe(false);
    expect(result.errors.join('\n')).toMatch(/unknown property/);
    expect(result.errors.join('\n')).toMatch(/not supported in Phase 1/);
    expect(result.errors.join('\n')).toMatch(/unsupported property path/);
  });
  it('rejects duplicate IDs, dangling targets, unsorted frames and bad ranges', () => {
    const bad: MotionDocument = {
      ...valid,
      targets: [...valid.targets, { ...valid.targets[0], selector: { ...valid.targets[0].selector } }],
      timeline: [{ ...valid.timeline[0], targetId: 'missing', keyframes: [{ at: 0.8, value: 2 }, { at: 0.2, value: 0 }] }],
    };
    const result = validateMotionDocument(bad);
    expect(result.valid).toBe(false);
    expect(result.errors.join('\n')).toMatch(/duplicate target id/);
    expect(result.errors.join('\n')).toMatch(/dangling target reference/);
    expect(result.errors.join('\n')).toMatch(/strictly increasing/);
    expect(result.errors.join('\n')).toMatch(/\[0, 1\]/);
  });
  it('rejects non-JSON values, cycles, accessors and non-plain objects before schema traversal', () => {
    expect(validateMotionDocument({ ...valid, description: undefined }).valid).toBe(false);
    expect(validateMotionDocument({ ...valid, metadata: { ...valid.metadata, source: () => 'ai' } }).valid).toBe(false);
    expect(validateMotionDocument({ ...valid, defaults: { ...valid.defaults, duration: Number.NaN } }).valid).toBe(false);
    const cyclic: Record<string, unknown> = { ...valid }; cyclic.loop = cyclic;
    expect(validateMotionDocument(cyclic).valid).toBe(false);
    expect(validateMotionDocument({ ...valid, metadata: new Date() }).valid).toBe(false);
    const getter = Object.defineProperty({ ...valid }, 'description', { enumerable: true, get: () => 'x' });
    expect(validateMotionDocument(getter).valid).toBe(false);
  });
  it('throws informative validation and JSON syntax errors', () => {
    expect(() => defineMotion({ ...valid, schemaVersion: '9.0' } as unknown as MotionDocument)).toThrow(/unsupported schema version/);
    expect(() => parseMotionDocument('{')).toThrow(/Invalid MotionDocument JSON/);
  });
});
