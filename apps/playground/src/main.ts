import { createEngine } from '@gpu-ui/core';
import { UINode } from '@gpu-ui/scene';
import { Button } from '@gpu-ui/components';
import { PixiRenderer } from '@gpu-ui/renderer-pixi';
import { parseMotionDocument, validateMotionDocument } from '@gpu-ui/motion-ir';
import { tween, parallel, sequence } from '@gpu-ui/animation';
import type { AnimationHandle } from '@gpu-ui/motion-runtime';
import type { EasingSpec, MotionDocument } from '@gpu-ui/motion-ir';
import { MotionPresetRegistry, importMotion, exportMotion } from '@gpu-ui/motion-assets';
import { createMotionCapabilities, negotiateMotion } from '@gpu-ui/motion-capabilities';
import './style.css';
import { mountMorphDemo } from './morph-demo';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
<header class="topbar"><a class="brand" href="#" aria-label="Motion Engine Playground 首页"><span class="brandmark">M</span><span>motion<span class="brand-muted">/engine</span></span></a><div class="top-meta"><a href="/compiler.html">HTML → GPU 商品卡片</a><span class="status"><i></i> LOCAL RUNTIME</span><span class="version">ENGINE · PHASE 05</span></div></header>
<main><section class="intro"><div class="eyebrow">GRAPHICS PRIMITIVES <span>·</span> 01 / 03</div><h1>Motion, in its<br><em>native element.</em></h1><p class="lede">A GPU-backed scene, built from engine nodes. Try resizing the viewport or selecting the shared Motion IR below.</p></section>
<section class="lab"><div class="canvas-shell"><div class="canvas-head"><div><span class="live-dot"></span> ENGINE CANVAS <span class="small-sep">/</span> WEBGL2</div><div class="canvas-size" id="canvas-size">INITIALIZING</div></div><div class="stage" id="stage"><canvas id="engine-canvas" aria-label="Interactive GPU rendered scene"></canvas><div class="stage-controls"><button id="inspect">Select surface</button><button id="pause">Pause engine</button><button id="probe">Probe WebGPU</button></div><div class="stage-tip" id="stage-tip">SELECT A SHAPE TO INSPECT ITS NODE</div></div><div class="canvas-foot"><span>PIXEL RATIO <b id="dpr">—</b></span><span>RENDERER <b>PIXI ADAPTER</b></span><span>SYNC <b>INCREMENTAL</b></span></div></div>
<aside class="inspector"><div class="inspector-title"><span>SCENE INSPECTOR</span><span class="count">05 PRIMITIVES</span></div><div class="selection" id="selection"><span class="selection-index">01</span><div><strong>Awaiting input</strong><small>Click a shape on the canvas</small></div></div><div class="rule"></div><div class="section-label">MOTION IR <span>v1.0</span></div><p class="hint">One protocol. Hand-authored today; AI-generated tomorrow. Both resolve to the same runtime contract.</p><label for="preset">LOAD SPECIMEN</label><select id="preset" aria-label="Load a Motion IR specimen"><option value="fade">Soft entrance</option><option value="invalid">Unsafe attribute (rejected)</option></select><pre class="code" id="ir-code" tabindex="0" aria-label="Motion IR JSON"></pre><div id="validation" class="validation" role="status" aria-live="polite"></div><div class="inspector-bottom"><span>SCHEMA VALIDATION</span><span class="shield">STRICT · NO JS</span></div></aside></section>
<section class="phase3"><div class="section-label">PHASE 03 · ONE MOTION RUNTIME</div><h2>手写 API 与 JSON，播放同一份动画。</h2><p>驱动 Canvas 中的方块，选择缓动或顺序/并行编排。播放器仅使用 Engine 时钟；支持暂停、反向、定位、结束与取消。</p><div class="motion-options"><div><label for="motion-easing">缓动 / 编排</label><select id="motion-easing"><option value="linear">Linear</option><option value="spring">Spring</option><option value="bezier">Cubic Bézier</option><option value="steps">Steps</option><option value="sequence">Sequence</option><option value="parallel">Parallel</option></select></div><div><label for="motion-json">Motion IR JSON（可编辑后播放）</label><textarea id="motion-json" spellcheck="false" aria-label="Motion IR JSON editor"></textarea></div></div><div class="phase2-actions"><button id="motion-api">Play API</button><button id="motion-import">Play JSON</button><button id="motion-pause">Pause motion</button><button id="motion-resume">Resume motion</button><button id="motion-reverse">Reverse motion</button><button id="motion-finish">Finish motion</button><button id="motion-cancel">Cancel motion</button></div><label for="motion-seek">Seek progress</label><input id="motion-seek" type="range" min="0" max="100" value="0"><output id="motion-state" aria-live="polite">idle · 0%</output><p class="motion-note" id="motion-note">不会自动播放；系统减少动态效果开启时直接完成。</p><div class="capability-readout"><strong>Renderer capabilities</strong><output id="renderer-capability-summary">Checking renderer…</output></div></section><section class="phase5"><div class="section-label">PHASE 05 · MOTION ASSETS & CAPABILITY PREFLIGHT</div><h2>资产先验证，再进入运行时。</h2><p>将当前 IR 注册为命名预设，规范化导出 JSON；导入时可选择显式迁移 IR 1.0→1.1。能力报告是静态预检，不替代运行时目标绑定。</p><div class="asset-controls phase2-actions"><label>Preset name <input id="phase5-asset-name" value="square-entrance"></label><button id="phase5-asset-register">Register current IR</button><button id="phase5-asset-export">Export selected</button><button id="phase5-asset-import">Import JSON</button><button id="phase5-asset-play" disabled>Play selected preset</button><label><input id="phase5-asset-migrate" type="checkbox"> Allow explicit 1.0 → 1.1 migration</label></div><label for="phase5-asset-json">Asset JSON</label><textarea id="phase5-asset-json" spellcheck="false"></textarea><output id="phase5-asset-status" aria-live="polite">No asset operation yet</output><div class="asset-reports"><div><h3>Migration</h3><output id="phase5-asset-migration" aria-live="polite">No import yet</output></div><div><h3>Runtime compatibility</h3><output id="capability-report" aria-live="polite"></output></div></div><ul id="phase5-asset-list" class="asset-list"></ul></section><section class="phase2"><div class="section-label">PHASE 02 · LAYOUT & INTERACTION</div><h2>每一次激活，都有确定的来源。</h2><p>上方 Canvas 内新增了真实 GPU Button。鼠标悬停、按下或使用 Tab / Enter / Space；禁用按钮不会触发。点击“Create transaction”固定交互来源，再点击其他元素，事务不会串源。</p><div class="transaction-status" id="transaction-status" role="status" aria-live="polite">尚未创建事务 · Morph 播放尚未实现</div><div class="phase2-actions"><button id="toggle-disabled">Enable disabled button</button><button id="consume-transaction" disabled>Consume transaction</button></div></section><footer><span>PHASE 00 — PIXI CAPABILITY CHECK <span class="small-sep">·</span> PHASE 04 — SHARED SURFACE MORPH</span><span>IR IS THE ASSET. THE RUNTIME IS THE DESTINATION.</span></footer></main>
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
const motionAnchor = new UINode({ id: 'motion-anchor', type: 'container' });
motionAnchor.add(square);
sceneRoot.add(surface).add(heading).add(subtitle).add(motionAnchor).add(image).add(buttonRow);
let engine!: Awaited<ReturnType<typeof createEngine>>;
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
  motionAnchor.transform.x = left + 26; motionAnchor.transform.y = surface.transform.y + 162;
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

