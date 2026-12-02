import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Drawer } from 'antd';
import { playDrawerReveal } from 'antd/es/_util/cui-runtime';

const App: React.FC = () => {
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
      .cui-edge-enter .cui-genie-mask { opacity: 0; animation: none !important; transition: none !important; }
      .cui-edge-enter .cui-edge-wrapper { transform: none !important; transition: none !important; overflow: visible; box-shadow: none !important; background: transparent; }
      .cui-edge-enter .cui-edge-wrapper:not([data-drawer-genie]) { opacity: 0; }
    `}</style>
    <Button ref={trigger} type="primary" onClick={() => { setEntering(true); setOpen(true); }}>打开 CUI 抽屉</Button>
    <Drawer open={open} placement="right" title="查看详情" rootClassName={entering ? 'cui-edge-enter' : undefined}
      classNames={{ mask: 'cui-genie-mask', wrapper: 'cui-edge-wrapper', header: 'cui-edge-header', body: 'cui-edge-body' }}
      onClose={() => { setEntering(false); setOpen(false); }}>
      <div ref={marker}>面板从按钮处拉出，在右侧舒展。</div>
    </Drawer>
  </>;
};
export default App;
