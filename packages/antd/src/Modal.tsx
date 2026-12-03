import { Modal as NativeModal, type ModalProps as NativeModalProps } from 'antd';
import React, { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ModalSurface } from './surface';
import { ParticleModal } from './ParticleModal';
import type { MotionRecipeInput } from './ParticleModal';
import { isCuiEnabled, subscribeCui } from './cui-switch';
import './motion.css';

export type ModalMotionPhase = 'closed' | 'opening' | 'open' | 'closing';
export interface ModalProps extends NativeModalProps {
  motionTriggerRef?: RefObject<HTMLElement | null>;
  /** Preset ID, recipe JSON, or recipe overrides for the button-to-dialog particle transition. */
  motionRecipe?: MotionRecipeInput;
  onMotionStateChange?: (phase: ModalMotionPhase, available: boolean) => void;
}
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function ControlledModal({ cuiEnabled, motionTriggerRef, onMotionStateChange, ...props }: ModalProps & { cuiEnabled: boolean }) {
  const { open } = props;
  const enabled = cuiEnabled && !!motionTriggerRef && typeof open === 'boolean' && props.getContainer === undefined;
  const token = `gpu-modal-${useId().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const [surface, setSurface] = useState<ModalSurface | null>(null);
  const [reduced, setReduced] = useState(false);
  const previous = useRef<boolean | undefined>(open);
  const [phase, setPhase] = useState<ModalMotionPhase>(open ? 'open' : 'closed');
  const callback = useRef(onMotionStateChange);
  useBeforePaint(() => { callback.current = onMotionStateChange; });

  useEffect(() => {
    if (!enabled) { setSurface(null); return; }
    let alive = true, owned: ModalSurface | undefined, generation = 0;
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const refresh = async () => {
      const mine = ++generation;
      owned?.destroy(); owned = undefined; setSurface(null);
      setReduced(media.matches);
      if (media.matches) return;
      try {
        const { createModalSurface } = await import('./surface');
        if (!alive || mine !== generation) return;
        const next = await createModalSurface(() => { if (alive && mine === generation) setSurface(null); });
        if (!alive || mine !== generation) { next.destroy(); return; }
        owned = next;
        if (next.available) setSurface(next);
      } catch { /* Native dialog remains fully interactive. */ }
    };
    void refresh();
    media.addEventListener('change', refresh);
    return () => { alive = false; media.removeEventListener('change', refresh); owned?.destroy(); };
  }, [enabled]);

  const active = enabled && !!surface?.available;
  const stable = open ?? props.visible ? 'open' : 'closed';
  useBeforePaint(() => {
    const changed = previous.current !== open;
    previous.current = open;
    if (!active || !changed || !motionTriggerRef.current) { surface?.cancel(); setPhase(stable); return; }
    const source = motionTriggerRef.current;
    let frame = 0, retries = 0, stale = false;
    const finish = () => { if (!stale) setPhase(stable); };
    const start = () => {
      // The portal can mount after the owning component's layout effect. Only match our own content.
      const content = source.ownerDocument.getElementsByClassName(token)[0];
      const wrapper = content?.closest('[role="dialog"]')?.parentElement;
      const rect = content?.getBoundingClientRect();
      if (!wrapper || !rect?.width || !rect.height) {
        if (++retries <= 3) frame = requestAnimationFrame(start);
        else { surface.cancel(); finish(); }
        return;
      }
      const button = source.getBoundingClientRect();
      surface.attach(wrapper);
      surface.animate(open ? button : rect, open ? rect : button, !!open, finish);
    };
    setPhase(open ? 'opening' : 'closing');
    start();
    return () => { stale = true; cancelAnimationFrame(frame); };
  }, [active, surface, open, stable, motionTriggerRef, token]);

  useEffect(() => { callback.current?.(phase, active); }, [phase, active]);
  const afterClose = () => {
    if (enabled && props.focusTriggerAfterClose !== false && motionTriggerRef.current?.isConnected) motionTriggerRef.current.focus({ preventScroll: true });
    props.afterClose?.();
  };
  if (!active) return enabled && reduced
    ? <NativeModal {...props} afterClose={afterClose} transitionName="" maskTransitionName="" />
    : <NativeModal {...props} afterClose={afterClose} />;
  const moving = phase === 'opening' || phase === 'closing';
  return <NativeModal {...props} open={!!open || phase !== 'closed'} transitionName="" afterClose={afterClose} classNames={{ ...props.classNames,
    content: [props.classNames?.content, token, moving && 'gpu-antd-moving-content'].filter(Boolean).join(' '),
  }} />;
}

// Copy statics, not wrappers: confirm, useModal, config, destroyAll and the other entry points stay native.
function MotionModal({ motionRecipe, ...props }: ModalProps) {
  const enabled = React.useSyncExternalStore(subscribeCui, isCuiEnabled, () => false);
  if (motionRecipe === undefined) return <ControlledModal {...props} cuiEnabled={enabled} />;
  const { motionTriggerRef, onMotionStateChange, ...native } = props;
  if (!motionTriggerRef || typeof native.open !== 'boolean' || native.getContainer !== undefined) return <NativeModal {...native} />;
  return <ParticleModal {...native} enabled={enabled} open={native.open} trigger={motionTriggerRef} recipe={motionRecipe} onMotionStateChange={onMotionStateChange} />;
}
export const Modal = Object.assign(MotionModal, NativeModal);
