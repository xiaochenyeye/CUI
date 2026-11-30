import type { UINode } from '@gpu-ui/scene';

export type LayoutSize = number | 'auto' | 'fill';
export interface Size { width: number; height: number }
export interface LayoutSpec {
  mode?: 'absolute' | 'stack' | 'row' | 'column';
  x?: number; y?: number; width?: LayoutSize; height?: LayoutSize;
  padding?: number | { top?: number; right?: number; bottom?: number; left?: number };
  gap?: number;
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'center' | 'end';
  minWidth?: number; maxWidth?: number; minHeight?: number; maxHeight?: number;
}
export interface LayoutEngineOptions {
  /** Intrinsic unwrapped text size; this engine does not infer font metrics or line wrapping. */
  measureText?: (node: UINode) => Size;
}
type Padding = { top: number; right: number; bottom: number; left: number };
const nonnegative = (n: number) => Number.isFinite(n) ? Math.max(0, n) : 0;
function padding(spec: LayoutSpec): Padding {
  const p = spec.padding;
  if (typeof p === 'number') { const v = nonnegative(p); return { top: v, right: v, bottom: v, left: v }; }
  return { top: nonnegative(p?.top ?? 0), right: nonnegative(p?.right ?? 0), bottom: nonnegative(p?.bottom ?? 0), left: nonnegative(p?.left ?? 0) };
}
function clamp(value: number, min?: number, max?: number): number {
  // A minimum wins when bounds conflict, matching common layout constraint semantics.
  return Math.max(nonnegative(min ?? 0), Math.min(nonnegative(value), max === undefined ? Infinity : nonnegative(max)));
}

/** Explicit two-pass layout. Call layout() after mutations or viewport resize; there is no dirty cache.
 * Unspecified nodes retain manually assigned dimensions. Auto/fill in an auto parent use intrinsic
 * sizes during measurement; fill then receives available space during arrangement. No flex shrinking,
 * wrapping, clipping, margin, percentage sizes, or text shaping is provided.
 */
export class LayoutEngine {
  private readonly specs = new WeakMap<UINode, LayoutSpec>();
  constructor(private readonly options: LayoutEngineOptions = {}) {}
  set(node: UINode, spec: LayoutSpec): this {
    this.specs.set(node, { ...spec, padding: typeof spec.padding === 'object' ? { ...spec.padding } : spec.padding });
    return this;
  }
  remove(node: UINode): boolean { return this.specs.delete(node); }

