import { UINode, getWorldTransform, type TransformMatrix } from '@gpu-ui/scene';

export interface MorphGeometry {
  x: number; y: number; width: number; height: number;
  radius: number; fill: number; opacity: number;
}
export interface CaptureGeometryResult { geometry: MorphGeometry; supported: boolean; reason?: string }
export interface ContentCloneOptions { idPrefix: string }
export const CONTENT_CLONE_LIMITS = Object.freeze({ maxNodes: 256, maxDepth: 16 });

function multiply(l: TransformMatrix, r: TransformMatrix): TransformMatrix {
  return { a: l.a * r.a + l.c * r.b, b: l.b * r.a + l.d * r.b,
    c: l.a * r.c + l.c * r.d, d: l.b * r.c + l.d * r.d,
    tx: l.a * r.tx + l.c * r.ty + l.tx, ty: l.b * r.tx + l.d * r.ty + l.ty };
}
const identity = (): TransformMatrix => ({ a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 });
const finite = (value: number): number => Number.isFinite(value) ? value : 0;

/** Capture the node's own bounds in root-local coordinates, not window/device pixels.
 * Hidden targets remain valid. Opacity includes ancestors below root, but not root itself.
 * Unsupported surfaces still supply AABB geometry so callers can crossfade instead.
 */
export function captureGeometry(node: UINode, root: UINode): CaptureGeometryResult {
  const chain: UINode[] = [];
  let current: UINode | null = node;
  while (current && current !== root) {
    if (current.destroyed) throw new Error('Cannot capture a destroyed node');
    chain.push(current); current = current.parent;
  }
  if (current !== root || root.destroyed) throw new Error('Morph node must be mounted under a live root');
  const world = getWorldTransform(node), base = getWorldTransform(root);
  const det = base.a * base.d - base.b * base.c;
  let relative: TransformMatrix;
  let reason: string | undefined;
  if (Number.isFinite(det) && det !== 0) {
    relative = multiply({ a: base.d / det, b: -base.b / det, c: -base.c / det, d: base.a / det,
      tx: (base.c * base.ty - base.d * base.tx) / det,
      ty: (base.b * base.tx - base.a * base.ty) / det }, world);
  } else {
    // A singular root has no world inverse; preserve its intrinsic local bounds for fallback.
    reason = 'Root transform is degenerate';
    relative = identity();
    for (const n of [...chain].reverse()) {
      const t = n.transform, cos = Math.cos(t.rotation), sin = Math.sin(t.rotation);
      relative = multiply(relative, { a: cos * t.scaleX, b: sin * t.scaleX,
        c: -sin * t.scaleY, d: cos * t.scaleY, tx: t.x + n.layout.x, ty: t.y + n.layout.y });
    }
  }
  const m = relative, w = node.layout.width, h = node.layout.height;
  const xs = [m.tx, m.tx + m.a * w, m.tx + m.c * h, m.tx + m.a * w + m.c * h];
  const ys = [m.ty, m.ty + m.b * w, m.ty + m.d * h, m.ty + m.b * w + m.d * h];
  const x = Math.min(...xs), y = Math.min(...ys);
  const width = Math.max(...xs) - x, height = Math.max(...ys) - y;
  let opacity = 1;
  for (const n of chain) opacity *= n.opacity;
  const radius = Math.max(0, Math.min(node.style.radius * Math.min(Math.abs(m.a), Math.abs(m.d)), width / 2, height / 2));
  if (![...Object.values(m), w, h, radius, opacity, node.style.fill].every(Number.isFinite)) reason ??= 'Non-finite geometry';
  else if (w <= 0 || h <= 0 || m.a <= 0 || m.d <= 0) reason ??= 'Mirrored or degenerate geometry';
  else if (Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9) reason ??= 'Rotation or skew is unsupported';
  if (node.type !== 'rect') reason ??= 'Only rect surfaces support geometric morphing';
  const geometry: MorphGeometry = { x: finite(x), y: finite(y), width: finite(width), height: finite(height),
    radius: finite(radius), fill: Math.max(0, Math.min(0xffffff, Math.round(finite(node.style.fill)))),
    opacity: Math.max(0, Math.min(1, finite(opacity))) };
  return reason ? { geometry, supported: false, reason } : { geometry, supported: true };
}

/** Structural content clone only: no texture capture, event handlers, semantic IDs or live state.
 * The surface itself is replaced with a neutral container; children retain local visual fields.
 * Exceeding the fixed budget throws rather than silently omitting content.
 */
export function createContentClone(node: UINode, { idPrefix }: ContentCloneOptions): UINode {
  if (!idPrefix.trim()) throw new Error('Clone idPrefix must be non-empty');
  if (node.destroyed) throw new Error('Cannot clone a destroyed node');
  const container = new UINode({ id: `${idPrefix}:content`, type: 'container', disabled: true, interactive: false });
  let count = 1;
  function copy(source: UINode, parent: UINode, depth: number): void {
    if (++count > CONTENT_CLONE_LIMITS.maxNodes || depth > CONTENT_CLONE_LIMITS.maxDepth) {
      throw new Error('Content clone exceeds node/depth budget (256 nodes, depth 16)');
    }
    if (source.destroyed) throw new Error('Cannot clone a destroyed child');
    const clone = new UINode({ id: `${idPrefix}:node:${count - 1}`, type: source.type, disabled: true, interactive: false });
    const t = source.transform, l = source.layout, s = source.style;
    Object.assign(clone.transform, { x: t.x, y: t.y, scaleX: t.scaleX, scaleY: t.scaleY, rotation: t.rotation });
    Object.assign(clone.layout, { x: l.x, y: l.y, width: l.width, height: l.height });
    Object.assign(clone.style, { fill: s.fill, radius: s.radius, color: s.color, fontSize: s.fontSize });
    clone.text = source.text; clone.src = source.src;
    clone.visible = source.visible && !source.renderSuppressed; clone.opacity = source.opacity; clone.zIndex = source.zIndex;
    clone.clip = source.clip; clone.eventBlocked = true;
    parent.add(clone);
    for (const child of source.children) copy(child, clone, depth + 1);
  }
  try { for (const child of node.children) copy(child, container, 1); }
  catch (error) { container.destroy(); throw error; }
  return container;
}
