import { describe, expect, it, vi } from 'vitest';
import { UINode, getWorldBounds } from '@gpu-ui/scene';
import { InteractionTracker } from './index';
import type { ActivationEvent, ActivationInput, ActivationRecord } from './index';

function node(id: string, interactive = false): UINode {
  return new UINode({ id, type: 'rect', width: 80, height: 30, interactive });
}
function fixture() {
  const root = node('root');
  const a = node('a', true), b = node('b', true), target = node('target');
  root.add(a).add(b).add(target);
  let time = 100;
  const tracker = new InteractionTracker(root, { scopeId: 'page:1', now: () => time });
  return { root, a, b, target, tracker, advance: (next: number) => { time = next; } };
}

describe('InteractionTracker activation capture', () => {
  it('captures only activate; hover, move, down, and invalid targets do not overwrite it', () => {
    const { root, a, b, tracker } = fixture();
    expect(tracker.lastActivation).toBeUndefined();
    a.emit('activate', { input: 'pointer', point: { x: 4, y: 9 }, pointerId: 7 });
    const activation = tracker.lastActivation!;
    expect(activation).toMatchObject({ node: a, source: a, target: a, input: 'pointer',
      scopeId: 'page:1', timestamp: 100, point: { x: 4, y: 9 }, pointerId: 7 });
    for (const event of ['pointerover', 'pointermove', 'pointerdown', 'keydown']) b.emit(event);
    root.emit('activate', { target: node('foreign', true), input: 'pointer' });
    expect(tracker.record(root, { input: 'programmatic' })).toBeUndefined();
    expect(tracker.lastActivation).toBe(activation);
    b.emit('activate', { input: 'keyboard', key: 'Enter' });
    expect(tracker.lastActivation?.node).toBe(b);
    expect(tracker.lastActivation?.input).toBe('keyboard');
    expect(tracker.lastActivation?.key).toBe('Enter');
  });

  it('uses programmatic for activate without input and preserves explicit activation metadata', () => {
    const { a, tracker } = fixture();
    const event: ActivationEvent = { timestamp: 45 };
    a.emit('activate', event);
    expect(tracker.lastActivation).toMatchObject({ timestamp: 45, input: 'programmatic' });
    expect(event.activationRecord).toBe(tracker.lastActivation);
  });

  it('pre-records same-event activation before local handlers and deduplicates at the root', () => {
    const { a, tracker } = fixture();
    const record = vi.spyOn(tracker, 'record');
    let sameEventSource: UINode | undefined;
    a.on('activate', event => {
      expect(tracker.lastActivation).toBe(event.activationRecord);
      sameEventSource = tracker.begin().source;
    });
    const activation = tracker.record(a, { input: 'pointer' })!;
    a.emit('activate', { input: 'pointer', activationRecord: activation });
    expect(sameEventSource).toBe(a);
    expect(tracker.lastActivation).toBe(activation);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('pre-recording works even when the local handler stops propagation', () => {
    const { a, tracker } = fixture();
    a.on('activate', event => {
      event.stopPropagation?.();
      expect(tracker.begin().source).toBe(a);
    });
    const activation = tracker.record(a, { input: 'keyboard', key: ' ' })!;
    a.emit('activate', { activationRecord: activation, input: 'keyboard' });
    expect(tracker.lastActivation).toBe(activation);
  });

  it('selects nearest declared host for decoration, but stops at an inner interactive owner', () => {
    const { root, tracker } = fixture();
    const card = node('card', true), decorationHost = node('decoration-host');
    const label = node('label'), button = node('nested-button', true), icon = node('icon');
    card.transitionHost = true;
    decorationHost.transitionHost = true;
    root.add(card); card.add(decorationHost).add(button); decorationHost.add(label); button.add(icon);
    expect(tracker.record(label, { input: 'pointer' })).toMatchObject({ node: card, source: decorationHost });
    decorationHost.transitionHost = false;
    expect(tracker.record(label, { input: 'pointer' })).toMatchObject({ node: card, source: card });
    expect(tracker.record(icon, { input: 'pointer' })).toMatchObject({ node: button, source: button });
    expect(tracker.record(button, { input: 'pointer' })).toMatchObject({ node: button, source: button });
    button.transitionHost = true;
    expect(tracker.record(icon, { input: 'pointer' })?.source).toBe(button);
  });

  it.each(['hidden', 'transparent', 'disabled', 'ancestor-hidden', 'ancestor-disabled', 'detached', 'destroyed'])(
    'ignores an ineligible %s activation without losing a valid previous activation', mode => {
      const { root, a, b, tracker } = fixture();
      const container = node('container'); root.add(container); container.add(b);
      const previous = tracker.record(a, { input: 'pointer' });
      switch (mode) {
        case 'hidden': b.visible = false; break;
        case 'transparent': b.opacity = 0; break;
        case 'disabled': b.disabled = true; break;
        case 'ancestor-hidden': container.visible = false; break;
        case 'ancestor-disabled': container.disabled = true; break;
        case 'detached': container.remove(b); break;
        case 'destroyed': b.destroy(); break;
      }
      expect(tracker.record(b, { input: 'pointer' })).toBeUndefined();
      expect(tracker.lastActivation).toBe(previous);
    });

  it.each(['unmounted', 'hidden', 'transparent', 'disabled', 'not-interactive', 'foreign-root', 'destroyed'])(
    'does not reuse a last activation whose owner is now %s', mode => {
      const { root, a, tracker } = fixture();
      tracker.record(a, { input: 'pointer' });
      switch (mode) {
        case 'unmounted': root.remove(a); break;
        case 'hidden': a.visible = false; break;
        case 'transparent': a.opacity = 0; break;
        case 'disabled': a.disabled = true; break;
        case 'not-interactive': a.interactive = false; break;
        case 'foreign-root': node('other-root').add(a); break;
        case 'destroyed': a.destroy(); break;
      }
      expect(tracker.lastActivation).toBeUndefined();
      expect(tracker.begin().source).toBeUndefined();
    });

  it.each(['unmounted', 'hidden', 'disabled', 'reparented'])(
    'invalidates an activation when its original decorative target is %s', mode => {
      const { a, b, tracker } = fixture();
      const decoration = node('decoration'); a.add(decoration);
      const activation = tracker.record(decoration, { input: 'pointer' })!;
      const transaction = tracker.begin({ activation });
      expect(activation.source).toBe(a);
      switch (mode) {
        case 'unmounted': a.remove(decoration); break;
        case 'hidden': decoration.visible = false; break;
        case 'disabled': decoration.disabled = true; break;
        case 'reparented': b.add(decoration); break;
      }
      expect(tracker.lastActivation).toBeUndefined();
      expect(tracker.begin().source).toBeUndefined();
      expect(() => tracker.begin({ activation })).toThrow(/no longer eligible/);
      expect(transaction.source).toBe(a);
      expect(transaction.bindTarget(b).consume()?.source).toBe(a);
    });

  it('does not fall back to older activations when the newest source becomes ineligible', () => {
    const { a, b, tracker } = fixture();
    tracker.record(a, { input: 'pointer' });
    tracker.record(b, { input: 'keyboard' });
    b.visible = false;
    expect(tracker.lastActivation).toBeUndefined();
    expect(tracker.begin().sourceSnapshot).toBeUndefined();
  });

  it('copies and freezes metadata but does not freeze the live scene nodes', () => {
    const { a, tracker } = fixture();
    const point = { x: 5, y: 6 };
    const record = tracker.record(a, { input: 'pointer', point })!;
    point.x = 900;
    expect(record.point).toEqual({ x: 5, y: 6 });
    expect(Object.isFrozen(record)).toBe(true);
    expect(Object.isFrozen(record.point)).toBe(true);
    expect(Object.isFrozen(a)).toBe(false);
    a.transform.x = 12;
    expect(a.transform.x).toBe(12);
  });

  it('rejects malformed public metadata and a destroyed tracker root', () => {
    const { a, root, tracker } = fixture();
    expect(() => tracker.record(a, { input: 'hover' as ActivationInput })).toThrow(/input/);
    expect(() => tracker.record(a, { input: 'pointer', timestamp: NaN })).toThrow(/timestamp/);
    expect(() => tracker.record(a, { input: 'pointer', point: { x: Infinity, y: 1 } })).toThrow(/point.x/);
    expect(() => tracker.record(a, { input: 'pointer', pointerId: NaN })).toThrow(/pointerId/);
    expect(() => new InteractionTracker(root, { scopeId: '' })).toThrow(/scopeId/);
    root.destroy();
    expect(() => tracker.begin()).toThrow(/root is destroyed/);
    expect(() => new InteractionTracker(root)).toThrow(/destroyed root/);
  });
});

describe('TransitionTransaction geometry bindings', () => {
  it('fixes source at begin, independently of later clicks and scene mutations', () => {
    const { root, a, b, target, tracker, advance } = fixture();
    root.transform.x = 5;
    root.transform.scaleX = 2;
    a.layout.x = 10;
    a.transform.x = 3;
    const activation = tracker.record(a, { input: 'pointer' })!;
    const expectedBounds = getWorldBounds(a);
    const transaction = tracker.begin();
    expect(transaction.state).toBe('pending');
    expect(transaction.source).toBe(a);
    expect(transaction.activation).toBe(activation);
    expect(transaction.sourceSnapshot).toEqual({ sourceId: 'a', scopeId: 'page:1', timestamp: 100,
      bounds: expectedBounds });
    expect(Object.isFrozen(transaction.sourceSnapshot)).toBe(true);
    expect(Object.isFrozen(transaction.sourceSnapshot?.bounds)).toBe(true);
    expect(() => Object.assign(transaction.sourceSnapshot!.bounds, { x: 900 })).toThrow();
    a.transform.x = 400;
    a.layout.width = 200;
    advance(200);
    tracker.record(b, { input: 'keyboard' });
    expect(transaction.source).toBe(a);
    expect(transaction.sourceSnapshot?.bounds).toEqual(expectedBounds);
    transaction.bindTarget(target);
    expect(transaction.state).toBe('bound');
    const binding = transaction.consume()!;
    expect(binding.source).toBe(a);
    expect(binding.sourceSnapshot).toBe(transaction.sourceSnapshot);
    expect(binding.targetSnapshot).toMatchObject({ targetId: 'target', scopeId: 'page:1', timestamp: 200 });
  });

  it('prioritizes explicit source, then supplied activation, then valid last activation', () => {
    const { a, b, target, tracker, advance } = fixture();
    const activationA = tracker.record(a, { input: 'pointer' })!;
    advance(150);
    tracker.record(b, { input: 'keyboard' });
    expect(tracker.begin().source).toBe(b);
    expect(tracker.begin({ activation: activationA }).source).toBe(a);
    expect(tracker.begin({ from: target, activation: activationA }).source).toBe(target);
    expect(tracker.begin({ from: target }).sourceSnapshot?.timestamp).toBe(150);
  });

  it('keeps snapshots and source references after source unmount/destruction, but will not start from stale records', () => {
    const { a, target, tracker } = fixture();
    const activation = tracker.record(a, { input: 'pointer' })!;
    const transaction = tracker.begin({ activation });
    const snapshot = transaction.sourceSnapshot;
    a.destroy();
    expect(tracker.lastActivation).toBeUndefined();
    expect(tracker.begin().source).toBeUndefined();
    expect(() => tracker.begin({ activation })).toThrow(/no longer eligible/);
    transaction.bindTarget(target);
    const binding = transaction.consume()!;
    expect(binding.source).toBe(a);
    expect(binding.sourceSnapshot).toBe(snapshot);
    expect(binding.source?.destroyed).toBe(true);
  });

  it('supports an ordinary target-only entry when no source exists', () => {
    const { target, tracker } = fixture();
    const transaction = tracker.begin();
    expect(transaction.sourceSnapshot).toBeUndefined();
    expect(transaction.source).toBeUndefined();
    expect(transaction.consume()).toBeUndefined();
    expect(transaction.state).toBe('pending');
    transaction.bindTarget(target);
    expect(transaction.consume()).toMatchObject({ source: undefined, sourceSnapshot: undefined, target });
  });

  it('rejects foreign sources, target roots and authentic records from another tracker', () => {
    const { a, tracker } = fixture();
    const foreignRoot = node('foreign-root'), foreignSource = node('foreign', true);
    foreignRoot.add(foreignSource);
    const other = new InteractionTracker(foreignRoot, { scopeId: tracker.scopeId });
    const foreignRecord = other.record(foreignSource, { input: 'pointer' })!;
    expect(() => tracker.begin({ from: foreignSource })).toThrow(/same root/);
    expect(() => tracker.begin({ activation: foreignRecord })).toThrow(/not issued/);
    expect(() => tracker.begin({ from: a, activation: foreignRecord })).toThrow(/not issued/);
    expect(() => tracker.begin({ from: a }).bindTarget(foreignSource)).toThrow(/same root/);
  });

  it('rejects structurally copied records and ignores forged/mismatched event tokens', () => {
    const { a, b, tracker } = fixture();
    const genuine = tracker.record(a, { input: 'pointer' })!;
    const forged: ActivationRecord = { ...genuine };
    expect(() => tracker.begin({ activation: forged })).toThrow(/not issued/);
    expect(() => tracker.begin({ activation: {} as ActivationRecord })).toThrow(/not issued/);
    b.emit('activate', { input: 'pointer', activationRecord: forged });
    b.emit('activate', { input: 'pointer', activationRecord: genuine });
    expect(tracker.lastActivation).toBe(genuine);
  });

  it('accepts a hidden measured noninteractive target and freezes copied target bounds at bind time', () => {
    const { a, target, tracker } = fixture();
    target.visible = false;
    target.opacity = 0;
    target.transform.x = 30;
    const expected = getWorldBounds(target);
    const transaction = tracker.begin({ from: a }).bindTarget(target);
    target.transform.x = 200;
    const binding = transaction.consume()!;
    expect(binding.targetSnapshot.bounds).toEqual(expected);
    expect(Object.isFrozen(binding)).toBe(true);
    expect(Object.isFrozen(binding.targetSnapshot)).toBe(true);
    expect(Object.isFrozen(binding.targetSnapshot.bounds)).toBe(true);
    expect(Object.isFrozen(target)).toBe(false);
  });

  it('consumes only once and has terminal, idempotent cancellation', () => {
    const { a, b, target, tracker } = fixture();
    const consumed = tracker.begin({ from: a }).bindTarget(target);
    expect(consumed.consume()).toBeDefined();
    expect(consumed.state).toBe('consumed');
    expect(consumed.consume()).toBeUndefined();
    expect(consumed.cancel()).toBe(false);
    expect(() => consumed.bindTarget(b)).toThrow(/consumed/);
    const cancelled = tracker.begin({ from: a }).bindTarget(target);
    expect(cancelled.cancel()).toBe(true);
    expect(cancelled.cancel()).toBe(false);
    expect(cancelled.state).toBe('cancelled');
    expect(cancelled.consume()).toBeUndefined();
    expect(() => cancelled.bindTarget(b)).toThrow(/cancelled/);
  });

  it('can replace a target before consumption and revalidates its mount at consume time', () => {
    const { root, a, b, target, tracker } = fixture();
    const transaction = tracker.begin({ from: a }).bindTarget(target).bindTarget(b);
    root.remove(b);
    expect(() => transaction.consume()).toThrow(/no longer live/);
    expect(transaction.state).toBe('bound');
    expect(transaction.bindTarget(target).consume()?.target).toBe(target);
    target.disabled = true;
    expect(() => tracker.begin().bindTarget(target)).toThrow(/enabled/);
  });

  it('rejects non-finite source geometry or clock values rather than issuing a corrupt snapshot', () => {
    const { a, tracker } = fixture();
    a.transform.x = NaN;
    expect(() => tracker.begin({ from: a })).toThrow(/bounds/);
    const root = node('clock-root'), child = node('child', true); root.add(child);
    const badClock = new InteractionTracker(root, { now: () => Infinity });
    expect(() => badClock.record(child, { input: 'pointer' })).toThrow(/timestamp/);
    expect(() => badClock.begin({ from: child })).toThrow(/timestamp/);
  });

  it('dispose detaches listeners, clears records, cancels open transactions, and is idempotent', () => {
    const { a, target, tracker } = fixture();
    tracker.record(a, { input: 'pointer' });
    const pending = tracker.begin(), bound = tracker.begin().bindTarget(target);
    tracker.dispose(); tracker.dispose();
    expect(pending.state).toBe('cancelled');
    expect(bound.state).toBe('cancelled');
    expect(tracker.lastActivation).toBeUndefined();
    const event: ActivationEvent = { input: 'pointer' }; a.emit('activate', event);
    expect(event.activationRecord).toBeUndefined();
    expect(() => tracker.record(a, { input: 'pointer' })).toThrow(/disposed/);
    expect(() => tracker.begin()).toThrow(/disposed/);
    expect(bound.consume()).toBeUndefined();
  });
});