  layout(root: UINode, viewport?: Size): void {
    const measured = new Map<UINode, Size>();
    const measure = (node: UINode): Size => {
      const spec = this.specs.get(node), s = spec ?? {}, p = padding(s);
      const children = node.children.filter(child => !child.destroyed);
      const sizes = children.map(measure), row = s.mode === 'row', column = s.mode === 'column';
      const gap = nonnegative(s.gap ?? 0) * Math.max(0, children.length - 1);
      let contentW = 0, contentH = 0;
      sizes.forEach((size, i) => {
        const childSpec = this.specs.get(children[i]);
        if (row) { contentW += size.width; contentH = Math.max(contentH, size.height); }
        else if (column) { contentH += size.height; contentW = Math.max(contentW, size.width); }
        else {
          contentW = Math.max(contentW, size.width + (s.mode === 'stack' ? 0 : childSpec ? childSpec.x ?? 0 : children[i].layout.x - p.left));
          contentH = Math.max(contentH, size.height + (s.mode === 'stack' ? 0 : childSpec ? childSpec.y ?? 0 : children[i].layout.y - p.top));
        }
      });
      if (row) contentW += gap;
      if (column) contentH += gap;
      const text = node.type === 'text' ? this.options.measureText?.(node) : undefined;
      const intrinsic = { width: Math.max(contentW, text?.width ?? 0) + p.left + p.right,
        height: Math.max(contentH, text?.height ?? 0) + p.top + p.bottom };
      const size = { width: clamp(typeof s.width === 'number' ? s.width : s.width ? intrinsic.width : node.layout.width, s.minWidth, s.maxWidth),
        height: clamp(typeof s.height === 'number' ? s.height : s.height ? intrinsic.height : node.layout.height, s.minHeight, s.maxHeight) };
      measured.set(node, size);
      return size;
    };
    const arrange = (node: UINode, allocated: Size): void => {
      const spec = this.specs.get(node), s = spec ?? {}, p = padding(s);
      node.layout.width = clamp(allocated.width, s.minWidth, s.maxWidth);
      node.layout.height = clamp(allocated.height, s.minHeight, s.maxHeight);
      const inner = { width: Math.max(0, node.layout.width - p.left - p.right), height: Math.max(0, node.layout.height - p.top - p.bottom) };
      const children = node.children.filter(child => !child.destroyed);
      const row = s.mode === 'row', column = s.mode === 'column', linear = row || column;
      const main: keyof Size = row ? 'width' : 'height', cross: keyof Size = row ? 'height' : 'width';
      const gap = nonnegative(s.gap ?? 0);
      const sizes = children.map(child => ({ ...measured.get(child)! }));
      if (linear) {
        const fill = children.map((child, i) => ({ i, s: this.specs.get(child) ?? {} })).filter(item => item.s[main] === 'fill');
        const fillIndices = new Set(fill.map(item => item.i));
        let remaining = inner[main] - gap * Math.max(0, children.length - 1) - sizes.reduce((sum, size, i) => sum + (fillIndices.has(i) ? 0 : size[main]), 0);
        // Find a common share under each child's bounds. Minima may intentionally overflow.
        const bounded = (share: number, cs: LayoutSpec) => clamp(share, row ? cs.minWidth : cs.minHeight, row ? cs.maxWidth : cs.maxHeight);
        remaining = Math.max(0, remaining);
        let low = 0, high = remaining;
        for (let iteration = 0; iteration < 64 && fill.length; iteration++) {
          const share = (low + high) / 2;
          if (fill.reduce((sum, item) => sum + bounded(share, item.s), 0) > remaining) high = share;
          else low = share;
        }
        for (const item of fill) sizes[item.i][main] = bounded(low, item.s);
      }
      children.forEach((child, i) => {
        const cs = this.specs.get(child) ?? {};
        for (const axis of ['width', 'height'] as const) {
          if (linear && axis === main) continue;
          if (cs[axis] === 'fill' || (s.align === 'stretch' && (linear ? axis === cross : s.mode === 'stack') && (cs[axis] === undefined || cs[axis] === 'auto'))) {
            sizes[i][axis] = clamp(inner[axis], axis === 'width' ? cs.minWidth : cs.minHeight, axis === 'width' ? cs.maxWidth : cs.maxHeight);
          }
        }
      });
      const used = linear ? sizes.reduce((sum, size) => sum + size[main], 0) + gap * Math.max(0, children.length - 1) : 0;
      const factor = (value: string | undefined) => value === 'center' ? 0.5 : value === 'end' ? 1 : 0;
      let cursor = linear ? Math.max(0, inner[main] - used) * factor(s.justify) : 0;
      children.forEach((child, i) => {
        const cs = this.specs.get(child), size = sizes[i];
        if (linear) {
          const crossOffset = Math.max(0, inner[cross] - size[cross]) * factor(s.align);
          child.layout.x = p.left + (row ? cursor : crossOffset);
          child.layout.y = p.top + (row ? crossOffset : cursor);
          cursor += size[main] + gap;
        } else if (s.mode === 'stack') {
          child.layout.x = p.left + Math.max(0, inner.width - size.width) * factor(s.align);
          child.layout.y = p.top + Math.max(0, inner.height - size.height) * factor(s.justify);
        } else {
          // Unmanaged nodes retain manual positions; managed absolute positions default to zero.
          child.layout.x = cs ? p.left + (cs.x ?? 0) : child.layout.x;
          child.layout.y = cs ? p.top + (cs.y ?? 0) : child.layout.y;
        }
        arrange(child, size);
      });
    };
    if (root.destroyed) return;
    const intrinsic = measure(root), spec = this.specs.get(root);
    if (spec?.x !== undefined) root.layout.x = spec.x;
    if (spec?.y !== undefined) root.layout.y = spec.y;
    arrange(root, {
      width: spec?.width === 'fill' && viewport ? viewport.width : intrinsic.width,
      height: spec?.height === 'fill' && viewport ? viewport.height : intrinsic.height,
    });
  }
}
