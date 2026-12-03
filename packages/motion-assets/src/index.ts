import { MOTION_IR_LIMITS, parseMotionDocument, validateMotionDocument, type MotionDocument } from '@gpu-ui/motion-ir';

/** This module never executes motion and never accesses IO, storage, or the network. */
export class AssetExchangeError extends Error {
  constructor(message: string) { super(message); this.name = 'AssetExchangeError'; }
}
export type DeepReadonly<T> = T extends readonly (infer U)[] ? readonly DeepReadonly<U>[] : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;
export interface MotionMigration { readonly from: '1.0'; readonly to: '1.1'; readonly notes: readonly string[] }
export interface MotionImportResult { readonly document: DeepReadonly<MotionDocument>; readonly migrations: readonly MotionMigration[] }
export interface MotionPreset {
  readonly id: string;
  readonly name: string;
  readonly tags: readonly string[];
  readonly document: DeepReadonly<MotionDocument>;
  readonly canonicalJSON: string;
}
export interface ImportMotionOptions { migrate?: boolean }
export interface ExportMotionOptions { canonical?: boolean }
export interface MigrationOptions { to?: '1.1' }
export interface RegisterMotionOptions { overwrite?: boolean }
export interface ListMotionOptions { tag?: string; query?: string }
export interface MotionPresetInput { id?: string; name?: string; tags?: string[]; document: unknown }

function fail(message: string): never { throw new AssetExchangeError(message); }
function record(input: unknown, label: string): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)
    || (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) fail(`${label}: expected plain object`);
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || key === '__proto__' || key === 'constructor' || key === 'prototype') fail(`${label}: forbidden JSON key`);
    const descriptor = Object.getOwnPropertyDescriptor(input, key)!;
    if (!('value' in descriptor) || !descriptor.enumerable) fail(`${label}.${key}: expected enumerable data property`);
  }
  return input as Record<string, unknown>;
}
function exact(input: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  const value = record(input, label);
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`${label}.${key}: unknown property`);
  return value;
}
function text(input: unknown, label: string, max: number = MOTION_IR_LIMITS.maxStringLength): string {
  if (typeof input !== 'string' || !input.trim() || input.length > max) fail(`${label}: expected non-empty string (max ${max})`);
  return input;
}
function tags(input: unknown, label: string): string[] {
  if (!Array.isArray(input) || input.length > 64) fail(`${label}: expected array (max 64)`);
  if (Reflect.ownKeys(input).length !== input.length + 1) fail(`${label}: expected dense JSON array`);
  const values = Array.from(input, (item, i) => {
    const descriptor = Object.getOwnPropertyDescriptor(input, String(i));
    if (!descriptor || !('value' in descriptor)) fail(`${label}[${i}]: expected data property`);
    return text(descriptor.value, `${label}[${i}]`, 128);
  });
  if (new Set(values).size !== values.length) fail(`${label}: duplicate tags are not allowed`);
  return values;
}
function boolOption(input: unknown, key: string): boolean | undefined {
  const obj = exact(input, [key], 'options');
  if (obj[key] !== undefined && typeof obj[key] !== 'boolean') fail(`options.${key}: expected boolean`);
  return obj[key] as boolean | undefined;
}
function freeze<T>(value: T): DeepReadonly<T> {
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value as DeepReadonly<T>;
}
function validated(input: unknown): MotionDocument {
  let result;
  try { result = validateMotionDocument(input); }
  catch (error) { fail(`Invalid MotionDocument: ${error instanceof Error ? error.message : String(error)}`); }
  if (!result.valid) fail(`Invalid MotionDocument:\n${result.errors.join('\n')}`);
  // The IR validator checks the full graph before we read schema fields or serialize.
  const walk = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      if (Reflect.ownKeys(value).length !== value.length + 1) fail('MotionDocument: expected dense JSON array without extra properties');
      for (const item of value) walk(item);
    } else {
      const obj = record(value, 'MotionDocument');
      for (const item of Object.values(obj)) walk(item);
    }
  };
  walk(input);
  const doc = input as MotionDocument;
  if (doc.metadata.tags !== undefined) tags(doc.metadata.tags, 'metadata.tags');
  return JSON.parse(JSON.stringify(doc)) as MotionDocument;
}
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted((value as Record<string, unknown>)[key])]));
  }
  return value;
}
function encoded(document: MotionDocument, canonical: boolean): string {
  const json = JSON.stringify(canonical ? sorted(document) : document, null, 2);
  if (new TextEncoder().encode(json).byteLength > MOTION_IR_LIMITS.maxDocumentBytes) fail('Export exceeds Motion IR JSON byte budget');
  return json;
}
/** Sorted object keys, two-space indentation, no trailing newline; arrays retain semantic order. */
export function exportMotion(document: unknown, options: ExportMotionOptions = {}): string {
  const canonical = boolOption(options, 'canonical') ?? true;
  return encoded(validated(document), canonical);
}
/** Explicitly opts in to the only supported, non-destructive version transition. */
export function migrateIR(input: unknown, options: MigrationOptions = {}): MotionImportResult {
  const opts = exact(options, ['to'], 'options');
  if (opts.to !== undefined && opts.to !== '1.1') fail('options.to: unsupported migration target (expected 1.1)');
  const document = validated(input);
  if (document.schemaVersion === '1.2' && opts.to === '1.1') fail('Cannot downgrade a 1.2 document to 1.1');
  if (document.schemaVersion !== '1.0') return freeze({ document, migrations: [] });
  const marker = 'ir-migrated-from-1.0';
  const previousTags = document.metadata.tags ?? [];
  document.schemaVersion = '1.1';
  document.metadata.tags = previousTags.includes(marker) ? previousTags : [...previousTags, marker];
  // No source rewriting: manual/ai/imported (or its absence), author and timestamps remain exact.
  const migrated = validated(document);
  return freeze({ document: migrated, migrations: [{ from: '1.0', to: '1.1', notes: [
    'Version profile advanced without changing targets, tracks, easing, identity or defaults.',
    'Preserved provenance and appended metadata.tags migration marker ir-migrated-from-1.0.',
  ] }] });
}
/** All supported profiles are accepted unchanged unless migration is explicitly requested. */
export function importMotion(json: unknown, options: ImportMotionOptions = {}): MotionImportResult {
  const migrate = boolOption(options, 'migrate') ?? false;
  if (typeof json !== 'string') fail('Motion JSON: expected string');
  if (new TextEncoder().encode(json).byteLength > MOTION_IR_LIMITS.maxDocumentBytes) fail('Motion JSON exceeds byte budget');
  let document: MotionDocument;
  try { document = parseMotionDocument(json); }
  catch (error) { fail(error instanceof Error ? error.message : String(error)); }
  const copy = validated(document);
  return migrate ? migrateIR(copy) : freeze({ document: copy, migrations: [] });
}

