/** Versioned, JSON-serializable motion interchange contract. This package validates data; it does not execute animations. */
export type MotionSource = 'manual' | 'ai' | 'imported';
export type EasingSpec =
  | { type: 'linear' }
  | { type: 'preset'; name: 'easeIn' | 'easeOut' | 'easeInOut' }
  | { type: 'cubicBezier'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'spring'; stiffness: number; damping: number; mass: number; initialVelocity?: number }
  | { type: 'steps'; count: number; position: 'start' | 'end' };
export type SelectorType = 'componentId' | 'morphId' | 'role';
export type MotionProperty =
  | 'transform.x' | 'transform.y' | 'transform.scaleX' | 'transform.scaleY' | 'transform.rotation'
  | 'bounds.width' | 'bounds.height' | 'opacity' | 'radius' | 'fill.color' | 'effect.dissolve';
export interface MotionTarget { id: string; selector: { type: SelectorType; value: string } }
export interface Keyframe { at: number; value: number; easing?: EasingSpec }
export interface TimelineTrack {
  id: string; targetId: string; property: MotionProperty; keyframes: Keyframe[];
  composite?: 'replace' | 'add' | 'multiply';
}
export interface MotionDocument {
  schemaVersion: '1.0' | '1.1' | '1.2'; id: string; name: string; description?: string;
  metadata: { author?: string; createdAt?: string; tags?: string[]; source?: MotionSource };
  defaults: { duration: number; easing: EasingSpec };
  targets: MotionTarget[]; timeline: TimelineTrack[];
}
export interface MotionValidationResult { valid: boolean; errors: string[] }

export const MOTION_IR_LIMITS = Object.freeze({
  maxDocumentBytes: 256_000, maxTargets: 256, maxTracks: 100, maxKeyframesPerTrack: 200,
  maxTotalKeyframes: 200, maxStringLength: 1024, maxDuration: 5_000,
});

