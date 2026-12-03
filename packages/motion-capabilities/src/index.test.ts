import { describe, expect, it } from 'vitest';
import { negotiateMotion, createMotionCapabilities } from './index';
import { defineDissolveMotion, type MotionDocument } from '@gpu-ui/motion-ir';
const doc: MotionDocument = { schemaVersion: '1.1', id: 'fade', name: 'Fade', metadata: { source: 'manual' }, defaults: { duration: 400, easing: { type: 'spring', stiffness: 100, damping: 10, mass: 1 } }, targets: [{ id: 'target', selector: { type: 'componentId', value: 'button' } }], timeline: [{ id: 'track', targetId: 'target', property: 'opacity', keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }] };
describe('Motion capability negotiation', () => {
  it('checks every effective segment easing and rejects non-finite limit policies', () => {
    const input = structuredClone(doc);
    input.defaults.easing = { type: 'linear' };
    input.timeline[0].keyframes = [{ at: 0, value: 0, easing: { type: 'linear' } }, { at: .5, value: .5, easing: { type: 'steps', count: 4, position: 'end' } }, { at: 1, value: 1 }];
    const caps = createMotionCapabilities(undefined, { easings: ['linear'] });
    expect(negotiateMotion(input, caps).issues.some(issue => issue.code === 'unsupported-easing' && issue.path.includes('[1]'))).toBe(true);
    expect(() => createMotionCapabilities(undefined, { limits: { maxDuration: NaN } })).toThrow('finite');
    expect(() => createMotionCapabilities(undefined, { limits: { maxBytes: -1 } })).toThrow('finite');
  });
  it('reports actual adapter observations and defers scene binding', () => {
    const caps = createMotionCapabilities({ backend: 'webgl', renderer: { name: 'pixi.js', version: '8' }, capabilities: { webgl: true, webgpu: false, graphics: true, transforms: true, opacity: true, shaders: false, filters: false, clipping: true, text: true, images: true, morph: false } });
    const result = negotiateMotion(doc, caps);
    expect(result.compatible).toBe(true); expect(result.targetBinding).toBe('deferred-to-runtime');
    expect(result.targetSelectors).toEqual([{ type: 'componentId', value: 'button' }]); expect(result.render).toMatchObject({ backend: 'webgl', renderer: { name: 'pixi.js' } }); expect(result.issues).toEqual([]);
  });
  it('intersects app restrictions and reports IR features/limits the runtime cannot execute', () => {
    const caps = createMotionCapabilities({ backend: 'webgpu', capabilities: { webgpu: true, webgl: false, graphics: true, transforms: false, opacity: true, shaders: 'unknown', filters: 'unknown', clipping: false, text: 'unknown', images: false, morph: false } }, { schemaVersions: ['1.0'], properties: ['transform.x'], easings: ['linear'], limits: { maxDuration: 100, maxTracks: 2 } });
    const result = negotiateMotion(doc, caps); expect(result.compatible).toBe(false);
    expect(result.issues.map(issue => issue.code)).toEqual(expect.arrayContaining(['unsupported-schema','duration-limit','unsupported-easing','unsupported-property']));
    expect(result.effectiveLimits.maxDuration).toBe(100); expect(caps.rendererFeatures.shaders).toBe('unknown'); expect(Object.isFrozen(caps)).toBe(true);
  });
  it('reports malformed JSON and rejects accessor inputs without invoking getters', () => {
    const caps = createMotionCapabilities(); expect(negotiateMotion('{', caps).issues.some(i => i.code === 'invalid-json')).toBe(true);
    let invoked = false; const accessor = Object.defineProperty({}, 'x', { enumerable: true, get() { invoked = true; return 1; } });
    expect(negotiateMotion(accessor, caps).compatible).toBe(false); expect(invoked).toBe(false);
  });
  it('reports independent aggregate byte/keyframe/document limits only for validated documents', () => {
    const caps = createMotionCapabilities(undefined, { limits: { maxDuration: 200, maxTracks: 1, maxKeyframes: 1, maxBytes: 40 } });
    const result = negotiateMotion(doc, caps); expect(result.issues.map(i => i.code)).toEqual(expect.arrayContaining(['duration-limit','keyframe-limit','byte-limit']));
    expect(result.targetSelectors).toHaveLength(1); expect(negotiateMotion({ schemaVersion: '1.1', targets: [{ selector: { type: 'bad', value: 'x' } }] }, caps).targetSelectors).toEqual([]);
  });
});


it('negotiates headless progress and opt-in renderer support separately', () => {
  const doc = defineDissolveMotion('card');
  const headless = createMotionCapabilities();
  expect(negotiateMotion(doc, headless).compatible).toBe(true);
  expect(negotiateMotion(doc, createMotionCapabilities(undefined, { schemaVersions: ['1.1'] })).issues[0].code).toBe('unsupported-schema');
  expect(negotiateMotion(doc, createMotionCapabilities({ backend: 'webgl' })).issues[0].code).toBe('unsupported-property');
  const renderer = { backend: 'webgl', capabilities: { ...headless.rendererFeatures, dissolve: true } };
  expect(negotiateMotion(doc, createMotionCapabilities(renderer)).compatible).toBe(true);
  expect(negotiateMotion(doc, createMotionCapabilities(renderer, { properties: ['opacity'] })).compatible).toBe(false);
});
