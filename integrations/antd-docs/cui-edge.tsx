import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Drawer } from 'antd';
import { playDrawerReveal } from 'antd/es/_util/cui-runtime';

const App: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [entering, setEntering] = useState(false);
  const marker = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!entering || !open) return;
    let frame = 0;
    let cancel: (() => void) | undefined;
    const deadline = performance.now() + 600;
    function start() {
      const panel = marker.current?.closest<HTMLElement>('.cui-edge-wrapper');
      if (!panel) {
        if (performance.now() < deadline) frame = requestAnimationFrame(start);
        else setEntering(false);
        return;
      }
      cancel = playDrawerReveal(progress => {
        panel.style.setProperty('--edge-cut', `${(1 - progress) * 100}%`);
        panel.style.setProperty('--edge-title', String(Math.min(1, Math.max(0, (progress - .22) / .45))));
        panel.style.setProperty('--edge-body', String(Math.min(1, Math.max(0, (progress - .45) / .48))));
      }, () => setEntering(false));
    }
    start();
    return () => { cancelAnimationFrame(frame); cancel?.(); };
  }, [open, entering]);
  return <>
    <style>{`
      .cui-edge-enter .cui-edge-wrapper { transform: none !important; transition: none !important; clip-path: inset(0 0 0 var(--edge-cut,100%)); }
      .cui-edge-enter .cui-edge-wrapper::after { content:''; position:absolute; z-index:2; inset-block:0; left:var(--edge-cut,100%); width:1px; background:#69b1ff; box-shadow:0 0 9px #1677ff; pointer-events:none; }
      .cui-edge-enter .cui-edge-header { opacity:var(--edge-title,0); }
      .cui-edge-enter .cui-edge-body { opacity:var(--edge-body,0); }
    `}</style>
    <Button type="primary" onClick={() => { setEntering(true); setOpen(true); }}>打开 CUI 抽屉</Button>
    <Drawer open={open} placement="right" title="查看详情" rootClassName={entering ? 'cui-edge-enter' : undefined}
      classNames={{ wrapper: 'cui-edge-wrapper', header: 'cui-edge-header', body: 'cui-edge-body' }}
      onClose={() => { setEntering(false); setOpen(false); }}>
      <div ref={marker}>从右侧边缘展开的内容面板。</div>
    </Drawer>
  </>;
};
export default App;
