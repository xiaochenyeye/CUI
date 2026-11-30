import { describe, expect, it } from 'vitest';
import { UINode } from '@gpu-ui/scene';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { MorphController } from './index';
const setup = () => {
  const root = new UINode({ id: 'root', type: 'container', width: 800, height: 600 });
  const source = new UINode({ id: 'button', type: 'rect', x: 20, y: 30, width: 120, height: 48, radius: 12, fill: 0xc1e799, interactive: true });
  const target = new UINode({ id: 'dialog', type: 'rect', x: 100, y: 80, width: 500, height: 400, radius: 24, fill: 0x273d34 }); target.visible = false;
  target.add(new UINode({ id: 'title', type: 'text', text: 'Dialog', x: 24, y: 24 }));
  root.add(source).add(target); const runtime = new MotionRuntime(root); const controller = new MorphController(root, runtime);
  const frame = (delta: number) => { runtime.update(delta); runtime.apply(); controller.sync(); };
  return { root, source, target, runtime, controller, frame };
};
describe('MorphController', () => {
  it('compiles a shared surface, reveals contents and hands off without exposing duplicate visuals', () => {
    const { source, target, controller, frame, runtime } = setup(); const session = controller.open({ from: source, to: target, duration: 1000 });
    expect(source.renderSuppressed).toBe(true); expect(target.eventBlocked).toBe(true); expect(session.surface.clip).toBe(true);
    expect(session.document?.schemaVersion).toBe('1.1'); expect(session.surface.layout.width).toBe(120);
    frame(500); expect(session.surface.layout.width).toBeCloseTo(310); expect(session.state).toBe('opening');
    expect(session.sourceContent.opacity).toBe(0); expect(session.targetContent.opacity).toBeGreaterThan(0);
    frame(500); expect(session.state).toBe('open'); expect(target.visible).toBe(true); expect(target.renderSuppressed).toBe(false); expect(source.renderSuppressed).toBe(true);
    expect(runtime.activeCount).toBe(0); session.close(); frame(1000);
    expect(session.state).toBe('closed'); expect(source.renderSuppressed).toBe(false); expect(target.visible).toBe(false); expect(target.eventBlocked).toBe(false);
    expect(session.layer.destroyed).toBe(true); expect(runtime.activeCount).toBe(0);
  });
  it('reverses in flight continuously and cancels back to original logical flags', () => {
    const { source, target, controller, frame } = setup(); const session = controller.open({ from: source, to: target, duration: 1000 });
    frame(400); const width = session.surface.layout.width; session.close(); expect(session.surface.layout.width).toBe(width);
    frame(200); expect(session.surface.layout.width).toBeLessThan(width); session.reverse(); frame(800); expect(session.state).toBe('open');
    session.cancel(); expect(source.renderSuppressed).toBe(false); expect(source.eventBlocked).toBe(false); expect(target.visible).toBe(false);
  });
  it('retargets resize from displayed geometry and completes at new bounds', () => {
    const { source, target, controller, frame } = setup(); const session = controller.open({ from: source, to: target, duration: 1000 });
    frame(400); const before = session.surface.layout.width; target.layout.width = 600; target.transform.x = 80;
    controller.sync(); expect(session.surface.layout.width).toBeCloseTo(before);
    frame(1000); expect(session.surface.layout.width).toBe(600); expect(session.state).toBe('open');
  });
  it('cleans up safely on target removal, dispose and repeated operations', () => {
    const { root, source, target, controller, frame } = setup(); const session = controller.open({ from: source, to: target });
    root.remove(target); frame(50); expect(session.state).toBe('cancelled'); expect(source.renderSuppressed).toBe(false);
    session.cancel(); controller.dispose(); controller.dispose(); expect(() => controller.open({ to: target })).toThrow('disposed');
  });
  it('falls back when source is missing or incompatible and honors reduced motion', () => {
    const { target, controller } = setup(); const session = controller.open({ to: target, reducedMotion: true });
    expect(session.fallbackReason).toMatch(/Source unavailable/); expect(session.state).toBe('open'); expect(target.visible).toBe(true);
    session.close(); expect(session.state).toBe('closed');
  });
  it('replaces repeated sessions without duplicate layers and keeps invalid requests atomic', () => {
    const { root, source, target, controller, frame } = setup(); const first = controller.open({ from: source, to: target }); frame(100);
    expect(() => controller.open({ from: source, to: target, easing: { type: 'spring', stiffness: -1, damping: 10, mass: 1 } })).toThrow();
    expect(first.state).toBe('opening'); expect(source.renderSuppressed).toBe(true);
    const second = controller.open({ from: source, to: target }); expect(first.state).toBe('cancelled');
    expect(root.children.filter(n => n.id.endsWith('-layer'))).toHaveLength(1); second.finish(); second.close().finish();
    expect(target.eventBlocked).toBe(false); expect(root.children.filter(n => n.id.endsWith('-layer'))).toHaveLength(0);
  });
  it('rejects foreign targets and invalid durations before hiding endpoints', () => {
    const { source, controller } = setup(); const other = new UINode({ id: 'foreign', type: 'rect' });
    expect(() => controller.open({ from: source, to: other })).toThrow('mounted'); expect(source.renderSuppressed).toBe(false);
    expect(() => controller.open({ from: source, to: other, duration: Infinity })).toThrow('duration');
  });
});
