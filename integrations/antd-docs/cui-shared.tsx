import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Modal } from 'antd';
import { createModalSurface } from 'antd/es/_util/cui-runtime';

type Phase = 'closed' | 'opening' | 'open' | 'closing';

const App: React.FC = () => {
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const layer = useRef<Awaited<ReturnType<typeof createModalSurface>> | null>(null);
  const [phase, setPhase] = useState<Phase>('closed');
  React.useEffect(() => () => { layer.current?.destroy(); layer.current = null; }, []);
  useLayoutEffect(() => {
    if (phase !== 'opening' && phase !== 'closing') return;
    let stale = false;
    let frame = 0;
    const opening = phase === 'opening';
    const finish = () => { if (!stale) setPhase(opening ? 'open' : 'closed'); };
    const deadline = performance.now() + 600;
    async function start() {
      const panel = content.current?.closest('[role="dialog"]');
      const wrapper = panel?.parentElement;
      const box = panel?.getBoundingClientRect();
      if (!wrapper || !box?.width || !box.height || !trigger.current) {
        if (performance.now() < deadline) frame = requestAnimationFrame(start);
        else finish();
        return;
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
      try {
        if (!layer.current) {
          const next = await createModalSurface();
          if (stale) { next.destroy(); return; }
          layer.current = next;
        }
        const button = trigger.current.getBoundingClientRect();
        layer.current.attach(wrapper);
        layer.current.animate(opening ? button : box, opening ? box : button, opening, finish);
      } catch { finish(); }
    }
    frame = requestAnimationFrame(start);
    return () => { stale = true; cancelAnimationFrame(frame); };
  }, [phase]);
  const moving = phase === 'opening' || phase === 'closing';
  return <>
    <Button type="primary" ref={trigger} style={{ opacity: phase === 'closed' ? 1 : 0 }} onClick={() => setPhase('opening')}>打开 CUI 弹窗</Button>
    <Modal open={phase !== 'closed'} title="CUI 共享表面" centered transitionName="" maskTransitionName=""
      onOk={() => setPhase('closing')} onCancel={() => setPhase('closing')}
      afterClose={() => trigger.current?.focus({ preventScroll: true })}
      modalRender={node => <div style={{ opacity: moving ? 0 : 1 }}>{node}</div>}>
      <div ref={content}>按钮从触发位置展开为弹窗。按 Esc 或点击取消，弹窗会收回按钮。</div>
    </Modal>
  </>;
};
export default App;
