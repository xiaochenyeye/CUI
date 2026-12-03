const builtin = 'cui/pixel-assemble@1'
const fallback = 'cui/surface-morph@1'
const maxJsonBytes = 16_384

export interface ResolvedRecipe {
  readonly schemaVersion: '1.0'
  readonly id: string
  readonly extends: typeof builtin
  readonly timing: Readonly<{ openMs: number; closeMs: number }>
  readonly particles: Readonly<{ spacingCssPx: number; maxCount: number; scatter: number; seed: number }>
  readonly mapping: Readonly<{ mode: 'nearest-edge'; colorMatch: number }>
  readonly color: Readonly<{ mode: 'source-to-local-target'; blendStart: number }>
  readonly surface: Readonly<{ fill: 'grow-from-arrivals'; start: number }>
  readonly content: Readonly<{ reveal: 'by-group'; start: number }>
  readonly fallback: typeof fallback
}

export const defaultRecipe: ResolvedRecipe = Object.freeze({
  schemaVersion: '1.0', id: builtin, extends: builtin,
  timing: Object.freeze({ openMs: 680, closeMs: 560 }),
  particles: Object.freeze({ spacingCssPx: 2, maxCount: 1400, scatter: 1.45, seed: 42 }),
  mapping: Object.freeze({ mode: 'nearest-edge', colorMatch: 0.25 }),
  color: Object.freeze({ mode: 'source-to-local-target', blendStart: 0.55 }),
  surface: Object.freeze({ fill: 'grow-from-arrivals', start: 0.4 }),
  content: Object.freeze({ reveal: 'by-group', start: 0.55 }), fallback,
})
const presets = new Map<string, ResolvedRecipe>([[builtin, defaultRecipe]])

function reject(path: string, reason: string): never {
  throw new TypeError(`${path}: ${reason}`)
}

/** Copy only own enumerable data properties. The closed two-level grammar bounds traversal. */
function fields(value: unknown, shape: object, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || ![null, Object.prototype].includes(Object.getPrototypeOf(value))) {
    reject(path, 'expected a plain object')
  }
  const result: Record<string, unknown> = Object.create(null)
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !Object.hasOwn(shape, key)) reject(path, `unknown field ${String(key).slice(0, 80)}`)
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!
    if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value') || descriptor.value === undefined) {
      reject(`${path}.${key}`, 'expected an enumerable JSON value')
    }
    result[key] = descriptor.value
  }
  return result
}

function idOf(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length > 96 || !/^[a-zA-Z0-9][a-zA-Z0-9._/@-]*$/.test(value)) {
    reject(path, 'expected a preset ID of 1–96 ASCII characters')
  }
  return value
}
function preset(value: unknown): ResolvedRecipe {
  const id = idOf(value, 'preset')
  return presets.get(id) ?? reject('preset', `unknown preset ${id}`)
}
function literal<T extends string>(value: unknown, allowed: T, path: string): T {
  return value === allowed ? allowed : reject(path, `expected ${allowed}`)
}
function number(value: unknown, path: string, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    reject(path, `expected ${integer ? 'an integer' : 'a finite number'} in [${min}, ${max}]`)
  }
  return value === 0 ? 0 : value
}

export function resolveRecipe(input?: unknown, seed = defaultRecipe.particles.seed): ResolvedRecipe {
  const defaults = seed === defaultRecipe.particles.seed ? defaultRecipe : Object.freeze({
    ...defaultRecipe, particles: Object.freeze({ ...defaultRecipe.particles, seed: number(seed, 'particles.seed', 0, 0xffffffff, true) }),
  })
  if (input === undefined) return defaults
  if (typeof input === 'string') {
    if (input.length > maxJsonBytes || new TextEncoder().encode(input).length > maxJsonBytes) reject('recipe', 'exceeds 16 KiB')
    const text = input.trim()
    if (text === builtin) return defaults
    if (presets.has(text)) return presets.get(text)!
    if (/^[a-zA-Z0-9][a-zA-Z0-9._/@-]*$/.test(text)) return preset(text)
    try { input = JSON.parse(text) } catch { reject('recipe', 'invalid JSON') }
    if (typeof input === 'string') return input === builtin ? defaults : preset(input)
  }
  const data = fields(input, defaultRecipe, 'recipe')
  const base = 'extends' in data && data.extends !== builtin ? preset(data.extends) : defaults
  const group = (key: 'timing' | 'particles' | 'mapping' | 'color' | 'surface' | 'content'): Record<string, unknown> => {
    const inherited = base[key]
    return key in data ? { ...inherited, ...fields(data[key], inherited, key) } : { ...inherited }
  }
  const timing = group('timing'), particles = group('particles'), mapping = group('mapping')
  const color = group('color'), surface = group('surface'), content = group('content')
  return Object.freeze({
    schemaVersion: literal('schemaVersion' in data ? data.schemaVersion : base.schemaVersion, '1.0', 'schemaVersion'),
    id: idOf('id' in data ? data.id : base.id, 'id'),
    extends: builtin,
    timing: Object.freeze({
      openMs: number(timing.openMs, 'timing.openMs', 0, 5000),
      closeMs: number(timing.closeMs, 'timing.closeMs', 0, 5000),
    }),
    particles: Object.freeze({
      spacingCssPx: number(particles.spacingCssPx, 'particles.spacingCssPx', 1, 32),
      maxCount: number(particles.maxCount, 'particles.maxCount', 1, 2048, true),
      scatter: number(particles.scatter, 'particles.scatter', 0, 2),
      seed: number(particles.seed, 'particles.seed', 0, 0xffffffff, true),
    }),
    mapping: Object.freeze({
      mode: literal(mapping.mode, 'nearest-edge', 'mapping.mode'),
      colorMatch: number(mapping.colorMatch, 'mapping.colorMatch', 0, 1),
    }),
    color: Object.freeze({
      mode: literal(color.mode, 'source-to-local-target', 'color.mode'),
      blendStart: number(color.blendStart, 'color.blendStart', 0, 1),
    }),
    surface: Object.freeze({
      fill: literal(surface.fill, 'grow-from-arrivals', 'surface.fill'),
      start: number(surface.start, 'surface.start', 0, 1),
    }),
    content: Object.freeze({
      reveal: literal(content.reveal, 'by-group', 'content.reveal'),
      start: number(content.start, 'content.start', 0, 1),
    }),
    fallback: literal('fallback' in data ? data.fallback : base.fallback, fallback, 'fallback'),
  })
}

/** Fully expanded canonical key order makes exported assets independent of local preset registrations. */
export function serializeRecipe(input?: unknown): string {
  return JSON.stringify(resolveRecipe(input), null, 2)
}

/** Application-owned named overrides. Validation finishes before publishing the frozen snapshot. */
export function registerPreset(id: string, input: unknown): ResolvedRecipe {
  idOf(id, 'id')
  if (id.startsWith('cui/') || presets.has(id)) reject('id', 'reserved or already registered')
  if (presets.size >= 257) reject('preset', 'registry budget of 256 custom presets exceeded')
  const registered = Object.freeze({ ...resolveRecipe(input), id })
  presets.set(id, registered)
  return registered
}
