import type { UINode } from './index';

export interface Point { x: number; y: number }
/** Affine matrix: x' = a*x + c*y + tx; y' = b*x + d*y + ty. Rotation is radians. */
export interface TransformMatrix { a: number; b: number; c: number; d: number; tx: number; ty: number }
export interface Bounds { x: number; y: number; width: number; height: number }

export function getWorldTransform(node: UINode): TransformMatrix {
  const chain: UINode[] = [];
  for (let n: UINode | null = node; n; n = n.parent) chain.push(n);
  let m: TransformMatrix = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
  for (const n of chain.reverse()) {
    const t = n.transform, cos = Math.cos(t.rotation), sin = Math.sin(t.rotation);
    const a = cos * t.scaleX, b = sin * t.scaleX, c = -sin * t.scaleY, d = cos * t.scaleY;
    const x = n.layout.x + t.x, y = n.layout.y + t.y;
    m = { a: m.a * a + m.c * b, b: m.b * a + m.d * b,
      c: m.a * c + m.c * d, d: m.b * c + m.d * d,
      tx: m.a * x + m.c * y + m.tx, ty: m.b * x + m.d * y + m.ty };
  }
  return m;
}

export function worldToLocal(node: UINode, point: Point): Point | null {
  const m = getWorldTransform(node), det = m.a * m.d - m.b * m.c;
  if (!Number.isFinite(det) || det === 0) return null;
  const x = point.x - m.tx, y = point.y - m.ty;
  const local = { x: (m.d * x - m.c * y) / det, y: (-m.b * x + m.a * y) / det };
  return Number.isFinite(local.x) && Number.isFinite(local.y) ? local : null;
}

/** Axis-aligned bounds of the node's own layout rectangle (does not union descendants). */
export function getWorldBounds(node: UINode): Bounds {
  const m = getWorldTransform(node), w = node.layout.width, h = node.layout.height;
  const xs = [m.tx, m.a * w + m.tx, m.c * h + m.tx, m.a * w + m.c * h + m.tx];
  const ys = [m.ty, m.b * w + m.ty, m.d * h + m.ty, m.b * w + m.d * h + m.ty];
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function available(node: UINode): boolean {
  return !node.destroyed && !node.disabled && !node.eventBlocked && !node.renderSuppressed && node.visible && node.opacity > 0;
}

function containsPoint(node: UINode, point: Point, rounded = node.type === 'rect'): boolean {
  const p = worldToLocal(node, point), { width: w, height: h } = node.layout;
  if (!p || w <= 0 || h <= 0 || p.x < 0 || p.y < 0 || p.x > w || p.y > h) return false;
  if (rounded) {
    const r = Math.max(0, Math.min(node.style.radius, w / 2, h / 2));
    const dx = p.x - Math.max(r, Math.min(w - r, p.x));
    const dy = p.y - Math.max(r, Math.min(h - r, p.y));
    if (dx * dx + dy * dy > r * r) return false;
  }
  return true;
}

/** Topmost interactive node. Children may overflow unless an ancestor explicitly clips. */
export function hitTest(root: UINode, point: Point): UINode | null {
  for (let n = root.parent; n; n = n.parent) {
    if (!available(n) || (n.clip && !containsPoint(n, point, true))) return null;
  }
  function visit(node: UINode): UINode | null {
    if (!available(node) || (node.clip && !containsPoint(node, point, true))) return null;
    const children = node.children.map((child, index) => ({ child, index }))
      .sort((a, b) => b.child.zIndex - a.child.zIndex || b.index - a.index);
    for (const { child } of children) { const found = visit(child); if (found) return found; }
    return node.interactive && containsPoint(node, point) ? node : null;
  }
  return visit(root);
}
