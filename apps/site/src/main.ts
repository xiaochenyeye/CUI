import './reading-room.css';
import { isCuiEnabled, setCuiEnabled, subscribeCui } from 'cui-motion';
import { pageFromLocation, pageHref, setupDirectory } from './page-directory';
import { createPages } from './book-pages';
import { attachPageTear } from './tear-demo';
import { mountBook } from './book-turn';

const stage = document.querySelector<HTMLElement>('#stage')!;
const position = document.querySelector<HTMLElement>('#position')!;
const motionSwitch = document.querySelector<HTMLButtonElement>('#motion-policy')!;
function syncMotionSwitch() {
  const enabled = isCuiEnabled();
  motionSwitch.setAttribute('aria-checked', String(enabled));
  motionSwitch.querySelector('span')!.textContent = enabled ? '开' : '关';
}
motionSwitch.onclick = () => setCuiEnabled(!isCuiEnabled());
const unsubscribeMotion = subscribeCui(syncMotionSwitch);
syncMotionSwitch();
const pages = createPages();
const tearIndex = pages.findIndex(page => page.querySelector('.bp-tide-title'));
const tearLeaf = pages[tearIndex];
const tear = attachPageTear(tearLeaf, pages[tearIndex+2], pages[tearIndex+1], pages[tearIndex-1]);
// Keep the physical state when this reading tab is refreshed or revisited.
const tearStorageKey = 'cui.handbook.tide.damage.v1';
try {
  const restored = JSON.parse(sessionStorage.getItem(tearStorageKey) ?? '0');
  if (typeof restored === 'number') tear.seek(restored);
  else tear.restoreSnapshot(restored);
} catch { /* Storage is optional. */ }
function savePaperState() {
  try { sessionStorage.setItem(tearStorageKey, JSON.stringify(tear.snapshot())); } catch { /* Private reading mode. */ }
}
window.addEventListener('pagehide', savePaperState);
const tearButtons = [pages[tearIndex-1], tearLeaf].flatMap(page => Array.from(page.querySelectorAll<HTMLButtonElement>('[data-tear-play],[data-tear-reset]')));
for (const button of tearButtons) button.onclick = () => {
  // In single-page mode the controls on the facing instructions open the specimen first.
  if (stage.querySelector('.bt-stage')?.getAttribute('data-mode') === 'single' && stage.dataset.page !== String(tearIndex)) navigate(tearIndex, true);
  if (button.hasAttribute('data-tear-reset')) tear.reset(); else tear.play();
};

// A stack of ruled leaves rotating about a common axis, printed as a single ink plate.
function coverPlate() {
  const leaves = Array.from({ length: 42 }, (_, index) => {
    const t = index / 41;
    const angle = (-52 + t * 104) * Math.PI / 180;
    const points = [[-85,-41],[85,-41],[85,41],[-85,41]].map(([x,y]) => {
      const u = x * Math.cos(angle) - y * Math.sin(angle);
      const v = x * Math.sin(angle) + y * Math.cos(angle);
      return `${(155 + u).toFixed(2)},${(100 + v * .49 - 56 * t).toFixed(2)}`;
    });
    return `<polygon points="${points.join(' ')}"/>`;
  });
  return `<svg class="cover-plate" viewBox="35 0 240 155" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".64">${leaves.join('')}</svg>`;
}

pages[0].innerHTML = `<div class="cover-print">
  <div class="cover-series"><span>CUI PRESS</span><span>VOL. 01</span></div>
  <h1>CUI<span>动效手册</span></h1><div class="cover-en">A Field Guide to Interface Motion</div>
  ${coverPlate()}
  <div class="cover-colophon"><span>chiny 著</span><small>滚动或轻翻页角</small></div>
</div>`;
pages.at(-1)!.innerHTML = `<div class="cover-print back-print"><b>CUI</b><span>动效手册</span></div>`;

let selected = pageFromLocation(pages.length);
let routingReady = false;
const directory = setupDirectory(pages, index => navigate(index, true));
function navigate(index: number, push: boolean) {
  selected = index;
  const href = pageHref(index);
  if (location.hash !== href) history[push ? 'pushState' : 'replaceState'](null, '', href);
  book.seek(index);
}
function restoreLocation() { navigate(pageFromLocation(pages.length), false); }
function updatePosition(index: number) {
  const last = pages.length - 1;
  const folio = (n: number) => String(n).padStart(2, '0');
  const spread = stage.querySelector('.bt-stage')?.getAttribute('data-mode') === 'spread' && index > 0 && index + 1 < last;
  if (routingReady) {
    if (selected !== index && !(spread && selected === index + 1)) selected = index;
    if (location.hash !== pageHref(selected)) history.pushState(null, '', pageHref(selected));
    directory.mark(selected);
    document.title = `${pages[selected].dataset.pageTitle} · CUI 动效手册`;
  }
  const title = pages[selected].dataset.pageTitle ?? '';
  position.textContent = index === 0 ? '封面' : index === last ? '封底' : spread ? `${title} · ${folio(index)} — ${folio(index + 1)}` : `${title} · ${folio(index)}`;
  stage.dataset.page = String(index);
}
const book = mountBook(stage, pages, updatePosition);
routingReady = true;
restoreLocation();
window.addEventListener('hashchange', restoreLocation);
stage.addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLElement>('[data-page]');
  if (button && button !== stage && button.matches('button, a')) navigate(Number(button.dataset.page), true);
});
const rotationPrompt = document.querySelector<HTMLElement>('.rotate-notice')!;
function closeDirectoryOnRotation() {
  if (directory.dialog.open && rotationPrompt.getClientRects().length) directory.dialog.close();
}
window.addEventListener('resize', closeDirectoryOnRotation);
function arrowKeys(event: KeyboardEvent) {
  if (rotationPrompt.getClientRects().length || directory.dialog.open || event.altKey || event.metaKey || event.ctrlKey || (event.target as Element)?.closest('input,textarea,select,[role="tablist"],[contenteditable="true"]')) return;
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    book.go(event.key === 'Home' ? 0 : pages.length - 1);
    return;
  }
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    if (event.key === 'ArrowRight') book.next(); else book.prev();
  }
}
// Translate either wheel or trackpad deltas into one CUI turn per gesture.
// Ignore the inertial tail, but accept a deliberate reversal immediately.
let lastWheel = -Infinity, sum = 0, latched = false, direction = 0;
function turnWithWheel(event: WheelEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  if (!delta) return;
  event.preventDefault();
  const now = performance.now(), sign = Math.sign(delta);
  if (now - lastWheel > 190 || sign !== direction) { sum = 0; latched = false; }
  direction = sign; lastWheel = now;
  if (latched || stage.querySelector('.bt-stage')?.getAttribute('data-state') !== 'read') return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
  sum += Math.abs(delta) * unit;
  if (sum < 36) return;
  latched = true;
  if (sign > 0) book.next(); else book.prev();
}
const desk = stage.closest('main')!;
desk.addEventListener('wheel', turnWithWheel, {passive: false});
document.addEventListener('keydown', arrowKeys);
if (import.meta.hot) import.meta.hot.dispose(() => { unsubscribeMotion(); window.removeEventListener('resize', closeDirectoryOnRotation); window.removeEventListener('pagehide', savePaperState); window.removeEventListener('hashchange', restoreLocation); document.removeEventListener('keydown', arrowKeys); desk.removeEventListener('wheel', turnWithWheel); tear.destroy(); book.destroy(); });
