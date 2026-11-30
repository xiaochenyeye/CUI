import { afterEach, describe, expect, it, vi } from 'vitest';
import { UINode } from '@gpu-ui/scene';
import { InputController } from './input';
class FakeCanvas extends EventTarget {
  tabIndex = -1; style = { cursor: '', touchAction: '' }; attributes = new Map<string, string>(); captured = new Set<number>();
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  setAttribute(key: string, value: string) { this.attributes.set(key, value); }
  removeAttribute(key: string) { this.attributes.delete(key); }
  getBoundingClientRect() { return { left: 50, top: 20, width: 200, height: 100 }; }
  focus() { this.dispatchEvent(new Event('focus')); }
  setPointerCapture(id: number) { this.captured.add(id); }
  hasPointerCapture(id: number) { return this.captured.has(id); }
  releasePointerCapture(id: number) { this.captured.delete(id); }
}
const send = (target: EventTarget, type: string, data: Record<string, unknown>) => { const event = new Event(type, { cancelable: true }); Object.assign(event, data); target.dispatchEvent(event); return event; };
afterEach(() => vi.unstubAllGlobals());
describe('InputController', () => {
  it('converts CSS coordinates, captures pointer, cancels outside and activates once on release', () => {
    vi.stubGlobal('window', new EventTarget());
    const canvas = new FakeCanvas(); const root = new UINode({ id: 'root', type: 'container' });
    const button = new UINode({ id: 'button', type: 'rect', width: 100, height: 50, interactive: true }); root.add(button);
    const input = new InputController(canvas as unknown as HTMLCanvasElement, root, () => ({ width: 400, height: 200 }));
    const activate = vi.fn(); input.register(button, 'Button', activate); const cancel = vi.fn(); button.on('pointerupoutside', cancel);
    send(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 60, clientY: 30 }); expect(canvas.captured.has(1)).toBe(true);
    send(canvas, 'pointerup', { button: 0, pointerId: 1, clientX: 240, clientY: 110 }); expect(cancel).toHaveBeenCalledOnce(); expect(activate).not.toHaveBeenCalled();
    send(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 60, clientY: 30 });
    send(canvas, 'pointerup', { button: 0, pointerId: 1, clientX: 60, clientY: 30 }); expect(activate).toHaveBeenCalledExactlyOnceWith('pointer');
    input.destroy(); expect(canvas.tabIndex).toBe(-1);
    send(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 60, clientY: 30 }); expect(canvas.captured.size).toBe(0);
  });
  it('tabs across available nodes, skips disabled, cancels repeated keys and exits without a focus trap', () => {
    vi.stubGlobal('window', new EventTarget()); const canvas = new FakeCanvas(); const root = new UINode({ id: 'root', type: 'container' });
    const a = new UINode({ id: 'a', type: 'rect', interactive: true }); const b = new UINode({ id: 'b', type: 'rect', interactive: true, disabled: true }); const c = new UINode({ id: 'c', type: 'rect', interactive: true }); root.add(a).add(b).add(c);
    const input = new InputController(canvas as unknown as HTMLCanvasElement, root, () => ({ width: 200, height: 100 })); const activate = vi.fn();
    input.register(a, 'First', activate); input.register(b, 'Disabled', activate); input.register(c, 'Last', activate);
    canvas.focus(); expect(canvas.getAttribute('aria-label')).toBe('First');
    send(canvas, 'keydown', { key: 'Enter', repeat: false }); send(canvas, 'keydown', { key: 'Enter', repeat: true }); send(canvas, 'keyup', { key: 'Enter' }); expect(activate).toHaveBeenCalledTimes(1);
    expect(send(canvas, 'keydown', { key: 'Tab', shiftKey: false }).defaultPrevented).toBe(true); expect(canvas.getAttribute('aria-label')).toBe('Last');
    expect(send(canvas, 'keydown', { key: 'Tab', shiftKey: false }).defaultPrevented).toBe(false);
    send(canvas, 'keydown', { key: ' ', repeat: false }); canvas.dispatchEvent(new Event('blur')); send(canvas, 'keyup', { key: ' ' }); expect(activate).toHaveBeenCalledTimes(1);
    input.destroy();
  });
});
