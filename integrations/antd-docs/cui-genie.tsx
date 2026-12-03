import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Popover } from 'antd';
import { popoverGenie, isCuiEnabled, subscribeCui } from 'antd/es/_util/cui-runtime';

const App: React.FC = () => {
  const enabled = React.useSyncExternalStore(subscribeCui, isCuiEnabled, () => false);
  const [open,setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const active = useRef<ReturnType<typeof popoverGenie> | null>(null);
  const desired = useRef(false);
  const leaveTimer = useRef(0);
  function enter() { clearTimeout(leaveTimer.current); change(true); }
  function leave() {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => change(false), 100);
  }
  React.useEffect(() => () => clearTimeout(leaveTimer.current), []);
  function change(next: boolean) {
    desired.current = next;
    if (active.current) active.current.setOpen(next);
    else setOpen(next);
  }
  useLayoutEffect(() => {
    if (!enabled) {
      clearTimeout(leaveTimer.current);
      setOpen(desired.current);
      return;
    }
    if (!open) return;
    const listeners = new AbortController();
    let frame = 0;
    let panel: HTMLElement | null = null;
    const deadline = performance.now() + 400;
    function start() {
      panel = marker.current?.closest<HTMLElement>('.cui-genie-surface') ?? null;
      const rect = panel?.getBoundingClientRect();
      if (!panel || !rect?.width || rect.right <= 0 || rect.left >= innerWidth || !trigger.current) {
        if (performance.now() < deadline) frame = requestAnimationFrame(start);
        return;
      }
      const root = panel.closest<HTMLElement>('.cui-genie-pop');
      root?.addEventListener('mouseenter', enter, { signal: listeners.signal });
      root?.addEventListener('mouseleave', leave, { signal: listeners.signal });
      if (!matchMedia('(prefers-reduced-motion:no-preference) and (forced-colors:none)').matches) return;
      try {
        active.current = popoverGenie(panel, trigger.current, atOpen => {
          if (atOpen) panel?.removeAttribute('data-warp');
          else if (!desired.current) setOpen(false);
        });
        panel.setAttribute('data-warp','');
      } catch { panel.removeAttribute('data-warp'); }
    }
    start();
    return () => { listeners.abort(); cancelAnimationFrame(frame); active.current?.destroy(); active.current=null; panel?.removeAttribute('data-warp'); };
  }, [open, enabled]);
  return <>{enabled && <style>{`
    .cui-genie-retracted { opacity: 0 !important; pointer-events:none !important; }
    .cui-genie-surface[data-warp] { will-change: transform; }
  `}</style>}<Popover {...(enabled ? { motion: { motionName:'cui-pop-position' } } : {})} trigger={enabled ? [] : ['hover', 'focus']} placement="top" open={open} onOpenChange={change} destroyOnHidden
    arrow={{pointAtCenter:true}} classNames={enabled ? {root:open ? 'cui-genie-pop' : 'cui-genie-pop cui-genie-retracted',container:'cui-genie-surface'} : undefined} title="拍摄提示"
    content={<div ref={marker}><p>在蓝调时刻拍摄，街灯和天空会同时保留细节。</p><Button size="small" onClick={() => change(false)}>知道了</Button></div>}>
    <Button ref={trigger} onMouseEnter={enabled ? enter : undefined} onMouseLeave={enabled ? leave : undefined} onFocus={enabled ? enter : undefined} onBlur={enabled ? event => {
      if (!marker.current?.contains(event.relatedTarget as Node | null)) leave();
    } : undefined} type="primary" aria-expanded={open}>悬停查看 CUI 气泡</Button>
  </Popover></>;
};
export default App;
