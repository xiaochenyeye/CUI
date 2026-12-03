import type { MotionProperty } from '@gpu-ui/motion-ir';
import { interpolateColor, interpolateNumber } from '@gpu-ui/animation';
import type { UINode } from '@gpu-ui/scene';

/** A closed, explicit binding: no user-controlled object-path traversal is performed. */
export interface PropertyBinding {
  readonly property: MotionProperty;
  readonly kind: 'number' | 'color';
  readonly range?: readonly [number, number];
  readonly get: (node: UINode) => number;
  readonly set: (node: UINode, value: number) => void;
  readonly interpolate: (from: number, to: number, progress: number) => number;
}

const positive = Object.freeze([0, 1_000_000] as const);
const unit = Object.freeze([0, 1] as const);
const rgb = Object.freeze([0, 0xffffff] as const);
function binding(property: MotionProperty, get: PropertyBinding['get'], set: PropertyBinding['set'], range?: readonly [number, number], kind: PropertyBinding['kind'] = 'number'): PropertyBinding {
  return Object.freeze({ property, kind, range, get, set: (node: UINode, value: number) => {
    set(node, normalizePropertyValue({ property, kind, range }, value));
  }, interpolate: kind === 'color' ? interpolateColor : interpolateNumber });
}

/** Safe public registry. It cannot be extended with arbitrary paths or setters. */
export const PROPERTY_REGISTRY: Readonly<Record<MotionProperty, PropertyBinding>> = Object.freeze({
  'transform.x': binding('transform.x', n => n.transform.x, (n, v) => { n.transform.x = v; }),
  'transform.y': binding('transform.y', n => n.transform.y, (n, v) => { n.transform.y = v; }),
  'transform.scaleX': binding('transform.scaleX', n => n.transform.scaleX, (n, v) => { n.transform.scaleX = v; }, positive),
  'transform.scaleY': binding('transform.scaleY', n => n.transform.scaleY, (n, v) => { n.transform.scaleY = v; }, positive),
  'transform.rotation': binding('transform.rotation', n => n.transform.rotation, (n, v) => { n.transform.rotation = v; }),
  'bounds.width': binding('bounds.width', n => n.layout.width, (n, v) => { n.layout.width = v; }, positive),
  'bounds.height': binding('bounds.height', n => n.layout.height, (n, v) => { n.layout.height = v; }, positive),
  'effect.dissolve': binding('effect.dissolve', n => n.effectDissolve, (n, v) => { n.effectDissolve = v; }, unit),
  opacity: binding('opacity', n => n.opacity, (n, v) => { n.opacity = v; }, unit),
  radius: binding('radius', n => n.style.radius, (n, v) => { n.style.radius = v; }, positive),
  'fill.color': binding('fill.color', n => n.style.fill, (n, v) => { n.style.fill = v; }, rgb, 'color'),
});
export const propertyRegistry = PROPERTY_REGISTRY;

export function getPropertyBinding(property: MotionProperty): PropertyBinding {
  if (!Object.prototype.hasOwnProperty.call(PROPERTY_REGISTRY, property)) throw new Error(`Unsupported motion property '${String(property)}'`);
  return PROPERTY_REGISTRY[property];
}

/** Clamp constrained properties after easing/compositing, without suppressing positional spring overshoot. */
export function normalizePropertyValue(binding: Pick<PropertyBinding, 'property' | 'range' | 'kind'>, value: number): number {
  if (!Number.isFinite(value)) throw new Error(`Motion property '${binding.property}' must be finite`);
  const normalized = binding.range ? Math.min(binding.range[1], Math.max(binding.range[0], value)) : value;
  return binding.kind === 'color' ? Math.round(normalized) : normalized;
}
