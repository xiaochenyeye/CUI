import { tween } from '@gpu-ui/animation';

const host = document.querySelector<HTMLElement>('[data-ui-host]')!;
const status = document.querySelector<HTMLElement>('#status')!;
const price = host.querySelector<HTMLElement>('[data-motion-id="price"]')!;
const priceButton = document.querySelector<HTMLButtonElement>('#price-button')!;
const motionButton = document.querySelector<HTMLButtonElement>('#motion-button')!;
const sizeButton = document.querySelector<HTMLButtonElement>('#size-button')!;
const duplicateButton = document.querySelector<HTMLButtonElement>('#duplicate-button')!;

type RegionHandle = Awaited<ReturnType<typeof import('@gpu-ui/ui-compiler')['mountRegion']>>;
declare global { interface Window { compilerDemo?: RegionHandle } }

function updateStatus() {
  const state = host.dataset.gpuState;
  if (state === 'ready') status.textContent = 'GPU 画布已就绪。';
  if (state === 'fallback') status.textContent = `当前显示原始 DOM。${host.dataset.gpuReason ?? ''}`;
  motionButton.disabled = state !== 'ready' || !window.compilerDemo;
  duplicateButton.disabled = state !== 'ready';
}

const observer = new MutationObserver(updateStatus);
observer.observe(host, { attributes: true, attributeFilter: ['data-gpu-state', 'data-gpu-reason'] });
priceButton.disabled = sizeButton.disabled = false;
priceButton.addEventListener('click', () => {
  price.textContent = price.textContent === '¥128.00' ? '¥96.00' : '¥128.00';
});
motionButton.addEventListener('click', () => {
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
duplicateButton.addEventListener('click', () => { price.dataset.motionId = 'title'; });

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
