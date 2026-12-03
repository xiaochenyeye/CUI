export * from './geometry';

export type NodeType = 'container' | 'rect' | 'text' | 'image';
export interface NodeOptions {
  id: string; type: NodeType; x?: number; y?: number; width?: number; height?: number;
  fill?: number; radius?: number; text?: string; fontSize?: number; color?: number;
  src?: string; interactive?: boolean; role?: string; morphId?: string;
  disabled?: boolean; transitionHost?: boolean; clip?: boolean;
  eventBlocked?: boolean; renderSuppressed?: boolean;
}
export interface UIEvent {
  type?: string; target?: UINode; currentTarget?: UINode; originalEvent?: unknown;
  propagationStopped?: boolean; stopPropagation?: () => void; [key: string]: unknown;
}
export type EventHandler = (event: UIEvent) => void;

export class UINode {
  readonly id: string;
  readonly type: NodeType;
  readonly transform: { x: number; y: number; scaleX: number; scaleY: number; rotation: number };
  readonly layout: { x: number; y: number; width: number; height: number };
  readonly style: { fill: number; radius: number; color: number; fontSize: number };
  /** Optional uniform solid border painted inside the rect's layout box. */
  border?: Readonly<{ width: number; color: number }>;
  disabled: boolean;
  transitionHost: boolean;
  /** Clip this node and its descendants to the rounded layout box. */
  clip: boolean;
  /** Block input for this subtree without changing its visibility. */
  eventBlocked: boolean;
  /** Suppress rendering without changing logical visibility or geometry capture. */
  renderSuppressed: boolean;
  /** Normalized particle dissolve progress (0 intact, 1 fully dispersed). */
  effectDissolve = 0;
  opacity = 1;
  visible = true;
  zIndex = 0;
  text: string;
  src: string | undefined;
  interactive: boolean;
  role: string | undefined;
  morphId: string | undefined;
  private childNodes: UINode[] = [];
  private parentNode: UINode | null = null;
  private handlers = new Map<string, Set<EventHandler>>();
  private disposed = false;

  constructor(options: NodeOptions) {
    if (!options.id) throw new Error('Node id must be non-empty');
    this.id = options.id;
    this.type = options.type;
    this.transform = { x: options.x ?? 0, y: options.y ?? 0, scaleX: 1, scaleY: 1, rotation: 0 };
    this.layout = { x: 0, y: 0, width: options.width ?? 0, height: options.height ?? 0 };
    this.disabled = options.disabled ?? false;
    this.transitionHost = options.transitionHost ?? false;
    this.clip = options.clip ?? false;
    this.eventBlocked = options.eventBlocked ?? false;
    this.renderSuppressed = options.renderSuppressed ?? false;
    this.style = { fill: options.fill ?? 0xffffff, radius: options.radius ?? 0,
      color: options.color ?? 0x000000, fontSize: options.fontSize ?? 16 };
    this.text = options.text ?? '';
    this.src = options.src;
    this.interactive = options.interactive ?? false;
    this.role = options.role;
    this.morphId = options.morphId;
  }
  get children(): readonly UINode[] { return this.childNodes; }
  get parent(): UINode | null { return this.parentNode; }
  get destroyed(): boolean { return this.disposed; }

  add(child: UINode): this {
    if (this.disposed || child.disposed) throw new Error('Cannot attach destroyed nodes');
    for (let node: UINode | null = this; node; node = node.parent) {
      if (node === child) throw new Error('Scene graph cannot contain cycles');
    }
    if (child.parentNode === this) return this;
    child.parentNode?.remove(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return this;
  }
  remove(child: UINode): this {
    const index = this.childNodes.indexOf(child);
    if (index !== -1) { this.childNodes.splice(index, 1); child.parentNode = null; }
    return this;
  }
  on(type: string, handler: EventHandler): () => void {
    if (this.disposed) throw new Error('Cannot listen on destroyed nodes');
    let listeners = this.handlers.get(type);
    if (!listeners) this.handlers.set(type, listeners = new Set());
    listeners.add(handler);
    return () => { listeners.delete(handler); };
  }
  emit(type: string, event: UIEvent = {}): void {
    if (this.disposed) return;
    event.type = type;
    event.target ??= this;
    const originalStop = event.stopPropagation;
    event.stopPropagation = () => { event.propagationStopped = true; originalStop?.(); };
    for (let node: UINode | null = this; node; node = node.parent) {
      event.currentTarget = node;
      for (const handler of [...(node.handlers.get(type) ?? [])]) handler(event);
      if (event.propagationStopped) break;
    }
  }
  traverse(visitor: (node: UINode) => void): void {
    visitor(this);
    for (const child of [...this.childNodes]) child.traverse(visitor);
  }
  destroy(): void {
    if (this.disposed) return;
    this.parentNode?.remove(this);
    for (const child of [...this.childNodes]) child.destroy();
    this.handlers.clear();
    this.disposed = true;
  }
}

export class Scene {
  readonly root: UINode;
  constructor(root = new UINode({ id: 'root', type: 'container' })) { this.root = root; }
  traverse(visitor: (node: UINode) => void): void { this.root.traverse(visitor); }
  find(id: string): UINode | undefined {
    let result: UINode | undefined;
    this.traverse(node => { if (node.id === id) result = node; });
    return result;
  }
  destroy(): void { this.root.destroy(); }
}
