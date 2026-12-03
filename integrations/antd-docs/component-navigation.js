import { isCuiEnabled, onCuiDisabled, topMenuDestination } from './ink-navigation.js';
import { captureGlass } from './glass-surface.js';

const componentPath = path => /^\/components\/[a-z0-9-]+\/?$/.test(path);
const normalize = path => path.replace(/\/$/, '');
let generation = 0;
let cleanup = () => {};

const handoffKey = 'cui.docs.glass.handoff';
function begin(destination, transfer = false) {
  const token = ++generation;
  cleanup();
  if (!isCuiEnabled() || topMenuDestination(destination) || !componentPath(location.pathname) || !componentPath(destination)) return;
  const media = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  if (media.matches || document.hidden) return;
  const article = document.querySelector('main article');
  const heading = article?.querySelector('h1')?.textContent;
  if (!article || !heading) return;
  const box = article.getBoundingClientRect();
  const header = document.querySelector('header')?.getBoundingClientRect();
  const left = Math.max(0, box.left), top = Math.max(0, box.top, header?.bottom ?? 0);
  const right = Math.min(innerWidth, box.right), bottom = Math.min(innerHeight, box.bottom);
  if (right-left < 48 || bottom-top < 48) return;
  let glass;
  const rect = new DOMRect(left, top, right-left, bottom-top);
  try {
    glass = captureGlass(article, rect, null, transfer);
    if (transfer) {
      if (glass.bitmap && glass.bitmap.length < 250000) sessionStorage.setItem(handoffKey, JSON.stringify({
        destination: normalize(destination), at: Date.now(), rect: rect.toJSON(), bitmap: glass.bitmap,
      }));
      glass.destroy();
      return;
    }
  } catch { return; }
  let frame = 0;
  const listeners = new AbortController();
  const timer = setTimeout(stop, 1800);
  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    listeners.abort();
    glass.destroy();
    if (cleanup === stop) cleanup = () => {};
  }
  cleanup = stop;
  for (const type of ['resize','pagehide','wheel','touchmove']) window.addEventListener(type, stop, {signal:listeners.signal, passive:true});
  media.addEventListener('change', stop, {signal:listeners.signal});
  document.addEventListener('visibilitychange', stop, {signal:listeners.signal});
  // Keep Dumi in charge of links, history, focus and loading. Start once the new article is mounted.
  function ready() {
    if (cleanup !== stop || token !== generation || !isCuiEnabled()) return;
    const current = document.querySelector('main article h1')?.textContent;
    if (normalize(location.pathname) === normalize(destination) && current && current !== heading) {
      document.body.append(glass.element);
      glass.play();
    } else frame = requestAnimationFrame(ready);
  }
  frame = requestAnimationFrame(ready);
}

// Navigation API fires before Dumi commits the URL, including browser back and forward.
if (window.navigation) {
  navigation.addEventListener('navigate', event => {
    const url = new URL(event.destination.url);
    if (url.origin === location.origin && normalize(url.pathname) !== normalize(location.pathname)) begin(url.pathname, !event.destination.sameDocument);
  });
} else {
  document.addEventListener('click', event => {
    if (event.button || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.target && link.target !== '_self' || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin === location.origin && normalize(url.pathname) !== normalize(location.pathname)) begin(url.pathname);
  }, true);
}

onCuiDisabled(() => {
  generation++;
  cleanup();
  cleanup = () => {};
  try { sessionStorage.removeItem(handoffKey); } catch { /* Storage unavailable. */ }
});

async function restore() {
  const token = ++generation;
  try {
    const raw = sessionStorage.getItem(handoffKey);
    sessionStorage.removeItem(handoffKey);
    if (!isCuiEnabled() || !raw || raw.length > 260000 || matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches) return;
    const { bitmap, destination, at, rect } = JSON.parse(raw);
    if (destination !== normalize(location.pathname) || Date.now()-at > 5000 || !bitmap.startsWith('data:image/webp;base64,')) return;
    const image = new Image(); image.src = bitmap; await image.decode();
    if (token !== generation || !isCuiEnabled()) return;
    const article = document.querySelector('main article');
    if (!article || normalize(location.pathname) !== destination) return;
    const glass = captureGlass(article, new DOMRect(rect.x,rect.y,rect.width,rect.height), image);
    cleanup(); cleanup = glass.destroy; glass.play();
  } catch { /* Navigation succeeds with the native document. */ }
}
window.addEventListener('pageshow', event => { if (event.persisted) void restore(); });
void restore();
