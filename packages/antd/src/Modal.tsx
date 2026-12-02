import { Modal as NativeModal, type ModalProps as NativeModalProps } from 'antd';
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ModalSurface } from './surface';
import './motion.css';

export type ModalMotionPhase = 'closed' | 'opening' | 'open' | 'closing';
export interface ModalProps extends NativeModalProps {
  motionTriggerRef?: RefObject<HTMLElement | null>;
  onMotionStateChange?: (phase: ModalMotionPhase, available: boolean) => void;
}
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function ControlledModal({ motionTriggerRef, onMotionStateChange, ...props }: ModalProps) {
  const { open } = props;
  const enabled = !!motionTriggerRef && typeof open === 'boolean' && props.getContainer === undefined;
  const token = `gpu-modal-${useId().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const [surface, setSurface] = useState<ModalSurface | null>(null);
  const [reduced, setReduced] = useState(false);
  const previous = useRef<boolean | undefined>(open);
  const [phase, setPhase] = useState<ModalMotionPhase>(open ? 'open' : 'closed');
  const callback = useRef(onMotionStateChange);
  useBeforePaint(() => { callback.current = onMotionStateChange; });

  useEffect(() => {
    if (!enabled) return;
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
  if (!active) return enabled && reduced
    ? <NativeModal {...props} transitionName="" maskTransitionName="" />
    : <NativeModal {...props} />;
  const moving = phase === 'opening' || phase === 'closing';
  return <NativeModal {...props} open={!!open || phase !== 'closed'} transitionName="" classNames={{ ...props.classNames,
    content: [props.classNames?.content, token, moving && 'gpu-antd-moving-content'].filter(Boolean).join(' '),
  }} />;
}

// Copy statics, not wrappers: confirm, useModal, config, destroyAll and the other entry points stay native.
export const Modal = Object.assign(ControlledModal, NativeModal);
