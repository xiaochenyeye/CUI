import { describe, expect, it } from 'vitest';
import { Button } from './index';
describe('Button', () => {
  it('provides hover, press, cancel, focus and disabled states without activation on down', () => {
    const button = new Button({ id: 'save', text: 'Save' }); let presses = 0; button.onPress(() => presses++);
    button.node.emit('pointerover'); expect(button.state).toBe('hovered');
    button.node.emit('pointerdown'); expect(button.state).toBe('pressed'); expect(presses).toBe(0);
    button.node.emit('pointercancel'); expect(button.state).toBe('hovered');
    button.node.emit('focus'); expect(button.state).toBe('focused');
    button.node.emit('activate'); expect(presses).toBe(1);
    button.disabled = true; button.node.emit('activate'); button.node.emit('pointerdown');
    expect(presses).toBe(1); expect(button.state).toBe('disabled'); expect(button.node.opacity).toBe(.45);
    button.destroy(); expect(button.node.destroyed).toBe(true);
  });
});
