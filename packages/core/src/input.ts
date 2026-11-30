import { hitTest, type UINode, type UIEvent } from '@gpu-ui/scene';

/** Scene-owned hit testing and DOM input. The renderer's native event projection is disabled by Engine. */
export class InputController {
  private disposers: (() => void)[] = [];
  private hovered: UINode | null = null;
  private pressed = new Map<number, UINode>();
  private focusNode: UINode | null = null;
  private keyboardPress: { node: UINode; key: string } | null = null;
  private focusables = new Map<UINode, { label: string; activate: (input: 'pointer' | 'keyboard') => void }>();
  private oldTabIndex: number;
  private oldRole: string | null;
  private oldLabel: string | null;
  private oldCursor: string;
  private oldTouchAction: string;
  private disposed = false;
  private pointerStarts = new Map<number, { x: number; y: number }>();
  private dragged = new Set<number>();
  constructor(private canvas: HTMLCanvasElement, private root: UINode, private viewport: () => { width: number; height: number }) {
    this.oldTabIndex = canvas.tabIndex; this.oldRole = canvas.getAttribute('role'); this.oldLabel = canvas.getAttribute('aria-label');
    this.oldCursor = canvas.style.cursor; this.oldTouchAction = canvas.style.touchAction;
    canvas.tabIndex = 0; canvas.style.touchAction = 'manipulation';
    const listen = (target: EventTarget, type: string, callback: EventListener) => {
      target.addEventListener(type, callback); this.disposers.push(() => target.removeEventListener(type, callback));
    };
    listen(canvas, 'pointermove', event => this.move(event as PointerEvent));
    listen(canvas, 'pointerleave', () => this.setHover(null));
    listen(canvas, 'pointerdown', event => this.down(event as PointerEvent));
    listen(canvas, 'pointerup', event => this.up(event as PointerEvent));
    listen(canvas, 'pointercancel', event => this.cancelPointer((event as PointerEvent).pointerId));
    listen(canvas, 'lostpointercapture', event => this.cancelPointer((event as PointerEvent).pointerId));
    listen(canvas, 'keydown', event => this.keyDown(event as KeyboardEvent));
    listen(canvas, 'keyup', event => this.keyUp(event as KeyboardEvent));
    listen(canvas, 'focus', () => { if (!this.focusNode) this.focus(this.available()[0] ?? null); });
    listen(canvas, 'blur', () => { this.cancelKeyboard(); this.focus(null); });
    listen(window, 'blur', () => { this.cancelKeyboard(); for (const id of this.pressed.keys()) this.cancelPointer(id); this.setHover(null); });
  }
  register(node: UINode, label: string, activate: (input: 'pointer' | 'keyboard') => void): () => void {
    this.focusables.set(node, { label, activate });
    return () => { this.focusables.delete(node); if (this.focusNode === node) this.focus(null); };
  }
  private valid(node: UINode): boolean {
    if (!node.interactive) return false;
    for (let current: UINode | null = node; current; current = current.parent) {
      if (current.destroyed || current.disabled || current.eventBlocked || current.renderSuppressed || !current.visible || current.opacity <= 0) return false;
      if (current === this.root) return true;
    }
    return false;
  }
  private available(): UINode[] {
    const nodes: UINode[] = []; this.root.traverse(node => { if (this.focusables.has(node) && this.valid(node)) nodes.push(node); }); return nodes;
  }
  private at(event: PointerEvent): UINode | null {
    const rect = this.canvas.getBoundingClientRect(); const size = this.viewport();
    if (!rect.width || !rect.height) return null;
    return hitTest(this.root, { x: (event.clientX - rect.left) * size.width / rect.width, y: (event.clientY - rect.top) * size.height / rect.height });
  }
  private data(event: PointerEvent): UIEvent { return { originalEvent: event, pointerId: event.pointerId, input: 'pointer' }; }
  private setHover(node: UINode | null): void {
    if (this.hovered === node) return;
    this.hovered?.emit('pointerout'); this.hovered = node; node?.emit('pointerover');
    this.canvas.style.cursor = node && !node.disabled ? 'pointer' : this.oldCursor;
  }
  private move(event: PointerEvent): void {
    const start = this.pointerStarts.get(event.pointerId);
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) this.dragged.add(event.pointerId);
    const node = this.at(event); this.setHover(node); node?.emit('pointermove', this.data(event));
  }
  private down(event: PointerEvent): void {
    if (event.button !== 0) return;
    const node = this.at(event); if (!node || !this.valid(node)) return;
    this.canvas.focus({ preventScroll: true }); this.focus(this.focusables.has(node) ? node : null);
    this.setHover(node); this.pressed.set(event.pointerId, node);
    this.pointerStarts.set(event.pointerId, { x: event.clientX, y: event.clientY }); this.dragged.delete(event.pointerId);
    try { this.canvas.setPointerCapture(event.pointerId); } catch { /* Synthetic test pointers may have no active capture. */ }
    node.emit('pointerdown', this.data(event));
  }
  private up(event: PointerEvent): void {
    const pressed = this.pressed.get(event.pointerId); const target = this.at(event);
    this.pressed.delete(event.pointerId);
    if (pressed) pressed.emit(target === pressed ? 'pointerup' : 'pointerupoutside', this.data(event));
    if (pressed && target === pressed && this.valid(pressed) && !this.dragged.has(event.pointerId)) {
      pressed.emit('click', this.data(event));
      this.focusables.get(pressed)?.activate('pointer');
    }
    this.pointerStarts.delete(event.pointerId); this.dragged.delete(event.pointerId);
    this.setHover(target);
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
  }
  private cancelPointer(id: number): void {
    this.pressed.get(id)?.emit('pointercancel', { pointerId: id }); this.pressed.delete(id);
    this.pointerStarts.delete(id); this.dragged.delete(id);
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
  }
  private focus(node: UINode | null): void {
    if (node === this.focusNode) return;
    this.cancelKeyboard(); this.focusNode?.emit('blur'); this.focusNode = node;
    if (node) { this.canvas.setAttribute('role', 'button'); this.canvas.setAttribute('aria-label', this.focusables.get(node)?.label ?? node.id); node.emit('focus'); }
    else { this.restoreAttribute('role', this.oldRole); this.restoreAttribute('aria-label', this.oldLabel); }
  }
  private restoreAttribute(key: string, value: string | null): void { if (value === null) this.canvas.removeAttribute(key); else this.canvas.setAttribute(key, value); }
  private keyDown(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      const available = this.available(); const index = this.focusNode ? available.indexOf(this.focusNode) : -1;
      const next = index + (event.shiftKey ? -1 : 1);
      if (next >= 0 && next < available.length) { event.preventDefault(); this.focus(available[next]); }
      return; // At either end, native Tab leaves the canvas; no focus trap.
    }
    if (event.key === 'Escape') { this.cancelKeyboard(); return; }
    if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat || !this.focusNode || !this.valid(this.focusNode)) return;
    event.preventDefault(); this.keyboardPress = { node: this.focusNode, key: event.key };
    this.focusNode.emit('pointerdown', { input: 'keyboard' });
  }
  private keyUp(event: KeyboardEvent): void {
    if (!this.keyboardPress || event.key !== this.keyboardPress.key) return;
    event.preventDefault(); const { node } = this.keyboardPress; this.keyboardPress = null;
    node.emit('pointerup', { input: 'keyboard' });
    if (this.focusNode === node && this.valid(node)) this.focusables.get(node)?.activate('keyboard');
  }
  private cancelKeyboard(): void { this.keyboardPress?.node.emit('pointercancel'); this.keyboardPress = null; }
  refresh(): void {
    if (this.focusNode && !this.valid(this.focusNode)) this.focus(null);
    for (const [id, node] of this.pressed) if (!this.valid(node)) this.cancelPointer(id);
    if (this.hovered && !this.valid(this.hovered)) this.setHover(null);
  }
  destroy(): void {
    if (this.disposed) return; this.disposed = true;
    this.focus(null); this.setHover(null); for (const id of this.pressed.keys()) this.cancelPointer(id);
    for (const dispose of this.disposers.reverse()) dispose(); this.disposers = []; this.focusables.clear();
    this.canvas.tabIndex = this.oldTabIndex; this.canvas.style.cursor = this.oldCursor; this.canvas.style.touchAction = this.oldTouchAction;
  }
}
