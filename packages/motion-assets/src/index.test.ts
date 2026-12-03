import { describe, expect, it } from 'vitest';
import { defineDissolveMotion, type MotionDocument, validateMotionDocument } from '@gpu-ui/motion-ir';
import { AssetExchangeError, MotionPresetRegistry, exportMotion, importMotion, migrateIR } from './index';

function fixture(): MotionDocument {
  return {
    schemaVersion: '1.0', id: 'fade', name: 'Fade in',
    metadata: { source: 'ai', author: 'Designer', createdAt: '2026-01-01', tags: ['entrance'] },
    defaults: { duration: 400, easing: { type: 'preset', name: 'easeOut' } },
    targets: [{ id: 'card', selector: { type: 'role', value: 'card' } }],
    timeline: [{ id: 'fade-track', targetId: 'card', property: 'opacity', composite: 'replace', keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }],
  };
}

describe('canonical Motion IR exchange', () => {
  it('sorts all object keys while preserving array order and round trips byte-for-byte', () => {
    const original = fixture();
    const reversed = Object.fromEntries(Object.entries(original).reverse());
    const json = exportMotion(original);
    expect(exportMotion(reversed)).toBe(json);
    expect(json.startsWith('{\n  "defaults":')).toBe(true);
    expect(JSON.parse(json).timeline[0].keyframes.map((f: { at: number }) => f.at)).toEqual([0, 1]);
    expect(exportMotion(importMotion(json).document)).toBe(json);
    expect(importMotion(json).migrations).toEqual([]);
    expect(importMotion(json).document).toEqual(original);
    expect(exportMotion(original, { canonical: false })).toBe(JSON.stringify(original, null, 2));
  });
  it('validates before serialization and rejects malformed or unsupported input', () => {
    const invalid = [null, {}, { ...fixture(), schemaVersion: '9.0' }, { ...fixture(), effects: [] }, { ...fixture(), timeline: [{ ...fixture().timeline[0], targetId: 'missing' }] }];
    for (const value of invalid) {
      expect(() => exportMotion(value)).toThrow(AssetExchangeError);
      expect(() => importMotion(JSON.stringify(value))).toThrow(AssetExchangeError);
    }
    expect(() => importMotion('{')).toThrow(/JSON/);
    expect(() => importMotion(42)).toThrow(/string/);
    expect(() => importMotion(' '.repeat(256001))).toThrow(/byte budget/);
    expect(() => exportMotion(fixture(), { canonical: 'yes' } as never)).toThrow(/boolean/);
    expect(() => importMotion(exportMotion(fixture()), { migrate: 1 } as never)).toThrow(/boolean/);
  });
  it('retains the explicit version profile and does not launder invalid 1.0 easing through migration', () => {
    const extended = fixture();
    extended.defaults.easing = { type: 'spring', stiffness: 100, damping: 10, mass: 1 };
    expect(() => importMotion(JSON.stringify(extended), { migrate: true })).toThrow(/unsupported easing/);
    extended.schemaVersion = '1.1';
    const parsed = importMotion(JSON.stringify(extended));
    expect(parsed.document).toEqual(extended);
    expect(parsed.migrations).toEqual([]);
    expect(exportMotion(parsed.document)).toBe(exportMotion(extended));
  });
  it('rejects duplicate tags, prototype payloads, accessors, cycles, and non-JSON values', () => {
    const duplicates = fixture(); duplicates.metadata.tags = ['same', 'same'];
    expect(() => exportMotion(duplicates)).toThrow(/duplicate tags/);
    expect(() => importMotion(exportMotion(fixture()).replace('"author": "Designer"', '"__proto__": {}, "author": "Designer"'))).toThrow();
    const accessor = fixture();
    Object.defineProperty(accessor, 'id', { get: () => { throw new Error('getter executed'); }, enumerable: true });
    expect(() => exportMotion(accessor)).toThrow(/accessors/);
    const cyclic: Record<string, unknown> = { ...fixture() }; cyclic.metadata = cyclic;
    expect(() => exportMotion(cyclic)).toThrow();
    expect(() => exportMotion({ ...fixture(), name: undefined })).toThrow();
    expect(() => exportMotion({ ...fixture(), defaults: { duration: NaN, easing: { type: 'linear' } } })).toThrow();
  });
});