const motionSelect = document.querySelector<HTMLSelectElement>('#motion-easing')!;
const motionEditor = document.querySelector<HTMLTextAreaElement>('#motion-json')!;
const motionSeek = document.querySelector<HTMLInputElement>('#motion-seek')!;
const motionState = document.querySelector<HTMLOutputElement>('#motion-state')!;
const motionNote = document.querySelector<HTMLParagraphElement>('#motion-note')!;
let motionHandle: AnimationHandle | undefined;
let lastInputRoute = 'idle';
function makeMotion(): MotionDocument {
  const target = { type: 'componentId' as const, value: 'square' };
  const easing: EasingSpec = motionSelect.value === 'spring' ? { type: 'spring', stiffness: 180, damping: 16, mass: 1 }
    : motionSelect.value === 'bezier' ? { type: 'cubicBezier', x1: .22, y1: 1, x2: .36, y2: 1 }
    : motionSelect.value === 'steps' ? { type: 'steps', count: 6, position: 'end' } : { type: 'linear' };
  const move = tween({ id: 'square-move', target, property: 'transform.x', from: 0, to: 120, duration: 1200, easing });
  const color = tween({ id: 'square-color', target, property: 'fill.color', from: 0xc1e799, to: 0x88cfff, duration: 600 });
  if (motionSelect.value === 'sequence') return sequence([move, color], { id: 'square-sequence' });
  if (motionSelect.value === 'parallel') return parallel([move, color], { id: 'square-parallel' });
  return move;
}
function loadMotionEditor() { motionEditor.value = JSON.stringify(makeMotion(), null, 2); }
function updateMotionStatus() {
  const state = motionHandle?.status ?? 'idle'; const progress = motionHandle?.progress ?? 0;
  motionState.textContent = `${state} · ${Math.round(progress * 100)}% · ${lastInputRoute}`;
  motionState.dataset.status = state;
  motionState.dataset.x = square.transform.x.toFixed(3);
  motionState.dataset.color = String(square.style.fill);
  if (document.activeElement !== motionSeek) motionSeek.value = String(Math.round(progress * 100));
}
function startMotion(route: 'API' | 'JSON') {
  if (!engine) return;
  try {
    const document = route === 'API' ? makeMotion() : parseMotionDocument(motionEditor.value);
    const preflight = engine.negotiateMotion(route === 'API' ? document : motionEditor.value);
    if (!preflight.compatible) { motionNote.textContent = `预检不兼容：${preflight.issues.map(issue => issue.code).join(', ')}`; return; }
    const nextHandle = engine.motion.play(route === 'API' ? document : motionEditor.value);
    motionHandle = nextHandle; lastInputRoute = route;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { motionHandle.finish(); motionNote.textContent = '系统减少动态效果已开启，直接显示终点。'; }
    else motionNote.textContent = `${route} → Motion IR ${document.schemaVersion} → 相同 Validator / Runtime`;
    engine.render(); updateMotionStatus();
  } catch (error) { motionNote.textContent = `已拒绝：${error instanceof Error ? error.message : String(error)}`; }
}
motionSelect.addEventListener('change', loadMotionEditor);
document.querySelector('#motion-api')!.addEventListener('click', () => startMotion('API'));
document.querySelector('#motion-import')!.addEventListener('click', () => startMotion('JSON'));
for (const [id, action] of [['motion-pause', 'pause'], ['motion-resume', 'resume'], ['motion-reverse', 'reverse'], ['motion-finish', 'finish'], ['motion-cancel', 'cancel']] as const) {
  document.querySelector(`#${id}`)!.addEventListener('click', () => {
    if (!motionHandle) return;
    try { motionHandle[action](); engine.render(); updateMotionStatus(); }
    catch (error) { motionNote.textContent = error instanceof Error ? error.message : String(error); }
  });
}
motionSeek.addEventListener('input', () => {
  if (!motionHandle) return;
  motionHandle.pause(); motionHandle.seek(Number(motionSeek.value) / 100); engine.render(); updateMotionStatus();
});
if (engine) engine.onFrame(updateMotionStatus);
loadMotionEditor(); updateMotionStatus();