const ROOT_KEYS = ['schemaVersion','id','name','description','metadata','defaults','targets','timeline'];
const PROPERTY_SET = new Set<string>([
  'transform.x','transform.y','transform.scaleX','transform.scaleY','transform.rotation',
  'bounds.width','bounds.height','opacity','radius','fill.color',
]);
const PRESETS = new Set(['easeIn','easeOut','easeInOut']);
const SOURCE = new Set(['manual','ai','imported']);
const COMPOSITES = new Set(['replace','add','multiply']);

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const MAX_DEPTH = 32;
function inspectJsonValue(root: unknown, errors: string[]): void {
  const seen = new WeakSet<object>();
  const stack: Array<{ value: unknown; path: string; depth: number }> = [{ value: root, path: '$', depth: 0 }];
  let nodes = 0;
  let estimatedBytes = 0;
  const addBytes = (count: number): boolean => {
    estimatedBytes += count;
    if (estimatedBytes > MOTION_IR_LIMITS.maxDocumentBytes) {
      errors.push(`$: document exceeds ${MOTION_IR_LIMITS.maxDocumentBytes} byte budget`);
      return false;
    }
    return true;
  };
  while (stack.length) {
    const { value, path, depth } = stack.pop()!;
    if (++nodes > 20_000) { errors.push('$: JSON value exceeds node budget'); return; }
    if (value === null) { if (!addBytes(4)) return; continue; }
    if (typeof value === 'string') { if (!addBytes(value.length * 3 + 2)) return; continue; }
    if (typeof value === 'boolean') { if (!addBytes(value ? 4 : 5)) return; continue; }
    if (typeof value === 'number') { if (!Number.isFinite(value)) errors.push(`${path}: non-finite number is not JSON data`); else if (!addBytes(32)) return; continue; }
    if (typeof value !== 'object') { errors.push(`${path}: value is not representable as JSON`); continue; }
    if (seen.has(value)) { errors.push(`${path}: cycles or repeated object references are not allowed`); continue; }
    seen.add(value);
    if (depth >= MAX_DEPTH) { errors.push(`${path}: maximum JSON nesting depth ${MAX_DEPTH} exceeded`); continue; }
    if (Array.isArray(value)) {
      if (value.length > 20_000) { errors.push(`${path}: array exceeds node budget`); return; }
      if (!addBytes(value.length + 2)) return;
      for (let i = 0; i < value.length; i++) {
        if (!(i in value)) errors.push(`${path}[${i}]: sparse array slot is not JSON data`);
        else stack.push({ value: value[i], path: `${path}[${i}]`, depth: depth + 1 });
      }
      continue;
    }
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
      errors.push(`${path}: expected plain JSON object`); continue;
    }
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key === 'string' && !addBytes(key.length * 3 + 4)) return;
      if (typeof key !== 'string') { errors.push(`${path}: symbol keys are not JSON data`); continue; }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !('value' in descriptor)) { errors.push(`${path}.${key}: accessors are not JSON data`); continue; }
      stack.push({ value: descriptor.value, path: `${path}.${key}`, depth: depth + 1 });
    }
  }
}
function exact(o: Obj, keys: string[], path: string, errors: string[]): void {
  for (const k of Object.keys(o)) if (!keys.includes(k)) errors.push(`${path}.${k}: unknown property`);
}
function str(x: unknown, path: string, errors: string[], max: number = MOTION_IR_LIMITS.maxStringLength): x is string {
  if (typeof x !== 'string' || !x.trim() || x.length > max) { errors.push(`${path}: expected non-empty string (max ${max})`); return false; }
  return true;
}
function number(x: unknown, path: string, errors: string[], min: number, max: number): x is number {
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max) { errors.push(`${path}: expected finite number in [${min}, ${max}]`); return false; }
  return true;
}
function easing(x: unknown, path: string, errors: string[], extended = false): void {
  if (!isObj(x)) { errors.push(`${path}: expected easing object`); return; }
  if (x.type === 'linear') exact(x, ['type'], path, errors);
  else if (x.type === 'preset') {
    exact(x, ['type','name'], path, errors);
    if (typeof x.name !== 'string' || !PRESETS.has(x.name)) errors.push(`${path}.name: unsupported easing preset`);
  } else if (extended && x.type === 'cubicBezier') {
    exact(x, ['type','x1','y1','x2','y2'], path, errors);
    for (const k of ['x1','x2']) number(x[k], `${path}.${k}`, errors, 0, 1);
    for (const k of ['y1','y2']) number(x[k], `${path}.${k}`, errors, -10, 10);
  } else if (extended && x.type === 'spring') {
    exact(x, ['type','stiffness','damping','mass','initialVelocity'], path, errors);
    number(x.stiffness, `${path}.stiffness`, errors, 0.001, 10_000);
    number(x.damping, `${path}.damping`, errors, 0, 1_000);
    number(x.mass, `${path}.mass`, errors, 0.001, 1_000);
    if (x.initialVelocity !== undefined) number(x.initialVelocity, `${path}.initialVelocity`, errors, -1_000, 1_000);
  } else if (extended && x.type === 'steps') {
    exact(x, ['type','count','position'], path, errors);
    number(x.count, `${path}.count`, errors, 1, 1_000);
    if (!Number.isInteger(x.count)) errors.push(`${path}.count: expected integer`);
    if (x.position !== 'start' && x.position !== 'end') errors.push(`${path}.position: expected start or end`);
  } else errors.push(`${path}.type: unsupported easing for schema version${extended ? ' 1.1/1.2' : ' 1.0 (linear and named presets only)'}`);
}
function validate(doc: unknown): string[] {
  const e: string[] = [];
  inspectJsonValue(doc, e);
  if (!isObj(doc)) return [...e, '$: expected MotionDocument object'];
  if (e.length) return e;
  exact(doc, ROOT_KEYS, '$', e);
  if (doc.schemaVersion !== '1.0' && doc.schemaVersion !== '1.1' && doc.schemaVersion !== '1.2') e.push('$.schemaVersion: unsupported schema version (expected 1.0, 1.1 or 1.2)');
  str(doc.id, '$.id', e); str(doc.name, '$.name', e);
  if (doc.description !== undefined && (typeof doc.description !== 'string' || doc.description.length > MOTION_IR_LIMITS.maxStringLength)) e.push('$.description: expected string within length limit');
  if (isObj(doc.metadata)) {
    exact(doc.metadata, ['author','createdAt','tags','source'], '$.metadata', e);
    for (const k of ['author','createdAt'] as const) if (doc.metadata[k] !== undefined) str(doc.metadata[k], `$.metadata.${k}`, e);
    if (doc.metadata.source !== undefined && (typeof doc.metadata.source !== 'string' || !SOURCE.has(doc.metadata.source))) e.push('$.metadata.source: unsupported source');
    if (doc.metadata.tags !== undefined) {
      if (!Array.isArray(doc.metadata.tags) || doc.metadata.tags.length > 64) e.push('$.metadata.tags: expected array (max 64)');
      else doc.metadata.tags.forEach((v,i) => str(v, `$.metadata.tags[${i}]`, e, 128));
    }
  } else e.push('$.metadata: expected object');
  if (isObj(doc.defaults)) {
    exact(doc.defaults, ['duration','easing'], '$.defaults', e);
    number(doc.defaults.duration, '$.defaults.duration', e, 0, MOTION_IR_LIMITS.maxDuration);
    easing(doc.defaults.easing, '$.defaults.easing', e, doc.schemaVersion !== '1.0');
  } else e.push('$.defaults: expected object');

  const targets = Array.isArray(doc.targets) ? doc.targets : [];
  if (!Array.isArray(doc.targets) || targets.length > MOTION_IR_LIMITS.maxTargets) e.push(`$.targets: expected array (max ${MOTION_IR_LIMITS.maxTargets})`);
  const targetIds = new Set<string>();
  targets.forEach((t,i) => {
    const p = `$.targets[${i}]`;
    if (!isObj(t)) { e.push(`${p}: expected object`); return; }
    exact(t, ['id','selector'], p, e);
    if (str(t.id, `${p}.id`, e)) { if (targetIds.has(t.id)) e.push(`${p}.id: duplicate target id '${t.id}'`); targetIds.add(t.id); }
    if (!isObj(t.selector)) e.push(`${p}.selector: expected object`);
    else {
      exact(t.selector, ['type','value'], `${p}.selector`, e);
      if (typeof t.selector.type !== 'string' || !['componentId','morphId','role'].includes(t.selector.type)) e.push(`${p}.selector.type: unsupported selector type`);
      str(t.selector.value, `${p}.selector.value`, e);
    }
  });
  const tracks = Array.isArray(doc.timeline) ? doc.timeline : [];
  if (!Array.isArray(doc.timeline) || tracks.length > MOTION_IR_LIMITS.maxTracks) e.push(`$.timeline: expected array (max ${MOTION_IR_LIMITS.maxTracks})`);
  const trackIds = new Set<string>(); let totalFrames = 0;
  tracks.forEach((t,i) => {
    const p = `$.timeline[${i}]`;
    if (!isObj(t)) { e.push(`${p}: expected object`); return; }
    exact(t, ['id','targetId','property','keyframes','composite'], p, e);
    if (str(t.id, `${p}.id`, e)) { if (trackIds.has(t.id)) e.push(`${p}.id: duplicate track id '${t.id}'`); trackIds.add(t.id); }
    if (str(t.targetId, `${p}.targetId`, e) && !targetIds.has(t.targetId)) e.push(`${p}.targetId: dangling target reference '${t.targetId}'`);
    const dissolve = t.property === 'effect.dissolve';
    const supported = dissolve ? doc.schemaVersion === '1.2' : typeof t.property === 'string' && PROPERTY_SET.has(t.property);
    if (!supported) e.push(`${p}.property: unsupported property path`);
    if (t.composite !== undefined && (typeof t.composite !== 'string' || !COMPOSITES.has(t.composite))) e.push(`${p}.composite: unsupported composite mode`);
    if (!Array.isArray(t.keyframes) || t.keyframes.length < 2 || t.keyframes.length > MOTION_IR_LIMITS.maxKeyframesPerTrack) { e.push(`${p}.keyframes: expected 2..${MOTION_IR_LIMITS.maxKeyframesPerTrack} frames`); return; }
    totalFrames += t.keyframes.length;
    let prev = -1;
    t.keyframes.forEach((f,j) => {
      const q = `${p}.keyframes[${j}]`;
      if (!isObj(f)) { e.push(`${q}: expected object`); return; }
      exact(f, ['at','value','easing'], q, e);
      number(f.at, `${q}.at`, e, 0, 1);
      if (typeof f.at === 'number' && Number.isFinite(f.at)) { if (f.at <= prev) e.push(`${q}.at: keyframes must be strictly increasing`); prev = f.at; }
      const nonnegative = ['bounds.width','bounds.height','radius','transform.scaleX','transform.scaleY','fill.color'].includes(typeof t.property === 'string' ? t.property : '');
      const unit = t.property === 'opacity' || dissolve;
      const min = unit || nonnegative ? 0 : -1_000_000;
      const max = unit ? 1 : t.property === 'fill.color' ? 0xffffff : 1_000_000;
      number(f.value, `${q}.value`, e, min, max);
      if (t.property === 'fill.color' && typeof f.value === 'number' && !Number.isInteger(f.value)) e.push(`${q}.value: color must be an integer RGB value`);
      if (f.easing !== undefined) easing(f.easing, `${q}.easing`, e, doc.schemaVersion !== '1.0');
    });
  });
  if (totalFrames > MOTION_IR_LIMITS.maxTotalKeyframes) e.push(`$.timeline: total keyframes exceed ${MOTION_IR_LIMITS.maxTotalKeyframes}`);
  // Effects and other Phase-5 capabilities are rejected as unknown root keys, with an explicit diagnostic.
  if ('effects' in doc || 'springs' in doc || 'morph' in doc) e.push('$: effects, spring easing and morph properties are not supported in Phase 1');
  try {
    const json = JSON.stringify(doc);
    if (json === undefined || new TextEncoder().encode(json).byteLength > MOTION_IR_LIMITS.maxDocumentBytes) e.push(`$: document exceeds ${MOTION_IR_LIMITS.maxDocumentBytes} byte budget`);
  } catch { e.push('$: document must be JSON-serializable'); }
  return e;
}