describe('explicit immutable migration', () => {
  it('does not auto-upgrade legacy documents and preserves all existing semantics and provenance', () => {
    const original = fixture(); const before = JSON.stringify(original);
    expect(importMotion(before).document.schemaVersion).toBe('1.0');
    const result = importMotion(before, { migrate: true });
    expect(result.document.schemaVersion).toBe('1.1');
    expect(result.document.metadata).toEqual({ ...original.metadata, tags: ['entrance', 'ir-migrated-from-1.0'] });
    expect(result.document.targets).toEqual(original.targets);
    expect(result.document.timeline).toEqual(original.timeline);
    expect(result.document.defaults).toEqual(original.defaults);
    expect(result.document.id).toBe(original.id);
    expect(result.document.name).toBe(original.name);
    expect(result.migrations).toEqual([{ from: '1.0', to: '1.1', notes: expect.any(Array) }]);
    expect(JSON.stringify(original)).toBe(before);
    expect(validateMotionDocument(result.document).valid).toBe(true);
    expect(Object.isFrozen(result.document.timeline[0].keyframes[0])).toBe(true);
    expect(Object.isFrozen(result.migrations[0].notes)).toBe(true);
    expect(() => (result.document.metadata.tags as string[]).push('changed')).toThrow();
    expect(migrateIR(result.document).migrations).toEqual([]);
    expect(() => migrateIR(original, { to: '2.0' } as never)).toThrow(/unsupported/);
  });
  it('preserves absent provenance, accepts already migrated tag, refuses oversized migrated metadata', () => {
    const original = fixture(); delete original.metadata.source; delete original.metadata.tags;
    expect(migrateIR(original).document.metadata.source).toBeUndefined();
    original.metadata.tags = ['ir-migrated-from-1.0'];
    expect(migrateIR(original).document.metadata.tags).toEqual(['ir-migrated-from-1.0']);
    original.metadata.tags = Array.from({ length: 64 }, (_, i) => `tag-${i}`);
    expect(() => migrateIR(original)).toThrow(/max 64/);
  });
});

describe('MotionPresetRegistry', () => {
  it('registers document or JSON, indexes, filters and deletes presets', () => {
    const registry = new MotionPresetRegistry();
    registry.register(fixture());
    registry.register({ id: 'alpha', name: 'Explicit descriptor', tags: ['custom'], document: exportMotion(fixture()) });
    expect(registry.has('fade')).toBe(true);
    expect(registry.get('missing')).toBeUndefined();
    expect(registry.list().map(p => p.id)).toEqual(['alpha', 'fade']);
    expect(registry.list({ tag: 'custom' }).map(p => p.id)).toEqual(['alpha']);
    expect(registry.list({ query: 'FADE' }).map(p => p.id)).toEqual(['fade']);
    expect(registry.list({ tag: 'entrance', query: 'in' })).toHaveLength(1);
    expect(registry.get('alpha')?.document.id).toBe('fade');
    expect(registry.delete('alpha')).toBe(true);
    expect(registry.delete('alpha')).toBe(false);
    const jsonRegistry = new MotionPresetRegistry();
    expect(jsonRegistry.register(exportMotion(fixture())).id).toBe('fade');
  });
  it('deep copies and freezes descriptors/documents, permits only explicit overwrite', () => {
    const registry = new MotionPresetRegistry(); const original = fixture();
    const registered = registry.register(original);
    original.name = 'mutated'; original.metadata.tags!.push('mutated'); original.timeline[0].keyframes[0].value = 1;
    expect(registered.document.name).toBe('Fade in');
    expect(registered.tags).toEqual(['entrance']);
    expect(registered.canonicalJSON).toBe(exportMotion(registered.document));
    expect(Object.isFrozen(registered)).toBe(true);
    expect(Object.isFrozen(registered.tags)).toBe(true);
    expect(Object.isFrozen(registry.list())).toBe(true);
    expect(() => { (registered.document.timeline[0].keyframes[0] as { value: number }).value = 2; }).toThrow();
    expect(() => registry.register(original)).toThrow(/already registered/);
    expect(registry.get('fade')).toBe(registered);
    const replaced = registry.register(original, { overwrite: true });
    expect(replaced.name).toBe('mutated');
    expect(registry.get('fade')).toBe(replaced);
    expect(registered.name).toBe('Fade in');
  });
  it('rejects unknown envelope/options and invalid descriptor fields atomically', () => {
    const registry = new MotionPresetRegistry(); registry.register(fixture());
    for (const descriptor of [
      { document: fixture(), extra: true }, { document: fixture(), tags: ['x', 'x'] },
      { document: fixture(), name: '' }, { document: fixture(), id: 1 },
      { document: { ...fixture(), metadata: { tags: ['x', 'x'] } } },
    ]) expect(() => registry.register(descriptor, { overwrite: true })).toThrow(AssetExchangeError);
    expect(registry.get('fade')?.name).toBe('Fade in');
    expect(() => registry.register(fixture(), { overwrite: 'yes' } as never)).toThrow(/boolean/);
    expect(() => registry.list({ unknown: true } as never)).toThrow(/unknown/);
    expect(() => registry.get('')).toThrow(/non-empty/);
    expect(() => registry.has(1 as never)).toThrow();
    expect(() => registry.delete(null as never)).toThrow();
    expect(() => registry.list({ tag: '' })).toThrow();
  });
});


it('round trips a 1.2 dissolve without downgrading it during migration', () => {
  const document = defineDissolveMotion('card');
  const json = exportMotion(document);
  expect(importMotion(json, { migrate: true })).toEqual({ document, migrations: [] });
  expect(new MotionPresetRegistry().register(json).document).toEqual(document);
  expect(() => migrateIR(document, { to: '1.1' })).toThrow(/downgrade/);
});
