import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button, Modal } from 'antd';
import { createParticleTransition, playParticleOpacity, defaultRecipe, resolveRecipe, serializeRecipe, isCuiEnabled, subscribeCui } from 'antd/es/_util/cui-runtime';

type Phase = 'closed' | 'opening' | 'open' | 'closing';
const storageKey = 'cui.modal.pixel-assemble.v1';
const example = { extends: 'cui/pixel-assemble@1', particles: { scatter: 0.18 }, color: { blendStart: 0.75 } };
const motionStyles = `
  @keyframes cui-light-rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes cui-light-dim { from { opacity: 0; } to { opacity: 1; } }
  @media (prefers-reduced-motion: no-preference) {
    .cui-light-modal .cui-demo-panel { animation: cui-light-rise 240ms cubic-bezier(.22,.7,.3,1) both; }
    .cui-light-modal .ant-modal-mask { animation: cui-light-dim 240ms cubic-bezier(.22,.7,.3,1) both; }
  }
  .cui-particle-moving .ant-modal-mask { opacity: 0; transition: none !important; animation: none !important; }
  .cui-demo-source { transition-property: color, background-color, border-color !important; }
  .cui-demo-source[data-proxy] { opacity: 0; }
  .cui-demo-panel[data-moving]:not([data-painted]) { opacity: 0; }
  .cui-demo-panel[data-moving][data-painted] .ant-modal-container { background: transparent; box-shadow: none; border-color: transparent; }
  .cui-demo-panel[data-moving] .ant-modal-header { background: transparent; opacity: 0; }
  .cui-demo-panel[data-moving] .ant-modal-body { opacity: 0; }
  .cui-demo-panel[data-moving] :is(.ant-modal-footer, .ant-modal-close) { opacity: 0; }
`;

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
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const session = useRef<ReturnType<typeof createParticleTransition> | null>(null);
  const recipe = useRef(defaultRecipe);
  const desired = useRef(false);
  const cancelOpacity = useRef<(() => void) | undefined>(undefined);
  const retireSession = useRef(false);
  const [phase, setPhase] = useState<Phase>('closed');
  const [draft, setDraft] = useState(() => serializeRecipe(defaultRecipe));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fallback, setFallback] = useState('');

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved !== null) {
        recipe.current = resolveRecipe(saved);
        setDraft(serializeRecipe(recipe.current));
      }
    } catch { setNotice('无法读取已保存的配方，已使用默认效果。'); }
  }, []);

  useLayoutEffect(() => () => {
    cancelOpacity.current?.();
    session.current?.destroy();
    session.current = null;
  }, []);

  useLayoutEffect(() => {
    const source = trigger.current;
    if (!enabled || !detailed) {
      cancelOpacity.current?.();
      cancelOpacity.current = undefined;
      shell.current?.removeAttribute('data-painted');
      source?.removeAttribute('data-proxy');
      session.current?.destroy();
      session.current = null;
      retireSession.current = false;
      setPhase(desired.current ? 'open' : 'closed');
      return;
    }
    if (phase === 'open' || phase === 'closed') {
      cancelOpacity.current?.();
      cancelOpacity.current = undefined;
      // React has committed the real endpoint. Only now retire the last proxy frame.
      shell.current?.removeAttribute('data-painted');
      source?.removeAttribute('data-proxy');
      session.current?.release();
      if (phase === 'closed' || retireSession.current) {
        session.current?.destroy();
        session.current = null;
        retireSession.current = false;
      }
      return;
    }
    const open = phase === 'opening';
    const finish = () => setPhase(open ? 'open' : 'closed');
    const media = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
    let timer = 0;
    let frame = 0;
    let stopped = false;
    const direct = (reason: string) => {
      retireSession.current = true;
      stopped = true;
      cancelAnimationFrame(frame);
      setFallback(reason);
      finish();
    };
    const environmentChanged = () => {
      if (document.hidden || media.matches) direct('已切换为即时开合。');
    };
    function start() {
      if (stopped) return;
      if (document.hidden || media.matches) { environmentChanged(); return; }
      const target = content.current?.closest<HTMLElement>('.ant-modal-container');
      const wrapper = target?.closest('[role="dialog"]')?.parentElement;
      const panel = shell.current;
      if (!open && !session.current) { finish(); return; }
      if (!panel || !source || !target || !wrapper || !target.getBoundingClientRect().width) {
        frame = requestAnimationFrame(start);
        return;
      }
      try {
        if (!session.current) {
          const config = recipe.current;
          const root = wrapper.closest<HTMLElement>('.ant-modal-root');
          session.current = createParticleTransition({ source, target, wrapper, recipe: config,
            onPlayback(from, to, duration, startTime) {
              cancelOpacity.current?.();
              const start = config.content.start;
              const groups = [
                { element: root?.querySelector('.ant-modal-mask') ?? null, start: 0, end: .75 },
                ...[['.ant-modal-header', 0], ['.ant-modal-body', .12], ['.ant-modal-footer', .25], ['.ant-modal-close', .25]].map(([selector, offset]) => ({
                  element: panel.querySelector(String(selector)), start: start + Number(offset) * (1 - start),
                  end: start + (Number(offset) + .55) * (1 - start),
                })),
              ];
              cancelOpacity.current = playParticleOpacity(groups, from, to, duration, startTime);
            },
            onEndpoint(atOpen: boolean) {
              if (desired.current === atOpen) setPhase(atOpen ? 'open' : 'closed');
            },
            onFallback: setFallback,
          });
        }
        session.current.play(open);
        // play draws synchronously. Preserve button pixels until its replacement exists.
        source.setAttribute('data-proxy', '');
        panel.setAttribute('data-painted', '');
      } catch { direct('此设备已切换为原生弹窗。'); }
    }
    timer = window.setTimeout(() => direct('转场超时，已切换为原生弹窗。'), Math.max(recipe.current.timing.openMs, recipe.current.timing.closeMs) + 900);
    document.addEventListener('visibilitychange', environmentChanged);
    media.addEventListener('change', environmentChanged);
    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      media.removeEventListener('change', environmentChanged);
      document.removeEventListener('visibilitychange', environmentChanged);
    };
  }, [phase, enabled, detailed]);

  function request(open: boolean) {
    if (desired.current === open) return;
    desired.current = open;
    if (open) setFallback('');
    setPhase(enabled && detailed ? (open ? 'opening' : 'closing') : (open ? 'open' : 'closed'));
  }
  function apply(reset: boolean) {
    try {
      const next = reset ? defaultRecipe : resolveRecipe(draft);
      const json = serializeRecipe(next);
      recipe.current = next;
      setDraft(json);
      setError('');
      try {
        if (reset) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, json);
        setNotice(reset ? '已恢复默认配方。' : '配方已保存，下次打开时生效。');
      } catch { setNotice('配方已应用。浏览器未能保存，刷新后将恢复默认。'); }
    } catch (e) {
      setNotice('');
      setError(`配方未应用。${e instanceof Error ? e.message : '请检查 JSON 格式。'}`);
    }
  }
  const moving = enabled && detailed && (phase === 'opening' || phase === 'closing');
  return <>
    {enabled && <style>{motionStyles}</style>}
    <Button type="primary" ref={trigger} className={enabled ? 'cui-demo-source' : undefined} style={{ opacity: enabled && detailed && (phase === 'open' || phase === 'closing') ? 0 : undefined }} onClick={() => request(true)}>打开 CUI 弹窗</Button>{enabled && modeControl}
    <details hidden={!enabled || !detailed} style={{ marginTop: 12 }}>
      <summary style={{ cursor: 'pointer' }}>编辑转场配方</summary>
      <label style={{ display: 'block', margin: '12px 0 8px' }}>配方 JSON
        <textarea rows={10} spellCheck={false} value={draft} aria-invalid={!!error} onChange={e => { setDraft(e.target.value); setNotice(''); setError(''); }}
          style={{ display: 'block', boxSizing: 'border-box', width: '100%', marginTop: 4, padding: 8, fontFamily: 'monospace', color: 'inherit', background: 'transparent' }} />
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button onClick={() => apply(false)}>应用并保存</Button>
        <Button onClick={() => { setDraft(JSON.stringify(example, null, 2)); setError(''); setNotice('示例已载入。点击「应用并保存」后，蓝色碎片会更晚变色。'); }}>载入晚变色示例</Button>
        <Button onClick={() => apply(true)}>重置为默认</Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div role="status">{notice}</div>
    </details>
    {enabled && fallback && <p role="status">{fallback}</p>}
    <Modal rootClassName={enabled && !detailed && phase === 'open' ? 'cui-light-modal' : moving ? 'cui-particle-moving' : undefined} open={enabled ? phase !== 'closed' : desired.current} title="CUI 共享表面" centered {...(enabled ? {transitionName: '', maskTransitionName: ''} : {})}
      onOk={() => request(false)} onCancel={() => request(false)}
      afterClose={() => trigger.current?.focus({ preventScroll: true })}
      modalRender={node => <div ref={shell} className={enabled ? 'cui-demo-panel' : undefined} data-moving={moving ? '' : undefined}>{node}</div>}>
      <div ref={content}>按钮上的碎片在这里聚成面板。按 Esc 或点击取消，让它们回到按钮。</div>
    </Modal>
  </>;
};
export default App;