const assetRegistry = new MotionPresetRegistry();
const assetPlay = document.querySelector<HTMLButtonElement>('.phase5 #phase5-asset-play')!;
let activeAssetId: string | undefined;
const assetNameNode = document.querySelector<HTMLInputElement>('.phase5 #phase5-asset-name');
if (!assetNameNode) throw new Error('Phase 5 preset name control is missing');
const assetName: HTMLInputElement = assetNameNode;
const assetJson = document.querySelector<HTMLTextAreaElement>('.phase5 #phase5-asset-json')!;
const assetStatus = document.querySelector<HTMLOutputElement>('.phase5 #phase5-asset-status')!;
const assetMigration = document.querySelector<HTMLOutputElement>('.phase5 #phase5-asset-migration')!;
const assetList = document.querySelector<HTMLUListElement>('.phase5 #phase5-asset-list')!;
function refreshAssetList() {
  assetList.replaceChildren();
  for (const item of assetRegistry.list()) {
    const li = document.createElement('li'); const select = document.createElement('button'); select.textContent = `${item.name} · ${item.id}`;
    select.addEventListener('click', () => { activeAssetId = item.id; assetName.value = item.id; assetJson.value = item.canonicalJSON; assetPlay.disabled = false; assetStatus.textContent = `Selected ${item.id}`; });
    const remove = document.createElement('button'); remove.textContent = 'Remove'; remove.setAttribute('aria-label', `Remove ${item.id}`);
    remove.addEventListener('click', () => { assetRegistry.delete(item.id); if (activeAssetId === item.id) { activeAssetId = undefined; assetPlay.disabled = true; } refreshAssetList(); });
    li.append(select, remove, document.createTextNode(`  ${item.tags.join(', ')}`)); assetList.append(li);
  }
}
function currentMotionAsset(): MotionDocument {
  const parsed = parseMotionDocument(motionEditor.value);
  return validateMotionDocument(parsed).valid ? parsed : makeMotion();
}
document.querySelector('.phase5 #phase5-asset-register')!.addEventListener('click', () => {
  try {
    const document = currentMotionAsset(); const id = assetName.value.trim() || document.id;
    const preset = assetRegistry.register({ id, name: id, tags: document.metadata.tags ?? [], document }, { overwrite: true });
    activeAssetId = preset.id; assetName.value = preset.id; assetJson.value = preset.canonicalJSON; assetPlay.disabled = false; assetStatus.textContent = `Registered ${preset.name} · ${preset.document.schemaVersion}`; refreshAssetList();
  } catch (error) { assetStatus.textContent = `Rejected: ${error instanceof Error ? error.message : String(error)}`; }
});
document.querySelector('.phase5 #phase5-asset-export')!.addEventListener('click', () => {
  try { const preset = activeAssetId ? assetRegistry.get(activeAssetId) : undefined; const canonical = exportMotion(preset?.document ?? currentMotionAsset()); assetJson.value = canonical; assetStatus.textContent = 'Canonical JSON exported'; }
  catch (error) { assetStatus.textContent = `Export rejected: ${error instanceof Error ? error.message : String(error)}`; }
});
assetPlay.addEventListener('click', () => {
  if (!activeAssetId) return;
  const preset = assetRegistry.get(activeAssetId); if (!preset) return;
  const report = negotiateMotion(preset.document, motionCaps);
  if (!report.compatible) { assetStatus.textContent = `Preset incompatible: ${report.issues.map(issue => issue.code).join(', ')}`; return; }
  try { motionHandle = engine.motion.play(preset.document); lastInputRoute = 'PRESET'; motionNote.textContent = `Preset ${preset.name} → same Motion IR Runtime`; engine.render(); updateMotionStatus(); }
  catch (error) { assetStatus.textContent = `Playback rejected: ${error instanceof Error ? error.message : String(error)}`; }
});
document.querySelector('.phase5 #phase5-asset-import')!.addEventListener('click', () => {
  try {
    const result = importMotion(assetJson.value, { migrate: (document.querySelector<HTMLInputElement>('.phase5 #phase5-asset-migrate')!).checked });
    const preset = assetRegistry.register({ id: result.document.id, name: result.document.name, tags: result.document.metadata.tags ?? [], document: result.document }, { overwrite: true });
    activeAssetId = preset.id; assetName.value = preset.id; assetJson.value = preset.canonicalJSON; assetPlay.disabled = false;
    assetMigration.textContent = result.migrations.length ? result.migrations.flatMap(m => m.notes).join(' · ') : 'No migration (schema version preserved)';
    assetStatus.textContent = `Imported ${preset.id} · ${preset.document.schemaVersion}`; refreshAssetList();
  } catch (error) { assetStatus.textContent = `Import rejected: ${error instanceof Error ? error.message : String(error)}`; }
});
const liveRendererCaps = engine.options.renderer.capabilities;
const motionCaps = createMotionCapabilities(liveRendererCaps);
document.querySelector('.phase3 #renderer-capability-summary')!.textContent = `${liveRendererCaps.renderer?.name ?? 'Unknown renderer'} ${liveRendererCaps.renderer?.version ?? ''} · ${liveRendererCaps.backend} · clips=${liveRendererCaps.capabilities?.clipping ?? 'unknown'} · text=${liveRendererCaps.capabilities?.text ?? 'unknown'} · morph=${liveRendererCaps.capabilities?.morph ?? 'unknown'}`;
const capabilityReport = document.createElement('output'); capabilityReport.id = 'motion-capability-report'; capabilityReport.setAttribute('aria-live', 'polite');
document.querySelector('.phase3 .capability-readout')!.append(capabilityReport);
function showMotionCapabilities(input: unknown) {
  const report = negotiateMotion(input, motionCaps);
  capabilityReport.textContent = report.compatible ? `Compatible · Motion IR ${typeof input === 'object' && input && 'schemaVersion' in input ? String((input as { schemaVersion: unknown }).schemaVersion) : 'JSON'} · target binding deferred to runtime (${report.targetSelectors.length} selectors)`
    : `Incompatible · ${report.issues.map(issue => issue.code).join(', ')}`;
  capabilityReport.dataset.compatible = String(report.compatible);
}
document.querySelector('#motion-api')!.addEventListener('click', () => showMotionCapabilities(makeMotion()));
document.querySelector('#motion-import')!.addEventListener('click', () => showMotionCapabilities(motionEditor.value));
assetPlay.disabled = true; assetJson.value = exportMotion(makeMotion()); showMotionCapabilities(makeMotion());
refreshAssetList();
await mountMorphDemo();
