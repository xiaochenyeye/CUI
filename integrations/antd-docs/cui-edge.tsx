import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Drawer } from 'antd';
import { playDrawerReveal, isCuiEnabled, subscribeCui } from 'antd/es/_util/cui-runtime';

const App: React.FC = () => {
  const enabled = React.useSyncExternalStore(subscribeCui, isCuiEnabled, () => false);
  const [detailed, setDetailed] = useState(true);
  React.useEffect(() => {
    try { setDetailed(localStorage.getItem('cui.docs.motion') !== 'light'); } catch { /* Keep the full effect by default. */ }
  }, []);
  const modeControl = <label style={{ marginInlineStart: 12 }}>动效 <select aria-label="动效" value={detailed ? 'full' : 'light'} onChange={event => {
    const full = event.target.value === 'full';
    setDetailed(full);
    try { localStorage.setItem('cui.docs.motion', full ? 'full' : 'light'); } catch { /* Session-local selection remains usable. */ }
  }}><option value="light">优先流畅</option><option value="full">完整特效</option></select></label>;
  const [open, setOpen] = useState(false);
  const [entering, setEntering] = useState(false);
  const controller = useRef<ReturnType<typeof playDrawerReveal> | null>(null);
  const wanted = useRef(false);
  const [retracted, setRetracted] = useState(false);
  const marker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!enabled) {
      setOpen(wanted.current);
      setEntering(false);
      setRetracted(false);
      return;
    }
    if (!entering || !open) return;
    let frame = 0;

    const deadline = performance.now() + 600;
    function start() {
      const panel = marker.current?.closest<HTMLElement>('.cui-edge-wrapper');
      if (!panel || !trigger.current || !panel.getBoundingClientRect().width) {
        if (performance.now() < deadline) frame = requestAnimationFrame(start);
        else setEntering(false);
        return;
      }
      try { controller.current = playDrawerReveal(trigger.current, panel, atOpen => {
        setRetracted(!atOpen); setOpen(atOpen); setEntering(false);
      }, !detailed); }
      catch { setEntering(false); }
    }
    start();
    return () => { cancelAnimationFrame(frame); controller.current?.cancel(); controller.current = null; };
  }, [open, entering, detailed, enabled]);
  return <>
    {enabled && <style>{`
      .cui-light-drawer .cui-genie-mask, .cui-light-drawer .cui-edge-wrapper { animation-duration: 240ms !important; transition-duration: 240ms !important; }
      @media (prefers-reduced-motion: reduce) { .cui-light-drawer .cui-genie-mask, .cui-light-drawer .cui-edge-wrapper { animation-duration: 0s !important; transition-duration: 0s !important; } }
      .cui-edge-retracted .cui-edge-wrapper, .cui-edge-retracted .cui-genie-mask { opacity: 0 !important; }
      .cui-edge-enter .cui-genie-mask { opacity: 0; animation: none !important; transition: none !important; }
      .cui-edge-enter .cui-edge-wrapper { transform: none !important; transition: none !important; overflow: visible; box-shadow: none !important; background: transparent; }
      .cui-edge-enter .cui-edge-wrapper:not([data-drawer-genie]) { opacity: 0; }
    `}</style>}
    <Button ref={trigger} type="primary" onClick={() => { wanted.current = true; setRetracted(false); if (controller.current) controller.current.setOpen(true); else { setEntering(enabled); setOpen(true); } }}>打开 CUI 抽屉</Button>{enabled && modeControl}
    <Drawer open={enabled ? open : wanted.current} placement="right" title="查看详情" rootClassName={!enabled ? undefined : retracted ? 'cui-edge-retracted' : entering ? 'cui-edge-enter' : !detailed ? 'cui-light-drawer' : undefined}
      classNames={enabled ? { mask: 'cui-genie-mask', wrapper: 'cui-edge-wrapper', header: 'cui-edge-header', body: 'cui-edge-body' } : undefined}
      onClose={() => {
        if (!wanted.current) return;
        wanted.current = false;
        if (controller.current) controller.current.setOpen(false);
        else { setEntering(false); setOpen(false); }
      }}>
      <div ref={marker}>面板从按钮处拉出，在右侧舒展。</div>
    </Drawer>
  </>;
};
export default App;
