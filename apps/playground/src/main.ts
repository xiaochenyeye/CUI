import { createEngine } from '@gpu-ui/core';
import { UINode } from '@gpu-ui/scene';
import { Button } from '@gpu-ui/components';
import { PixiRenderer } from '@gpu-ui/renderer-pixi';
import { parseMotionDocument, validateMotionDocument } from '@gpu-ui/motion-ir';
import './style.css';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
<header class="topbar"><a class="brand" href="#" aria-label="Motion Engine Playground 首页"><span class="brandmark">M</span><span>motion<span class="brand-muted">/engine</span></span></a><div class="top-meta"><span class="status"><i></i> LOCAL RUNTIME</span><span class="version">ENGINE · PHASE 02</span></div></header>
<main><section class="intro"><div class="eyebrow">GRAPHICS PRIMITIVES <span>·</span> 01 / 03</div><h1>Motion, in its<br><em>native element.</em></h1><p class="lede">A GPU-backed scene, built from engine nodes. Try resizing the viewport or selecting the shared Motion IR below.</p></section>
<section class="lab"><div class="canvas-shell"><div class="canvas-head"><div><span class="live-dot"></span> ENGINE CANVAS <span class="small-sep">/</span> WEBGL2</div><div class="canvas-size" id="canvas-size">INITIALIZING</div></div><div class="stage" id="stage"><canvas id="engine-canvas" aria-label="Interactive GPU rendered scene"></canvas><div class="stage-controls"><button id="inspect">Select surface</button><button id="pause">Pause engine</button><button id="probe">Probe WebGPU</button></div><div class="stage-tip" id="stage-tip">SELECT A SHAPE TO INSPECT ITS NODE</div></div><div class="canvas-foot"><span>PIXEL RATIO <b id="dpr">—</b></span><span>RENDERER <b>PIXI ADAPTER</b></span><span>SYNC <b>INCREMENTAL</b></span></div></div>
<aside class="inspector"><div class="inspector-title"><span>SCENE INSPECTOR</span><span class="count">05 PRIMITIVES</span></div><div class="selection" id="selection"><span class="selection-index">01</span><div><strong>Awaiting input</strong><small>Click a shape on the canvas</small></div></div><div class="rule"></div><div class="section-label">MOTION IR <span>v1.0</span></div><p class="hint">One protocol. Hand-authored today; AI-generated tomorrow. Both resolve to the same runtime contract.</p><label for="preset">LOAD SPECIMEN</label><select id="preset" aria-label="Load a Motion IR specimen"><option value="fade">Soft entrance</option><option value="invalid">Unsafe attribute (rejected)</option></select><pre class="code" id="ir-code" tabindex="0" aria-label="Motion IR JSON"></pre><div id="validation" class="validation" role="status" aria-live="polite"></div><div class="inspector-bottom"><span>SCHEMA VALIDATION</span><span class="shield">STRICT · NO JS</span></div></aside></section>
<section class="phase2"><div class="section-label">PHASE 02 · LAYOUT & INTERACTION</div><h2>每一次激活，都有确定的来源。</h2><p>上方 Canvas 内新增了真实 GPU Button。鼠标悬停、按下或使用 Tab / Enter / Space；禁用按钮不会触发。点击“Create transaction”固定交互来源，再点击其他元素，事务不会串源。</p><div class="transaction-status" id="transaction-status" role="status" aria-live="polite">尚未创建事务 · Morph 播放尚未实现</div><div class="phase2-actions"><button id="toggle-disabled">Enable disabled button</button><button id="consume-transaction" disabled>Consume transaction</button></div></section><footer><span>PHASE 00 — PIXI CAPABILITY CHECK <span class="small-sep">·</span> PHASE 02 — LAYOUT & INTERACTION</span><span>IR IS THE ASSET. THE RUNTIME IS THE DESTINATION.</span></footer></main>
<div class="toast" id="toast" role="status" aria-live="polite"></div>`;

const canvas = document.querySelector<HTMLCanvasElement>('#engine-canvas')!;
const stage = document.querySelector<HTMLDivElement>('#stage')!;
const ctx = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const sceneRoot = new UINode({ id: 'playground', type: 'container' });
const surface = new UINode({ id: 'surface', type: 'rect', ...ctx(0, 0, 0, 0), fill: 0x293632, radius: 22, interactive: true, role: 'specimen', morphId: 'shared-protocol' });
const heading = new UINode({ id: 'heading', type: 'text', ...ctx(0, 0, 0, 0), text: 'One scene. Two ways in.', fontSize: 21, color: 0xf2eee4 });
const subtitle = new UINode({ id: 'subtitle', type: 'text', ...ctx(0, 0, 0, 0), text: 'HAND-CODED API  →  MOTION IR  ←  AI WORKFLOW', fontSize: 11, color: 0xaebdb4 });
const square = new UINode({ id: 'square', type: 'rect', width: 42, height: 42, fill: 0xc1e799 });
const image = new UINode({ id: 'image', type: 'image', width: 42, height: 42, src: '/specimen.svg' });
const buttonRow = new UINode({ id: 'button-row', type: 'container' });
const createButton = new Button({ id: 'create-button', text: 'Create transaction', width: 176 });
const disabledButton = new Button({ id: 'disabled-button', text: 'Disabled', width: 110, disabled: true });
buttonRow.add(createButton.node).add(disabledButton.node);
sceneRoot.add(surface).add(heading).add(subtitle).add(square).add(image).add(buttonRow);
let engine: Awaited<ReturnType<typeof createEngine>>;
let resizeObserver: ResizeObserver;
let selected = false;
const toast = document.querySelector<HTMLDivElement>('#toast')!;
let toastTimeout = 0;
function announce(text: string) { toast.textContent = text; toast.classList.add('visible'); window.clearTimeout(toastTimeout); toastTimeout = window.setTimeout(() => toast.classList.remove('visible'), 2200); }
function layoutScene() {
  if (!engine) return;
  const { width, height } = engine.viewport;
  surface.layout.width = width; surface.layout.height = height;
  const panel = Math.min(540, width - 48); const left = Math.max(24, (width - panel) / 2);
  surface.transform.x = left; surface.transform.y = Math.max(120, height * 0.27);
  surface.layout.width = panel; surface.layout.height = 136;
  heading.transform.x = left + 26; heading.transform.y = surface.transform.y + 34;
  subtitle.transform.x = left + 26; subtitle.transform.y = surface.transform.y + 78;
  const compact = width < 480;
  heading.style.fontSize = compact ? 15 : 21;
  subtitle.text = compact ? 'API → IR ← AI WORKFLOW' : 'HAND-CODED API  →  MOTION IR  ←  AI WORKFLOW';
  subtitle.style.fontSize = compact ? 9 : 11;
  square.transform.x = left + 26; square.transform.y = surface.transform.y + 162;
  image.transform.x = left + 84; image.transform.y = surface.transform.y + 162;
  buttonRow.transform.x = left + 26; buttonRow.transform.y = surface.transform.y + 220;
  engine.layout.set(buttonRow, { mode: compact ? 'column' : 'row', gap: 12, width: panel - 52, height: 'auto' });
  engine.layout.set(createButton.node, { width: compact ? 'fill' : 176, height: 48 });
  engine.layout.set(disabledButton.node, { width: compact ? 'fill' : 110, height: 48 });
  createButton.sync(); disabledButton.sync();
}
function syncStats() {
  document.querySelector('#canvas-size')!.textContent = `${Math.round(engine.viewport.width)} × ${Math.round(engine.viewport.height)}`;
  document.querySelector('#dpr')!.textContent = `${engine.viewport.dpr.toFixed(2)}×`;
}
try {
  engine = await createEngine({ canvas, host: stage, renderer: new PixiRenderer(), backend: 'webgl', maxDpr: 2, autoStart: false });
  engine.mount(sceneRoot);
  engine.resources.add(engine.registerInteractive(createButton.node, 'Create transaction'));
  engine.resources.add(engine.registerInteractive(disabledButton.node, 'Secondary action'));
  engine.onFrame(() => { syncStats(); });
  layoutScene(); engine.render(); syncStats(); engine.start();
  resizeObserver = new ResizeObserver(() => { engine.resize(); layoutScene(); engine.render(); syncStats(); }); resizeObserver.observe(stage);
  window.addEventListener('beforeunload', () => { resizeObserver.disconnect(); engine.destroy(); }, { once: true });
} catch (error) {
  document.querySelector('#canvas-size')!.textContent = 'INITIALIZATION FAILED';
  stage.classList.add('failed');
  announce(error instanceof Error ? error.message : 'Renderer initialization failed.');
  console.error('PixiJS capability check failed:', error);
}
sceneRoot.on('pointerdown', (event) => {
  const target = event.target as UINode | undefined;
  if (target?.id !== 'surface') return;
  selected = !selected;
  surface.style.fill = selected ? 0x3b5150 : 0x293632;
  document.querySelector('#selection')!.innerHTML = `<span class="selection-index">01</span><div><strong>${selected ? 'surface' : 'Awaiting input'}</strong><small>${selected ? 'Rect · shared ID: shared-protocol' : 'Click a shape on the canvas'}</small></div>`;
  document.querySelector('#stage-tip')!.textContent = selected ? 'SCENE NODE · surface  /  MORPH ID · shared-protocol' : 'SELECT A SHAPE TO INSPECT ITS NODE';
  engine?.render();
});
document.querySelector('#inspect')!.addEventListener('click', () => surface.emit('pointerdown'));
document.querySelector('#pause')!.addEventListener('click', (event) => {
  if (!engine) return;
  const button = event.currentTarget as HTMLButtonElement;
  if (engine.state === 'running') { engine.stop(); button.textContent = 'Resume engine'; }
  else { engine.start(); button.textContent = 'Pause engine'; }
});
document.querySelector('#probe')!.addEventListener('click', async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  button.disabled = true; button.textContent = 'Probing…';
  const probe = new PixiRenderer();
  try {
    await probe.init({ canvas: document.createElement('canvas'), width: 64, height: 64, resolution: 1, backend: 'webgpu' });
    announce(`WebGPU probe succeeded: ${probe.capabilities.backend}`);
    button.textContent = 'WebGPU available';
  } catch (error) {
    announce(`WebGPU unavailable: ${error instanceof Error ? error.message : String(error)}`);
    button.textContent = 'WebGPU unavailable';
  } finally { probe.destroy(); button.disabled = false; }
});

let pendingTransaction: ReturnType<typeof engine.interaction.begin> | undefined;
const transactionStatus = document.querySelector<HTMLDivElement>('#transaction-status')!;
const consumeTransaction = document.querySelector<HTMLButtonElement>('#consume-transaction')!;
createButton.onPress(() => {
  pendingTransaction?.cancel();
  pendingTransaction = engine.interaction.begin();
  transactionStatus.textContent = `已固定来源：${pendingTransaction.sourceSnapshot?.sourceId ?? '无来源'} · 后续点击不会改变此事务 · 等待目标绑定`;
  consumeTransaction.disabled = false;
});
disabledButton.onPress(() => {
  transactionStatus.textContent = `最新激活：disabled-button · 已固定事务仍是 ${pendingTransaction?.sourceSnapshot?.sourceId ?? '无'}（未播放 Morph）`;
});
document.querySelector('#toggle-disabled')!.addEventListener('click', event => {
  disabledButton.disabled = !disabledButton.disabled;
  (event.currentTarget as HTMLButtonElement).textContent = disabledButton.disabled ? 'Enable disabled button' : 'Disable second button';
  engine?.render();
});
consumeTransaction.addEventListener('click', () => {
  if (!pendingTransaction) return;
  const binding = pendingTransaction.bindTarget(surface).consume();
  transactionStatus.textContent = `已消费一次：${binding?.sourceSnapshot?.sourceId ?? '无来源'} → ${binding?.targetSnapshot.targetId} · 几何快照已保存，Morph 尚未实现`;
  consumeTransaction.disabled = true;
});

const validMotion = {
  schemaVersion: '1.0', id: 'hand-authored-entrance', name: 'Soft entrance', metadata: { source: 'manual', tags: ['opacity'] },
  defaults: { duration: 320, easing: { type: 'preset', name: 'easeOut' } },
  targets: [{ id: 'surface-target', selector: { type: 'componentId', value: 'surface' } }],
  timeline: [{ id: 'surface-opacity', targetId: 'surface-target', property: 'opacity', keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }]
};
const invalidMotion = structuredClone(validMotion);
(invalidMotion.timeline[0] as { property: string }).property = 'window.location';
const preset = document.querySelector<HTMLSelectElement>('#preset')!;
const code = document.querySelector<HTMLPreElement>('#ir-code')!;
const validation = document.querySelector<HTMLDivElement>('#validation')!;
function showIR() {
  const documentToValidate = preset.value === 'invalid' ? invalidMotion : validMotion;
  code.textContent = JSON.stringify(documentToValidate, null, 2);
  const result = validateMotionDocument(documentToValidate);
  if (result.valid) {
    try { parseMotionDocument(JSON.stringify(documentToValidate)); validation.className = 'validation valid'; validation.innerHTML = '<span></span> VALID · SAFE TO ENTER RUNTIME'; }
    catch (error) { validation.className = 'validation invalid'; validation.textContent = error instanceof Error ? error.message : 'Rejected'; }
  } else {
    validation.className = 'validation invalid';
    validation.innerHTML = `<span></span> REJECTED · ${result.errors[0] ?? 'Invalid Motion IR'}`;
  }
}
preset.addEventListener('change', showIR); showIR();
