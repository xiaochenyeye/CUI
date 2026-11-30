import { createEngine } from '@gpu-ui/core';
import { UINode } from '@gpu-ui/scene';
import { PixiRenderer } from '@gpu-ui/renderer-pixi';
import { Button } from '@gpu-ui/components';

export async function mountMorphDemo(): Promise<void> {
  const section = document.createElement('section'); section.className = 'phase4';
  section.innerHTML = `<div class="section-label">PHASE 04 · SHARED SURFACE MORPH</div><h2>从刚刚点击的元素，连续展开。</h2><p>点击 Canvas 中的按钮或卡片：它们通过同一个 Motion IR Runtime 变成弹窗或详情页面。可在过渡中反向、暂停或取消。</p><div class="morph-controls phase2-actions"><button id="morph-dialog">Button → Dialog</button><button id="morph-page">Card → Page</button><button id="morph-close">Close / Back</button><button id="morph-reverse">Reverse</button><button id="morph-pause">Pause</button><button id="morph-resume">Resume</button><button id="morph-finish">Finish</button><button id="morph-cancel">Cancel</button></div><label for="morph-seek">Morph progress</label><input id="morph-seek" type="range" min="0" max="100" value="0"><output id="morph-state" aria-live="polite">ready</output><div class="morph-stage" id="morph-stage"><canvas id="morph-canvas" aria-label="Morph transition demo"></canvas></div><p id="morph-explanation">结构化内容复制与几何 Morph；复杂路径、旋转表面采用淡入降级，未使用视频。</p>`;
  document.querySelector('.phase3')!.before(section);
  const host = section.querySelector<HTMLElement>('#morph-stage')!; const canvas = section.querySelector<HTMLCanvasElement>('#morph-canvas')!;
  const engine = await createEngine({ canvas, host, renderer: new PixiRenderer(), autoStart: false });
  const root = new UINode({ id: 'morph-demo', type: 'container' }); engine.mount(root);
  const button = new Button({ id: 'morph-trigger', text: 'Create task', width: 160, height: 52 });
  const card = new UINode({ id: 'morph-card', type: 'rect', width: 250, height: 110, radius: 16, fill: 0x314b43, interactive: true, transitionHost: true });
  card.add(new UINode({ id: 'card-title', type: 'text', x: 18, y: 20, text: 'Motion project', color: 0xe3efd9, fontSize: 18 }));
  card.add(new UINode({ id: 'card-subtitle', type: 'text', x: 18, y: 55, text: 'Open project details →', color: 0xb5cabc, fontSize: 12 }));
  const dialog = new UINode({ id: 'morph-dialog-target', type: 'rect', radius: 22, fill: 0x30453d });
  const page = new UINode({ id: 'morph-page-target', type: 'rect', radius: 14, fill: 0x283d36 });
  const populate = (target: UINode, prefix: string, title: string, body: string) => {
    target.add(new UINode({ id: `${prefix}-title`, type: 'text', x: 24, y: 28, text: title, fontSize: 23, color: 0xe3efd9 }));
    target.add(new UINode({ id: `${prefix}-body`, type: 'text', x: 24, y: 82, text: body, fontSize: 13, color: 0xb8cabf }));
    target.add(new UINode({ id: `${prefix}-field`, type: 'rect', x: 24, y: 132, height: 48, width: 180, radius: 8, fill: 0x172c23 }));
    target.add(new UINode({ id: `${prefix}-hint`, type: 'text', x: 36, y: 148, text: 'One shared motion runtime', fontSize: 12, color: 0xc1e799 }));
    target.add(new UINode({ id: `${prefix}-footer`, type: 'text', x: 24, y: 218, text: 'Close / Back to return to the trigger', fontSize: 11, color: 0xb8cabf }));
  };
  populate(dialog, 'dialog', 'Create task', 'The button becomes this dialog.');
  populate(page, 'page', 'Motion project', 'The card becomes this detail page.');
  dialog.visible = false; page.visible = false; root.add(button.node).add(card).add(dialog).add(page);
  let session: ReturnType<typeof engine.morph.open> | undefined;
  const state = section.querySelector<HTMLOutputElement>('#morph-state')!;
  const seek = section.querySelector<HTMLInputElement>('#morph-seek')!;
  function layout() {
    const w = engine.viewport.width, h = engine.viewport.height; const compact = w < 600;
    button.node.transform.x = 28; button.node.transform.y = compact ? 56 : 70;
    card.transform.x = compact ? 28 : Math.max(240, w - 310); card.transform.y = compact ? 160 : 70;
    card.layout.width = Math.min(250, w - 56);
    for (const target of [dialog, page]) {
      target.layout.width = target === page ? w - 32 : Math.min(500, w - 48);
      target.layout.height = target === page ? h - 32 : Math.min(330, h - 48);
      target.transform.x = (w - target.layout.width) / 2; target.transform.y = (h - target.layout.height) / 2;
      target.children[2].layout.width = Math.max(1, target.layout.width - 48);
      target.children[0].style.fontSize = compact ? 19 : 23;
      target.children[3].style.fontSize = compact ? 10 : 12;
      target.children[4].style.fontSize = compact ? 9 : 11;
    }
  }
  function update() {
    state.textContent = session ? `${session.state} · ${Math.round(session.progress * 100)}% · ${session.fallbackReason ?? 'geometry morph'}` : 'ready';
    state.dataset.state = session?.state ?? 'ready';
    state.dataset.width = String(session?.surface.layout.width ?? 0);
    state.dataset.height = String(session?.surface.layout.height ?? 0);
    state.dataset.source = session?.source?.id ?? '';
    state.dataset.layerCount = String(engine.root.children.filter(n => n.id.startsWith('morph-') && n.id.endsWith('-layer')).length);
    if (document.activeElement !== seek) seek.value = String(Math.round((session?.progress ?? 0) * 100));
  }
  function open(from: UINode, to: UINode) {
    try {
      session?.cancel(); layout(); engine.render();
      const transaction = engine.interaction.begin({ from });
      session = engine.morph.open({ from, to, transaction, duration: 700, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches });
      engine.render(); update();
    } catch (error) { state.textContent = `error: ${error instanceof Error ? error.message : String(error)}`; state.dataset.state = 'error'; }
  }
  engine.resources.add(engine.registerInteractive(button.node, 'Open create task dialog'));
  engine.resources.add(engine.registerInteractive(card, 'Open project detail page'));
  button.onPress(() => open(button.node, dialog)); card.on('activate', () => open(card, page));
  section.querySelector('#morph-dialog')!.addEventListener('click', () => engine.activate(button.node));
  section.querySelector('#morph-page')!.addEventListener('click', () => engine.activate(card));
  for (const [id, action] of [['morph-close', 'close'], ['morph-reverse', 'reverse'], ['morph-pause', 'pause'], ['morph-resume', 'resume'], ['morph-finish', 'finish'], ['morph-cancel', 'cancel']] as const) {
    section.querySelector(`#${id}`)!.addEventListener('click', () => { session?.[action](); engine.render(); update(); });
  }
  seek.addEventListener('input', () => { session?.seek(Number(seek.value) / 100); engine.render(); update(); });
  const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && session && !['closed', 'cancelled'].includes(session.state)) { session.close(); engine.render(); update(); } };
  section.addEventListener('keydown', escape);
  engine.onFrame(update); layout(); engine.render(); engine.start();
  const observer = new ResizeObserver(() => { engine.resize(); layout(); engine.render(); update(); }); observer.observe(host);
  window.addEventListener('beforeunload', () => { observer.disconnect(); engine.destroy(); }, { once: true });
}
