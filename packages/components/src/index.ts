import { UINode, type UIEvent } from '@gpu-ui/scene';

export interface ButtonOptions { id: string; text: string; width?: number; height?: number; disabled?: boolean; morphId?: string }
/** Logical Button backed by scene nodes. Rendering and activation scheduling remain outside the component. */
export class Button {
  readonly node: UINode;
  readonly label: UINode;
  private hovered = false;
  private pressed = false;
  private focused = false;
  private removers: (() => void)[] = [];
  constructor(options: ButtonOptions) {
    this.node = new UINode({ id: options.id, type: 'rect', width: options.width ?? 180, height: options.height ?? 48,
      fill: 0xc1e799, radius: 10, interactive: true, disabled: options.disabled, transitionHost: true, morphId: options.morphId, role: 'button' });
    this.label = new UINode({ id: `${options.id}-label`, type: 'text', text: options.text, fontSize: 14, color: 0x142316 });
    this.node.add(this.label);
    const on = (type: string, fn: () => void) => this.removers.push(this.node.on(type, event => { if (event.target === this.node) { fn(); this.sync(); } }));
    on('pointerover', () => { this.hovered = true; });
    on('pointerout', () => { this.hovered = false; });
    on('pointerdown', () => { if (!this.disabled) this.pressed = true; });
    for (const type of ['pointerup', 'pointerupoutside', 'pointercancel', 'blur']) on(type, () => { this.pressed = false; if (type === 'blur') this.focused = false; });
    on('focus', () => { this.focused = true; });
    this.sync();
  }
  get disabled(): boolean { return this.node.disabled; }
  set disabled(value: boolean) { this.node.disabled = value; this.pressed = false; this.sync(); }
  get state(): 'disabled' | 'pressed' | 'focused' | 'hovered' | 'idle' {
    return this.disabled ? 'disabled' : this.pressed ? 'pressed' : this.focused ? 'focused' : this.hovered ? 'hovered' : 'idle';
  }
  onPress(handler: (event: UIEvent) => void): () => void { return this.node.on('activate', event => { if (!this.disabled && event.target === this.node) handler(event); }); }
  sync(): void {
    this.node.style.fill = this.state === 'pressed' ? 0x88b864 : this.state === 'focused' ? 0xe4ffc4 : this.state === 'hovered' ? 0xd0f5aa : 0xc1e799;
    this.node.opacity = this.disabled ? 0.45 : 1;
    // Minimal single-line measurement; applications may supply measured text layout in later text package.
    this.label.transform.x = Math.max(12, (this.node.layout.width - this.label.text.length * 7.2) / 2);
    this.label.transform.y = Math.max(0, (this.node.layout.height - 17) / 2);
  }
  destroy(): void { for (const remove of this.removers) remove(); this.removers = []; this.node.destroy(); }
}
