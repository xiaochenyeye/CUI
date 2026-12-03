import { playParticleOpacity } from './particle-opacity';
import { Modal as NativeModal, type ModalProps as NativeProps } from 'antd';
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createParticleTransition, resolveRecipe, type ResolvedRecipe } from './particle-transition';
import type { ModalMotionPhase } from './Modal';

export type MotionRecipeInput = string | {
  readonly [K in keyof ResolvedRecipe]?: ResolvedRecipe[K] extends object ? Partial<ResolvedRecipe[K]> : ResolvedRecipe[K]
};
type Props = NativeProps & { enabled: boolean; open: boolean; trigger: RefObject<HTMLElement | null>; recipe: MotionRecipeInput;
  onMotionStateChange?: (phase: ModalMotionPhase, available: boolean) => void };
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function ParticleModal({ enabled, open, trigger, recipe, onMotionStateChange, ...props }: Props) {
  const token = `gpu-particle-${useId().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const [previous, setPrevious] = useState(open);
  const [phase, setPhase] = useState<ModalMotionPhase>(open ? 'open' : 'closed');
  const [available, setAvailable] = useState(false);
  const opacity = useRef<(() => void) | undefined>(undefined);
  const session = useRef<ReturnType<typeof createParticleTransition> | null>(null);
  const source = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const latest = useRef({ open, recipe, trigger, onMotionStateChange });
  if (previous !== open) {
    setPrevious(open);
    setPhase(enabled ? (open ? 'opening' : 'closing') : (open ? 'open' : 'closed'));
  }
  useBeforePaint(() => { latest.current = { open, recipe, trigger, onMotionStateChange }; });
  useBeforePaint(() => () => {
    opacity.current?.();
    source.current?.removeAttribute('data-gpu-particle-source');
    session.current?.destroy(); session.current = null;
  }, []);
  useEffect(() => { latest.current.onMotionStateChange?.(phase, available); }, [phase, available]);
  useBeforePaint(() => {
    if (!enabled) {
      opacity.current?.(); opacity.current = undefined;
      panel.current?.removeAttribute('data-gpu-painted');
      source.current?.removeAttribute('data-gpu-particle-source');
      session.current?.destroy(); session.current = null;
      panel.current = source.current = null;
      setAvailable(false);
      setPhase(open ? 'open' : 'closed');
      return;
    }
    if (phase === 'closed' || phase === 'open') {
      opacity.current?.(); opacity.current = undefined;
      panel.current?.removeAttribute('data-gpu-painted');
      session.current?.release();
      if (phase === 'closed') {
        source.current?.removeAttribute('data-gpu-particle-source');
        session.current?.destroy(); session.current = null;
        panel.current = source.current = null;
      }
      return;
    }
    const opening = phase === 'opening';
    const finish = () => setPhase(opening ? 'open' : 'closed');
    let frame = 0;
    let timer = 0;
    const media = window.matchMedia('(forced-colors: active), (prefers-reduced-motion: reduce)');
    function nativeEndpoint() {
      cancelAnimationFrame(frame);
      session.current?.destroy(); session.current = null;
      source.current?.removeAttribute('data-gpu-particle-source');
      setAvailable(false); finish();
    }
    function environmentChanged() { if (media.matches || document.hidden) nativeEndpoint(); }
    function start() {
      if (media.matches || document.hidden) { nativeEndpoint(); return; }
      if (!session.current) {
        if (!opening) { finish(); return; }
        const button = latest.current.trigger.current;
        const target = button?.ownerDocument.getElementsByClassName(token)[0];
        const wrapper = target?.closest('[role="dialog"]')?.parentElement;
        if (!button || !(target instanceof HTMLElement) || !wrapper || !target.getBoundingClientRect().width) {
          frame = requestAnimationFrame(start); return;
        }
        source.current = button; panel.current = target;
        try {
          const config = resolveRecipe(latest.current.recipe);
          session.current = createParticleTransition({ source: button, target, wrapper, recipe: config,
            onPlayback(from,to,duration,startTime) {
              opacity.current?.();
              const start = config.content.start;
              const selectors = [['.gpu-particle-title',0],['.gpu-particle-body',.12],['.gpu-particle-actions',.25],['.ant-modal-close',.25]] as const;
              opacity.current = playParticleOpacity(selectors.map(([selector,offset]) => ({ element:target.querySelector(selector),
                start:start+offset*(1-start), end:start+(offset+.55)*(1-start) })),from,to,duration,startTime);
            },
            onEndpoint(atOpen) { if (atOpen === latest.current.open) setPhase(atOpen ? 'open' : 'closed'); },
            onFallback() { setAvailable(false); },
          });
          setAvailable(true);
        } catch { nativeEndpoint(); return; }
      }
      session.current.play(opening);
      source.current?.setAttribute('data-gpu-particle-source', '');
      panel.current?.setAttribute('data-gpu-painted', '');
      clearTimeout(timer);
    }
    timer = window.setTimeout(nativeEndpoint, 500);
    media.addEventListener('change', environmentChanged);
    document.addEventListener('visibilitychange', environmentChanged);
    start();
    return () => {
      clearTimeout(timer); cancelAnimationFrame(frame);
      media.removeEventListener('change', environmentChanged);
      document.removeEventListener('visibilitychange', environmentChanged);
    };
  }, [phase, token, enabled, open]);
  if (!enabled) return <NativeModal {...props} open={open} />;
  const moving = phase === 'opening' || phase === 'closing';
  const classes = props.classNames;
  return <NativeModal {...props} open={phase !== 'closed'} transitionName="" maskTransitionName="" afterClose={() => {
    if (props.focusTriggerAfterClose !== false && trigger.current?.isConnected) trigger.current.focus({ preventScroll: true });
    props.afterClose?.();
  }} classNames={{ ...classes,
    content: [classes?.content, token, moving && 'gpu-particle-moving'].filter(Boolean).join(' '),
    header: [classes?.header, 'gpu-particle-title'].filter(Boolean).join(' '),
    body: [classes?.body, 'gpu-particle-body'].filter(Boolean).join(' '),
    footer: [classes?.footer, 'gpu-particle-actions'].filter(Boolean).join(' '),
  }} />;
}
