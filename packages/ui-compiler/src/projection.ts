import { UINode } from '@gpu-ui/scene';
import type { CapturedBox } from './capture';

/** Coordinates from DOM layout stay separate from runtime-owned visual transforms. */
export class Projection {
  readonly root = new UINode({ id: '@internal/region', type: 'container' });
  readonly nodes = new Map<string, UINode>();
  created = 0;

  patch(boxes: readonly CapturedBox[]): void {
    const live = new Set<string>();
    const order = new Map<UINode, UINode[]>();
    const retired: UINode[] = [];
    for (const box of boxes) {
      const parent = box.parentId === null ? this.root : this.nodes.get(box.parentId)!;
      const type = box.type === 'rect' && box.fill < 0 ? 'container' : box.type;
      let node = this.nodes.get(box.id);
      if (node?.type !== type) {
        if (node) retired.push(node);
        node = new UINode({ id: box.id, type });
        this.created++;
        this.nodes.set(box.id, node);
      }
      live.add(box.id);
      node.layout.x = box.x;
      node.layout.y = box.y;
      node.layout.width = box.width;
      node.layout.height = box.height;
      node.style.fill = box.fill;
      node.style.color = box.color;
      node.style.radius = box.radius;
      node.style.fontSize = box.fontSize;
      node.opacity = box.opacity;
      node.text = box.text;
      node.src = box.src || undefined;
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
