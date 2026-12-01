import { parallel, tween } from '@gpu-ui/animation';
import type { MotionDocument, MotionProperty } from '@gpu-ui/motion-ir';

const host = document.querySelector<HTMLElement>('[data-ui-host]')!;
const status = document.querySelector<HTMLElement>('#status')!;
const price = host.querySelector<HTMLElement>('[data-motion-id="price"]')!;
const priceButton = document.querySelector<HTMLButtonElement>('#price-button')!;
const motionButton = document.querySelector<HTMLButtonElement>('#motion-button')!;
const sizeButton = document.querySelector<HTMLButtonElement>('#size-button')!;

type RegionHandle = Awaited<ReturnType<typeof import('@gpu-ui/ui-compiler')['mountRegion']>>;
declare global { interface Window { compilerDemo?: RegionHandle } }

function updateStatus() {
  const state = host.dataset.gpuState;
  if (state === 'ready') status.textContent = 'GPU 画布已就绪。';
  if (state === 'fallback') status.textContent = `当前显示原始 DOM。${host.dataset.gpuReason ?? ''}`;
  motionButton.disabled = state !== 'ready' || !window.compilerDemo;
}

const observer = new MutationObserver(updateStatus);
observer.observe(host, { attributes: true, attributeFilter: ['data-gpu-state', 'data-gpu-reason'] });
priceButton.disabled = sizeButton.disabled = false;
priceButton.addEventListener('click', () => {
  price.textContent = price.textContent === '¥128.00' ? '¥96.00' : '¥128.00';
});
motionButton.addEventListener('click', () => {
  contentMotion?.finish();
  transition?.finish();
  window.compilerDemo?.play(tween({
    id: 'priceFade', target: { type: 'componentId', value: 'price' },
    property: 'opacity', from: 0, to: 1,
    duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240,
    easing: { type: 'preset', name: 'easeOut' },
  }));
});
sizeButton.addEventListener('click', () => {
  sizeButton.setAttribute('aria-pressed', String(host.classList.toggle('compact')));
});

const preview = host.closest<HTMLElement>('.preview')!;
const product = host.querySelector<HTMLElement>('[data-motion-id="product"]')!;
const openButton = document.querySelector<HTMLButtonElement>('#open-product')!;
const closeButton = document.querySelector<HTMLButtonElement>('#close-product')!;
const detail = document.querySelector<HTMLTemplateElement>('#detail-content')!;
let transition: Animation | undefined;
let contentMotion: ReturnType<RegionHandle['play']> | undefined;
let expanded = false;

function showDetail(next: boolean) {
  if (expanded === next) return;
  const visual = host.querySelector('canvas') ?? product;
  const before = visual.getBoundingClientRect();
  const oldLayout = host.getBoundingClientRect();
  const region = window.compilerDemo;
  const shared = ['image', 'title', 'price'].flatMap(id => {
    const node = region?.getNode(id);
    if (!node) return [];
    return [{ id, x: node.layout.x + node.transform.x, y: node.layout.y + node.transform.y,
      width: node.layout.width * node.transform.scaleX, height: node.layout.height * node.transform.scaleY }];
  });
  transition?.cancel();
  expanded = next;
  preview.classList.toggle('expanded', next);
  if (next) product.append(detail.content.cloneNode(true));
  else product.querySelector('[data-motion-id="details"]')?.remove();
  openButton.hidden = next;
  openButton.setAttribute('aria-expanded', String(next));
  closeButton.hidden = !next;
  (next ? closeButton : openButton).focus({ preventScroll: true });
  const after = host.getBoundingClientRect();
  contentMotion?.cancel();
  region?.flushLayout();
  if (region && host.dataset.gpuState === 'ready' && after.width && after.height) {
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : next ? 560 : 410;
    // Animate the rendered layer. The DOM stays at its destination for compiler measurements.
    const transform = `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / after.width}, ${before.height / after.height})`;
    if (visual instanceof HTMLCanvasElement) {
      transition = visual.animate([{ transformOrigin: '0 0', transform }, { transformOrigin: '0 0', transform: 'none' }], {
        duration, easing: 'cubic-bezier(.2,.85,.25,1)',
      });
    }
    const tracks: MotionDocument[] = [];
    function track(id: string, property: MotionProperty, from: number, to: number) {
      tracks.push(tween({ id: `${id}-${property}`, target: { type: 'componentId', value: id },
        property, from, to, duration, easing: { type: 'preset', name: 'easeOut' } }));
    }
    // Convert the previous visible child bounds into the destination canvas's local units.
    const ratioX = after.width / oldLayout.width;
    const ratioY = after.height / oldLayout.height;
    for (const previous of shared) {
      const node = region.getNode(previous.id);
      if (!node || !node.layout.width || !node.layout.height) continue;
      track(previous.id, 'transform.x', previous.x * ratioX - node.layout.x, 0);
      track(previous.id, 'transform.y', previous.y * ratioY - node.layout.y, 0);
      track(previous.id, 'transform.scaleX', previous.width * ratioX / node.layout.width, 1);
      track(previous.id, 'transform.scaleY', previous.height * ratioY / node.layout.height, 1);
    }
    if (next) track('details', 'opacity', 0, 1);
    contentMotion = region.play(parallel(tracks, { id: 'product-layout-transition' }));
  }
}
openButton.disabled = false;
openButton.addEventListener('click', () => showDetail(true));
closeButton.addEventListener('click', () => showDetail(false));
document.addEventListener('keydown', event => { if (event.key === 'Escape') showDetail(false); });

async function start() {
  try {
    const { mountRegion } = await import('@gpu-ui/ui-compiler');
    if (host.dataset.gpuState !== 'pending') return;
    host.dispatchEvent(new Event('compiler-mount-start'));
    window.compilerDemo = await mountRegion(host);
  } catch (error) {
    if (host.dataset.gpuState !== 'fallback') {
      host.dataset.gpuReason = error instanceof Error ? error.message : String(error);
      host.dataset.gpuState = 'fallback';
    }
  }
  updateStatus();
}
void start();

export {};
