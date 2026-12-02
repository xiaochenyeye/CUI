import { Modal as NativeModal, type ModalProps as NativeProps } from 'antd';
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createParticleTransition, resolveRecipe, type ResolvedRecipe } from './particle-transition';
import type { ModalMotionPhase } from './Modal';

export type MotionRecipeInput = string | {
  readonly [K in keyof ResolvedRecipe]?: ResolvedRecipe[K] extends object ? Partial<ResolvedRecipe[K]> : ResolvedRecipe[K]
};
type Props = NativeProps & { open: boolean; trigger: RefObject<HTMLElement | null>; recipe: MotionRecipeInput;
  onMotionStateChange?: (phase: ModalMotionPhase, available: boolean) => void };
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function ParticleModal({ open, trigger, recipe, onMotionStateChange, ...props }: Props) {
  const token = `gpu-particle-${useId().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const [previous, setPrevious] = useState(open);
  const [phase, setPhase] = useState<ModalMotionPhase>(open ? 'open' : 'closed');
  const [available, setAvailable] = useState(false);
  const session = useRef<ReturnType<typeof createParticleTransition> | null>(null);
  const source = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const latest = useRef({ open, recipe, trigger, onMotionStateChange });
  if (previous !== open) {
    setPrevious(open);
    setPhase(open ? 'opening' : 'closing');
  }
  useBeforePaint(() => { latest.current = { open, recipe, trigger, onMotionStateChange }; });
  useBeforePaint(() => () => {
    source.current?.removeAttribute('data-gpu-particle-source');
    session.current?.destroy(); session.current = null;
  }, []);
  useEffect(() => { latest.current.onMotionStateChange?.(phase, available); }, [phase, available]);
  useBeforePaint(() => {
    if (phase === 'closed' || phase === 'open') {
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
            onProgress(p) {
              const reveal = p === 1 ? 1 : Math.max(0, (p - config.content.start) / Math.max(0.001, 1 - config.content.start));
              for (const [group, offset] of [['title', 0], ['body', 0.12], ['actions', 0.25]] as const) {
                target.style.setProperty(`--gpu-particle-${group}`, String(Math.max(0, Math.min(1, (reveal - offset) / 0.55))));
              }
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
  }, [phase, token]);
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