/** Immutable, defensively copied presets held solely in a private in-memory Map. */
export class MotionPresetRegistry {
  #presets = new Map<string, MotionPreset>();
  register(input: unknown, options: RegisterMotionOptions = {}): MotionPreset {
    const overwrite = boolOption(options, 'overwrite') ?? false;
    let document: MotionDocument;
    let descriptor: Record<string, unknown> | undefined;
    if (typeof input === 'string') document = validated(importMotion(input).document);
    else {
      const candidate = record(input, 'preset');
      if (Object.hasOwn(candidate, 'document')) {
        descriptor = exact(candidate, ['id', 'name', 'tags', 'document'], 'preset');
        document = typeof descriptor.document === 'string' ? validated(importMotion(descriptor.document).document) : validated(descriptor.document);
      } else document = validated(input);
    }
    const id = descriptor?.id === undefined ? document.id : text(descriptor.id, 'preset.id');
    const name = descriptor?.name === undefined ? document.name : text(descriptor.name, 'preset.name');
    const presetTags = descriptor?.tags === undefined ? [...(document.metadata.tags ?? [])] : tags(descriptor.tags, 'preset.tags');
    if (this.#presets.has(id) && !overwrite) fail(`Preset '${id}' already registered; use overwrite: true`);
    const preset: MotionPreset = freeze({ id, name, tags: presetTags, document, canonicalJSON: encoded(document, true) });
    this.#presets.set(id, preset);
    return preset;
  }
  get(id: string): MotionPreset | undefined { return this.#presets.get(text(id, 'id')); }
  has(id: string): boolean { return this.#presets.has(text(id, 'id')); }
  delete(id: string): boolean { return this.#presets.delete(text(id, 'id')); }
  list(options: ListMotionOptions = {}): readonly MotionPreset[] {
    const opts = exact(options, ['tag', 'query'], 'options');
    const tag = opts.tag === undefined ? undefined : text(opts.tag, 'options.tag', 128);
    const query = opts.query === undefined ? undefined : text(opts.query, 'options.query').toLowerCase();
    return Object.freeze([...this.#presets.values()].filter(preset =>
      (tag === undefined || preset.tags.includes(tag)) &&
      (query === undefined || [preset.id, preset.name, ...preset.tags].some(part => part.toLowerCase().includes(query))),
    ).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
}
