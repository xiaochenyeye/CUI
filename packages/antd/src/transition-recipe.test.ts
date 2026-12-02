import { describe, expect, it } from 'vitest'
import { defaultRecipe, registerPreset, resolveRecipe, serializeRecipe } from './transition-recipe'

describe('particle transition recipe', () => {
  it('resolves the proposal defaults with every supported module and parameter', () => {
    expect(resolveRecipe()).toEqual({
      schemaVersion: '1.0', id: 'cui/pixel-assemble@1', extends: 'cui/pixel-assemble@1',
      timing: { openMs: 440, closeMs: 320 }, particles: { spacingCssPx: 3, maxCount: 800, scatter: 0.35, seed: 42 },
      mapping: { mode: 'nearest-edge', colorMatch: 0.25 }, color: { mode: 'source-to-local-target', blendStart: 0.55 },
      surface: { fill: 'grow-from-arrivals', start: 0.4 }, content: { reveal: 'by-group', start: 0.55 }, fallback: 'cui/surface-morph@1',
    })
    expect(resolveRecipe({})).toEqual(defaultRecipe)
    expect(resolveRecipe(defaultRecipe.id)).toBe(defaultRecipe)
    expect(Object.isFrozen(defaultRecipe)).toBe(true)
    expect(Object.isFrozen(defaultRecipe.particles)).toBe(true)
  })

  it('exports identical complete JSON across input ordering, registration and round trips', () => {
    const options = { particles: { scatter: 0.2 }, content: { start: 0.4 } }
    const custom = registerPreset('brand/gentle@1', options)
    options.particles.scatter = 1
    expect(custom.particles.scatter).toBe(0.2)
    expect(() => registerPreset(custom.id, {})).toThrow(/registered/)
    expect(() => registerPreset('cui/other@1', {})).toThrow(/reserved/)
    expect(resolveRecipe(JSON.stringify(custom.id))).toBe(custom)
    const resolved = resolveRecipe({ extends: custom.id, id: 'preview', timing: { openMs: 0 } })
    const portable = serializeRecipe(resolved)
    expect(resolved.timing).toEqual({ openMs: 0, closeMs: 320 })
    expect(resolved.extends).toBe(defaultRecipe.id)
    expect(serializeRecipe({ id: 'preview', timing: { openMs: 0 }, content: { start: 0.4 }, particles: { scatter: 0.2 } })).toBe(portable)
    expect(serializeRecipe(portable)).toBe(portable)
  })

  it.each([
    [{ extends: 'other/unknown@1' }, /unknown preset/], [{ unknown: 1 }, /unknown/],
    [{ surface: { fill: 'flat' } }, /surface.fill/], [{ content: { reveal: 'wipe' } }, /content.reveal/],
    [{ color: { blendStart: null } }, /color.blendStart/], [{ mapping: { colorMatch: Infinity } }, /mapping.colorMatch/],
    [{ timing: { openMs: 5001 } }, /timing.openMs/], [{ particles: { maxCount: 2049 } }, /particles.maxCount/],
    [{ particles: { seed: 0.5 } }, /particles.seed/], [{ particles: { maxCount: 0 } }, /particles.maxCount/],
    [{ schemaVersion: '2.0' }, /schemaVersion/], [{ fallback: 'remote' }, /fallback/],
    ['{"__proto__":{}}', /unknown/], [{ particles: Object.create({ seed: 20 }) }, /plain object/],
    [' '.repeat(16385), /16 KiB/], ['墨'.repeat(6000), /16 KiB/], [{ particles: [] }, /plain object/],
  ] as const)('rejects invalid configuration %#', (input, expected) => {
    expect(() => resolveRecipe(input)).toThrow(expected)
  })

  it('rejects hidden fields, cycles and accessors without executing getters or publishing partial presets', () => {
    let reads = 0
    const withGetter = { get openMs() { reads++; return 450 } }
    expect(() => registerPreset('brand/invalid@1', { timing: withGetter })).toThrow(/JSON value/)
    expect(reads).toBe(0)
    expect(() => resolveRecipe('brand/invalid@1')).toThrow(/unknown preset/)
    const cyclic: { particles?: unknown } = {}
    cyclic.particles = cyclic
    expect(() => resolveRecipe(cyclic)).toThrow()
    expect(() => resolveRecipe(Object.defineProperty({}, 'id', { value: 'hidden' }))).toThrow()
    expect(() => resolveRecipe({ [Symbol('hidden')]: 1 })).toThrow()
    expect(() => resolveRecipe({ timing: undefined })).toThrow()
  })
})
