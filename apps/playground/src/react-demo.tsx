import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { GPURegion } from '@gpu-ui/react';
import '@gpu-ui/react/region.css';
import { transitionEntity, type RegionHandle } from '@gpu-ui/ui-compiler';
import './react-demo.css';

function Camera({ detail, days }: { detail: boolean; days: number }) {
  const prefix = detail ? 'detail' : 'card';
  return <article className={prefix} data-motion-id={prefix} data-motion-entity="f3" data-motion-shared="surface">
    <img data-motion-id={`${prefix}/image`} data-motion-shared="photo" src="/catalog/nikon-f3.webp" alt="Nikon F3 HP 胶片相机" />
    <div className="copy" data-motion-id={`${prefix}/copy`}>
      <p className="label" data-motion-id={`${prefix}/label`}>35 MM / 试用计划</p>
      <h2 data-motion-id={`${prefix}/name`} data-motion-shared="name">Nikon F3 HP</h2>
      <p data-motion-id={`${prefix}/price`} data-motion-shared="price">{`¥${days * 80} · ${days} 天`}</p>
      {detail && <p className="note" data-motion-id="rental-note" data-motion-enter="">套装含机身与背带。按天计费，可自由调整试用时长。</p>}
    </div>
  </article>;
}
function App() {
  const [mounted, setMounted] = useState(true);
  const [detail, setDetail] = useState(false);
  const [days, setDays] = useState(1);
  const region = useRef<RegionHandle | null>(null);
  const section = useRef<HTMLElement>(null);
  function toggle() {
    const source = section.current?.querySelector<HTMLElement>('[data-gpu-root]');
    const commit = () => flushSync(() => setDetail(!detail));
    if (source?.parentElement?.dataset.gpuState === 'ready' && region.current) {
      transitionEntity(region.current, source, 'f3', commit, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360);
    } else commit();
  }
  return <section ref={section}>
    <a href="/catalog.html">← 摄影器材目录</a> · <a href="/antd-modal.html">体验 Ant Design 弹窗 →</a><h1>器材试用台</h1>
    <p>选择试用时长查看报价，展开详情了解套装内容。</p>
    {mounted && <GPURegion id="rental" regionRef={region}><Camera detail={detail} days={days} /></GPURegion>}
    <nav aria-label="试用方案">
      <button onClick={() => setDays(days === 1 ? 3 : 1)} disabled={!mounted}>切换试用时长</button>
      <button onClick={toggle} disabled={!mounted}>{detail ? '收回详情' : '展开详情'}</button>
      <button onClick={() => setMounted(!mounted)}>{mounted ? '卸载预览' : '重新挂载'}</button>
    </nav>
  </section>;
}
createRoot(document.querySelector('#app')!).render(<StrictMode><App /></StrictMode>);
