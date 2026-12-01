import { UINode } from '@gpu-ui/scene';
import type { CapturedBox } from './capture';

/** Coordinates from DOM layout stay separate from runtime-owned visual transforms. */
export class Projection {
  readonly root = new UINode({ id: '@internal/region', type: 'container' });
  readonly nodes = new Map<string, UINode>();
  private readonly lineNodes = new WeakMap<UINode, UINode[]>();
  created = 0;

  patch(boxes: readonly CapturedBox[]): void {
    const live = new Set<string>();
    const order = new Map<UINode, UINode[]>();
    const retired: UINode[] = [];
    for (const box of boxes) {
      const parent = box.parentId === null ? this.root : this.nodes.get(box.parentId)!;
      const type = box.lines || (box.type === 'rect' && box.fill < 0) ? 'container' : box.type;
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
