import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Drawer } from 'antd';
import { playDrawerReveal } from 'antd/es/_util/cui-runtime';

const App: React.FC = () => {
  const [detailed, setDetailed] = useState(false);
  React.useEffect(() => {
    try { setDetailed(localStorage.getItem('cui.docs.motion') === 'full'); } catch { /* Use the lightweight default. */ }
  }, []);
  const modeControl = <label style={{ marginInlineStart: 12 }}>动效 <select aria-label="动效" value={detailed ? 'full' : 'light'} onChange={event => {
    const full = event.target.value === 'full';
    setDetailed(full);
    try { localStorage.setItem('cui.docs.motion', full ? 'full' : 'light'); } catch { /* Session-local selection remains usable. */ }
  }}><option value="light">优先流畅</option><option value="full">完整特效</option></select></label>;
  const [open, setOpen] = useState(false);
  const [entering, setEntering] = useState(false);
  const marker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!entering || !open) return;
    let frame = 0;
    let cancel: (() => void) | undefined;
    const deadline = performance.now() + 600;
    function start() {
      const panel = marker.current?.closest<HTMLElement>('.cui-edge-wrapper');
      if (!panel || !trigger.current || !panel.getBoundingClientRect().width) {
        if (performance.now() < deadline) frame = requestAnimationFrame(start);
        else setEntering(false);
        return;
      }
      try { cancel = playDrawerReveal(trigger.current, panel, () => setEntering(false)); }
      catch { setEntering(false); }
    }
    start();
    return () => { cancelAnimationFrame(frame); cancel?.(); };
  }, [open, entering]);
  return <>
    <style>{`
      .cui-light-drawer .cui-genie-mask, .cui-light-drawer .cui-edge-wrapper { animation-duration: 240ms !important; transition-duration: 240ms !important; }
      @media (prefers-reduced-motion: reduce) { .cui-light-drawer .cui-genie-mask, .cui-light-drawer .cui-edge-wrapper { animation-duration: 0s !important; transition-duration: 0s !important; } }
      .cui-edge-enter .cui-genie-mask { opacity: 0; animation: none !important; transition: none !important; }
      .cui-edge-enter .cui-edge-wrapper { transform: none !important; transition: none !important; overflow: visible; box-shadow: none !important; background: transparent; }
      .cui-edge-enter .cui-edge-wrapper:not([data-drawer-genie]) { opacity: 0; }
    `}</style>
    <Button ref={trigger} type="primary" onClick={() => { setEntering(detailed); setOpen(true); }}>打开 CUI 抽屉</Button>{modeControl}
    <Drawer open={open} placement="right" title="查看详情" rootClassName={!detailed ? 'cui-light-drawer' : entering ? 'cui-edge-enter' : undefined}
      classNames={{ mask: 'cui-genie-mask', wrapper: 'cui-edge-wrapper', header: 'cui-edge-header', body: 'cui-edge-body' }}
      onClose={() => { setEntering(false); setOpen(false); }}>
      <div ref={marker}>面板从按钮处拉出，在右侧舒展。</div>
    </Drawer>
  </>;
};
export default App;
