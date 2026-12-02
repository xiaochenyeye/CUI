import { useCallback, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as Original from 'antd';
import * as Enhanced from '@gpu-ui/antd';
import { GPURegion } from '@gpu-ui/react';
import '@gpu-ui/react/region.css';
import './antd-demo.css';

type Edition = 'original' | 'cui';
const components = { modal: 'Modal 弹窗', button: 'Button 按钮', input: 'Input 输入框' } as const;
type ComponentId = keyof typeof components;
const query = new URLSearchParams(location.search);
const edition: Edition = query.get('edition') === 'original' ? 'original' : 'cui';
const requested = query.get('component');
const component: ComponentId = requested && Object.hasOwn(components, requested) ? requested as ComponentId : 'modal';
const library = edition === 'original' ? Original : Enhanced;
const href = (version: Edition, id: ComponentId) => `?edition=${version}&component=${id}`;

function ModalExample() {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState('');
  const [phase, setPhase] = useState('closed');
  const [available, setAvailable] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const enhanced = edition === 'cui';
  const motionState = useCallback((state: Enhanced.ModalMotionPhase, gpu: boolean) => {
    setPhase(state);
    setAvailable(gpu);
  }, []);
  const props = {
    title: 'Basic Modal', open, centered: true, destroyOnHidden: true,
    okText: '确认', cancelText: '取消', closable: { 'aria-label': '关闭弹窗' },
    onOk: () => { setResult('已确认'); setOpen(false); },
    onCancel: () => { setResult('已取消'); setOpen(false); },
  };
  const body = <><p data-motion-id="description">这是一个基础弹窗。点击确认提交，点击取消或按 Esc 返回。</p>
    <p data-motion-id="help">切换组件库版本，可以对比相同内容的打开与关闭效果。</p></>;
  return <section className="example" data-phase={enhanced ? phase : open ? 'open' : 'closed'}>
    <h2>基础用法</h2><p>{enhanced ? '按钮连续展开成面板，关闭时回到触发位置。' : '使用 Ant Design 自带的缩放与淡入动效。'}</p>
    <library.Button ref={trigger} type="primary" onClick={() => { setResult(''); setOpen(true); }}>打开弹窗</library.Button>
    <span role="status">{result || (enhanced ? (available ? '转场层：就绪' : '原生弹窗可用') : '原版动效')}</span>
    {enhanced ? <Enhanced.Modal {...props} motionTriggerRef={trigger} onMotionStateChange={motionState}>
      <GPURegion id="modal-body" firstPaint="dom" className="compiled-modal-body">{body}</GPURegion>
    </Enhanced.Modal> : <Original.Modal {...props}>{body}</Original.Modal>}
  </section>;
}
function PlainExample() {
  const [text, setText] = useState('');
  const [count, setCount] = useState(0);
  return <section className="example"><h2>基础用法</h2>
    {component === 'button' ? <><library.Button type="primary" onClick={() => setCount(n => n + 1)}>主要按钮</library.Button><span role="status">已点击 {count} 次</span></>
      : <><label htmlFor="sample-input">名称</label><library.Input id="sample-input" value={text} allowClear placeholder="输入内容" onChange={e => setText(e.target.value)} /><p role="status">已输入 {text.length} 个字符</p></>}
  </section>;
}
function App() {
  return <><header className="library-head"><strong>组件库</strong><nav aria-label="组件库版本">
    {(['original', 'cui'] as const).map(v => <a href={href(v, component)} key={v} aria-current={v === edition ? 'page' : undefined}>{v === 'original' ? '原版 Ant Design' : 'CUI 改造版'}</a>)}
  </nav></header><div className="catalog-layout"><aside><p>组件目录</p><nav aria-label="组件目录">{(Object.keys(components) as ComponentId[]).map(id =>
    <a href={href(edition, id)} key={id} aria-current={component === id ? 'page' : undefined}>{components[id]}</a>)}</nav></aside>
    <article><small>{edition === 'original' ? 'ANT DESIGN 5.29.3' : 'CUI · 基于 ANT DESIGN 5.29.3'}</small><h1>{components[component]}</h1>
    <p>{edition === 'original' ? '来自原版 antd 包。' : component === 'modal' ? '已改造 · 受控弹窗支持从按钮展开和反向收回。' : '沿用原版 · 两个版本导出同一个 Ant Design 组件。'}</p>
    {component === 'modal' ? <ModalExample /> : <PlainExample />}
    <h2>组件导入</h2><pre>{`import { ${components[component].split(' ')[0]} } from '${edition === 'original' ? 'antd' : '@gpu-ui/antd'}';`}</pre></article></div></>;
}
createRoot(document.getElementById('app')!).render(<App />);
