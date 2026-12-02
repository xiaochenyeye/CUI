import { UINode } from '@gpu-ui/scene';
import type { SceneIRv1 } from './compile';

/** Coordinates from DOM layout stay separate from runtime-owned visual transforms. */
export class Projection {
  readonly root = new UINode({ id: '@internal/region', type: 'container' });
  readonly nodes = new Map<string, UINode>();
  private readonly clipGroups = new WeakMap<UINode, UINode>();
  private readonly sprites = new WeakMap<UINode, UINode>();
  private readonly lineNodes = new WeakMap<UINode, UINode[]>();
  created = 0;

  patch({ nodes: boxes }: SceneIRv1): void {
    const live = new Set<string>();
    const order = new Map<UINode, UINode[]>();
    const retired: UINode[] = [];
    const contentParents = new Map<string, { node: UINode; inset: number }>();
    for (const box of boxes) {
      const group = box.parentId === null ? undefined : contentParents.get(box.parentId);
      const parent = group?.node ?? (box.parentId === null ? this.root : this.nodes.get(box.parentId)!);
      const type = box.imageFrame || box.lines || (box.type === 'rect' && box.fill < 0 && !box.border) ? 'container' : box.type;
      let node = this.nodes.get(box.id);
      if (node?.type !== type) {
        if (node) retired.push(node);
        node = new UINode({ id: box.id, type });
        this.created++;
        this.nodes.set(box.id, node);
      }
      live.add(box.id);
      node.layout.x = box.x - (group?.inset ?? 0);
      node.layout.y = box.y - (group?.inset ?? 0);
      node.layout.width = box.width;
      node.layout.height = box.height;
      node.style.fill = box.fill;
      node.style.color = box.color;
      node.style.radius = box.radius;
      node.style.fontSize = box.fontSize;
      node.opacity = box.opacity;
      node.border = box.border;
      node.clip = box.clip === true && !box.border;
      let inner = this.clipGroups.get(node);
      if (box.border && box.clip) {
        const inset = box.border.width;
        if (!inner) {
          inner = new UINode({ id: `@internal/padding/${box.id}`, type: 'container', clip: true });
          this.clipGroups.set(node, inner);
          node.add(inner);
          this.created++;
        }
        Object.assign(inner.layout, { x: inset, y: inset, width: Math.max(0, box.width - 2 * inset), height: Math.max(0, box.height - 2 * inset) });
        inner.style.radius = Math.max(0, box.radius - inset);
        contentParents.set(box.id, { node: inner, inset });
      } else if (inner) {
        // Children are reparented during this patch before stale groups are destroyed.
        this.clipGroups.delete(node);
        retired.push(inner);
      }
      node.text = box.text;
      const children = this.lineNodes.get(node) ?? [];
      if (box.lines) {
        this.lineNodes.set(node, children);
        for (const [index, line] of box.lines.entries()) {
          let child = children[index];
          if (!child) {
            child = new UINode({ id: `@internal/line/${box.id}/${index}`, type: 'text' });
            node.add(child);
            children.push(child);
            this.created++;
          }
          Object.assign(child.layout, { x: line.x, y: line.y, width: line.width, height: line.height });
          child.text = line.text;
          child.style.color = box.color;
          child.style.fontSize = box.fontSize;
        }
      }
      while (children.length > (box.lines?.length ?? 0)) children.pop()!.destroy();
      let sprite = this.sprites.get(node);
      if (box.imageFrame) {
        if (!sprite) {
          sprite = new UINode({ id: `@internal/image/${box.id}`, type: 'image' });
          node.add(sprite);
          this.sprites.set(node, sprite);
          this.created++;
        }
        Object.assign(sprite.layout, box.imageFrame);
        sprite.src = box.src;
        const { x, y, width, height } = box.imageFrame;
        node.clip = x < 0 || y < 0 || x + width > box.width || y + height > box.height;
      } else if (sprite) {
        sprite.destroy();
        this.sprites.delete(node);
      }
      node.src = box.imageFrame ? undefined : box.src || undefined;
      parent.add(node);
      const siblings = order.get(parent) ?? [];
      siblings.push(node);
      order.set(parent, siblings);
    }
    for (const [id, node] of this.nodes) {
      if (!live.has(id)) { retired.push(node); this.nodes.delete(id); }
    }
    for (const node of retired) node.destroy();
    for (const [parent, children] of order) {
      if (children.some((node, index) => node !== parent.children[index])) {
        for (const node of children) parent.remove(node).add(node);
      }
    }
  }
}