/** Validates untrusted JSON-compatible input against its explicit version profile. */
export function validateMotionDocument(input: unknown): MotionValidationResult {
  const errors = validate(input);
  return { valid: errors.length === 0, errors };
}
/** Parses and validates JSON text, giving actionable parse or validation errors. */
export function parseMotionDocument(json: string): MotionDocument {
  let value: unknown;
  try { value = JSON.parse(json) as unknown; }
  catch (error) { throw new Error(`Invalid MotionDocument JSON: ${error instanceof Error ? error.message : String(error)}`); }
  const result = validateMotionDocument(value);
  if (!result.valid) throw new Error(`Invalid MotionDocument:\n${result.errors.map(x => `- ${x}`).join('\n')}`);
  return value as MotionDocument;
}
/** Validates and returns an isolated JSON deep copy. This does not create a runtime animation. */
export function defineMotion(document: MotionDocument): MotionDocument {
  const result = validateMotionDocument(document);
  if (!result.valid) throw new Error(`Invalid MotionDocument:\n${result.errors.map(x => `- ${x}`).join('\n')}`);
  return JSON.parse(JSON.stringify(document)) as MotionDocument;
}

/** Declare the complete-to-dispersed progress of one component. Duration is in milliseconds. */
export function defineDissolveMotion(targetId: string, durationMs = 700): MotionDocument {
  return defineMotion({
    schemaVersion: '1.2', id: 'dissolve', name: 'Particle dissolve', metadata: { source: 'manual' },
    defaults: { duration: durationMs, easing: { type: 'linear' } },
    targets: [{ id: 'subject', selector: { type: 'componentId', value: targetId } }],
    timeline: [{ id: 'dissolve', targetId: 'subject', property: 'effect.dissolve',
      keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }],
  });
}
