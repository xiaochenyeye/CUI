import type { RegionHandle } from '@gpu-ui/ui-compiler';

/** Pull-only diagnostics: never invalidate the compiler or schedule a render. */
export function attachInspector(host: HTMLElement, root: HTMLElement, handle: () => RegionHandle | undefined) {
  const panel = document.querySelector<HTMLDetailsElement>('#compiler-inspector')!;
  const metrics = panel.querySelector<HTMLElement>('#inspect-metrics')!;
  const markers = panel.querySelector<HTMLUListElement>('#inspect-markers')!;
  const sample = panel.querySelector<HTMLButtonElement>('#inspect-idle')!;
  const result = panel.querySelector<HTMLOutputElement>('#inspect-result')!;
  const events = new AbortController();
  let timer: number | undefined;
  const stage = host.parentElement!;
  const outline = document.createElement('div');
  outline.className = 'inspect-outline';
  outline.hidden = true;
  outline.setAttribute('aria-hidden', 'true');
  stage.append(outline);
  let selected: HTMLElement | undefined;
  const geometry = new ResizeObserver(position);
  const changes = new MutationObserver(position);

  function clearSelection() {
    selected = undefined;
    outline.hidden = true;
    geometry.disconnect();
    changes.disconnect();
    markers.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  }

  function position() {
    if (!selected || !panel.open || !root.contains(selected)) { clearSelection(); return; }
    const rect = selected.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    Object.assign(outline.style, { left: `${rect.left - origin.left}px`, top: `${rect.top - origin.top}px`,
      width: `${rect.width}px`, height: `${rect.height}px` });
    outline.hidden = false;
  }

  function locate(element: HTMLElement, button: HTMLButtonElement) {
    const previous = selected;
    clearSelection();
    if (previous === element || !root.contains(element)) return;
    selected = element;
    button.setAttribute('aria-pressed', 'true');
    geometry.observe(stage);
    geometry.observe(element);
    changes.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    position();
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function stop() {
    clearTimeout(timer);
    timer = undefined;
    result.value = '';
  }

  function refresh() {
    if (!panel.open) return;
    const live = host.dataset.gpuState === 'ready' ? handle() : undefined;
    const canvas = host.querySelector('canvas');
    const width = canvas?.getBoundingClientRect().width ?? 0;
    const snapshot = live?.stats;
    sample.disabled = !live || timer !== undefined;
    metrics.textContent = snapshot && canvas && width
      ? `GPU · ${canvas.width} × ${canvas.height} 像素 · 采样密度 ${(canvas.width / width).toFixed(2)}× · 累计绘制 ${snapshot.renders} 次 · 布局采集 ${snapshot.captures} 次`
      : `当前未使用 GPU · ${host.dataset.gpuReason ?? host.dataset.gpuState}`;
    const rows = [root, ...root.querySelectorAll<HTMLElement>('[data-motion-id]')].map(element => {
      const row = document.createElement('li');
      const id = element.dataset.motionId!;
      const node = live?.getNode(id);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${id} → ${node ? `${node.type} · ${Math.round(node.layout.width)} × ${Math.round(node.layout.height)} CSS px` : '未绑定'}`;
      button.setAttribute('aria-label', `定位 ${id}`);
      button.setAttribute('aria-pressed', String(selected === element));
      button.addEventListener('click', () => locate(element, button));
      row.append(button);
      return row;
    });
    markers.replaceChildren(...rows);
  }

  panel.addEventListener('toggle', () => { stop(); clearSelection(); refresh(); }, { signal: events.signal });
  panel.querySelector('#inspect-refresh')!.addEventListener('click', refresh, { signal: events.signal });
  sample.addEventListener('click', () => {
    const current = handle();
    if (!current || host.dataset.gpuState !== 'ready') return;
    const start = current.stats.renders;
    sample.disabled = true;
    result.value = '测量中…';
    timer = window.setTimeout(() => {
      timer = undefined;
      result.value = host.dataset.gpuState === 'ready' && current === handle()
        ? `采样期间新增 ${current.stats.renders - start} 次绘制` : 'GPU 状态已变化，请重新测量';
      refresh();
    }, 1000);
  }, { signal: events.signal });
  return { refresh, destroy() { stop(); clearSelection(); outline.remove(); events.abort(); } };
}
