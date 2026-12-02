import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from 'antd';
import { GPURegion } from '@gpu-ui/react';
import '@gpu-ui/react/region.css';
import Modal from './vendor/antd-modal/Modal';
import OfficialBasic from './vendor/antd-modal/basic';
import type { ModalSurface } from './antd-surface';
import './antd-demo.css';

type Phase = 'closed' | 'opening' | 'open' | 'closing';

/** Adapted from Ant Design's modal/demo/basic.tsx. AntD keeps its Portal and controls. */
function SharedBasic() {
  const [phase, setPhase] = useState<Phase>('closed');
  const [result, setResult] = useState('');
  const [engine, setEngine] = useState('准备中');
  const trigger = useRef<HTMLButtonElement>(null);
  const surface = useRef<ModalSurface | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    let disposed = false;
    import('./antd-surface').then(module => module.createModalSurface()).then(layer => {
      if (disposed) { layer.destroy(); return; }
      surface.current = layer;
      setEngine(layer.available ? '就绪' : '使用原生弹窗');
    }).catch(() => { if (!disposed) setEngine('使用原生弹窗'); });
    return () => { disposed = true; latest.current++; surface.current?.destroy(); surface.current = null; };
  }, []);

  useLayoutEffect(() => {
    if (phase !== 'opening' && phase !== 'closing') return;
    const token = ++latest.current;
    const opening = phase === 'opening';
    const finish = () => {
      if (token !== latest.current) return;
      if (surface.current && !surface.current.available) setEngine('使用原生弹窗');
      setPhase(opening ? 'open' : 'closed');
    };
    // Measure after rc-dialog has mounted its Portal and positioned the centered panel.
    let frame = 0;
    const deadline = performance.now() + 600;
    function startWhenLaidOut() {
      if (token !== latest.current) return;
      const panel = document.querySelector<HTMLElement>('.cui-modal-wrap .ant-modal-content');
      const source = trigger.current;
      const b = panel?.getBoundingClientRect();
      if (!b?.width || !b.height) {
        if (performance.now() < deadline) frame = requestAnimationFrame(startWhenLaidOut);
        else finish();
        return;
      }
      if (!source || !surface.current) { finish(); return; }
      const a = source.getBoundingClientRect();
      surface.current.animate(opening ? a : b, opening ? b : a, opening, finish);
    }
    frame = requestAnimationFrame(startWhenLaidOut);
    return () => { latest.current++; cancelAnimationFrame(frame); };
  }, [phase]);

  function close(confirmed: boolean) {
    if (phase === 'closed' || phase === 'closing') return;
    setResult(confirmed ? '已确认' : '已取消');
    setPhase('closing');
  }
  return <section className="example" data-phase={phase}>
    <header><small>01 / CUI</small><h2>按钮展开为弹窗</h2></header>
    <p>打开时看蓝色按钮如何变成白色面板；关闭时面板会收回按钮。</p>
    <Button ref={trigger} className="shared-trigger" type="primary" onClick={() => { setResult(''); setPhase('opening'); }}>打开转场弹窗</Button>
    <span role="status">{result || `转场层：${engine}`}</span>
    <Modal centered title="Basic Modal" open={phase !== 'closed'} onOk={() => close(true)} onCancel={() => close(false)}
      okText="确认" cancelText="取消" closable={{ 'aria-label': '关闭弹窗' }} destroyOnHidden
      transitionName="" maskTransitionName="" wrapClassName={`cui-modal-wrap phase-${phase}`}
      afterClose={() => trigger.current?.focus({ preventScroll: true })}>
      <GPURegion id="antd-modal-body" className="compiled-modal-body" firstPaint="dom">
        <p data-motion-id="modal-description">这段正文从普通 React 组件编译为 GPU 场景。标题、关闭按钮与页脚仍由 Ant Design 提供。</p>
        <p data-motion-id="modal-help">按 Esc、点遮罩或点击取消均可返回。</p>
      </GPURegion>
    </Modal>
  </section>;
}
function App() {
  return <><a href="/react.html">← React 试用台</a><h1>Ant Design · Modal</h1><p>同一个基础示例，对比共享表面转场与 Ant Design 自带动效。</p>
    <SharedBasic /><section className="example"><header><small>02 / ANT DESIGN</small><h2>官方基础示例</h2></header><OfficialBasic /></section></>;
}
createRoot(document.getElementById('app')!).render(<App />);
