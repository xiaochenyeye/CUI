import { mountRegion, beginEntityTransition } from '@gpu-ui/ui-compiler';
import type { RegionHandle } from '@gpu-ui/ui-compiler';
import { loadProductDetail } from './catalog-loader';
import { attachInspector } from './catalog-inspector';
import { products } from './catalog-data';
import { ProductCard, ProductDetail, marked } from './catalog-components';

type Product = (typeof products)[number];
const host = document.querySelector<HTMLElement>('#catalog-host')!;
const root = host.querySelector<HTMLElement>('[data-gpu-root]')!;
const actions = document.querySelector<HTMLElement>('#catalog-actions')!;
const search = document.querySelector<HTMLInputElement>('#catalog-search')!;
const category = document.querySelector<HTMLSelectElement>('#catalog-category')!;
const sort = document.querySelector<HTMLSelectElement>('#catalog-sort')!;
const count = document.querySelector<HTMLElement>('#catalog-count')!;
const back = document.querySelector<HTMLButtonElement>('#catalog-back')!;
const status = document.querySelector<HTMLElement>('#catalog-status')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let region: RegionHandle | undefined;
let selected: Product | undefined;
let returnScroll = 0;
let layoutFrame = 0;

const cards = new Map(products.map(product => [product.id, ProductCard(product)] as const));
let detailNode: HTMLElement | undefined;
const message = document.querySelector<HTMLElement>('#detail-message')!;
const retry = document.querySelector<HTMLButtonElement>('#detail-retry')!;
let pending: AbortController | undefined;
let lastProductId = '';
const routeId = () => new URL(location.href).searchParams.get('product');
function routeUrl(id?: string) {
  const url = new URL(location.href);
  if (id) url.searchParams.set('product', id);
  else url.searchParams.delete('product');
  return url;
}
const links = new Map<string, HTMLButtonElement>();
for (const product of products) {
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'card-link';
  link.setAttribute('aria-label', `查看${product.name}详情`);
  link.addEventListener('click', () => openProduct(product));
  links.set(product.id, link);
}

function results() {
  const query = search.value.trim().toLocaleLowerCase();
  const filtered = products.filter(item => (!category.value || item.category === category.value) &&
    `${item.name} ${item.category}`.toLocaleLowerCase().includes(query));
  if (sort.value === 'price-asc') filtered.sort((a, b) => a.price - b.price);
  if (sort.value === 'price-desc') filtered.sort((a, b) => b.price - a.price);
  return filtered;
}

function positionLinks() {
  const origin = actions.getBoundingClientRect();
  for (const [id, link] of links) {
    if (!link.isConnected) continue;
    const box = cards.get(id)!.getBoundingClientRect();
    Object.assign(link.style, { left: `${box.left - origin.left}px`, top: `${box.top - origin.top}px`,
      width: `${box.width}px`, height: `${box.height}px` });
  }
}

function renderView() {
  const listing = results();
  count.textContent = `${listing.length} 件器材`;
  actions.replaceChildren();
  back.hidden = !selected;
  root.className = selected ? 'catalog-detail' : 'catalog-grid';
  if (selected) {
    root.replaceChildren(detailNode!);
  } else {
    root.replaceChildren(...listing.map(p => cards.get(p.id)!));
    if (!listing.length) root.append(marked('p', 'empty', 'catalog-empty', '没有匹配的器材，请调整搜索或分类。'));
    actions.append(...listing.map(p => links.get(p.id)!));
    positionLinks();
  }
  host.dataset.view = selected ? 'detail' : 'list';
  host.dataset.product = selected?.id ?? '';
}

function announce(text: string, canRetry = false) {
  message.textContent = text;
  message.hidden = !text;
  retry.hidden = !canRetry;
}

function saveFilters() {
  history.replaceState({ ...history.state, query: search.value, category: category.value, sort: sort.value }, '');
}

function openProduct(product: Product) {
  if (!routeId()) {
    returnScroll = window.scrollY;
    saveFilters();
    history.replaceState({ ...history.state, scroll: returnScroll }, '');
    history.pushState({ ...history.state, fromList: true }, '', routeUrl(product.id));
  } else {
    history.replaceState(history.state, '', routeUrl(product.id));
  }
  void resolveRoute(true);
}

function goBack() {
  if (!routeId()) return;
  pending?.abort();
  if (history.state?.fromList) history.back();
  else {
    history.replaceState(history.state, '', routeUrl());
    void resolveRoute(true);
  }
}

async function resolveRoute(animate: boolean) {
  pending?.abort();
  pending = undefined;
  const id = routeId();
  const live = animate && region && host.dataset.gpuState === 'ready' ? region : undefined;
  const duration = reduced.matches ? 0 : 580;
  const entity = id ?? selected?.id ?? lastProductId;
  const tx = live && entity ? beginEntityTransition(live, root, entity) : undefined;
  const commit = (change: () => void) => tx ? tx.commit(change, duration) : change();
  if (!id) {
    announce('');
    commit(() => { selected = undefined; detailNode = undefined; renderView(); });
    window.scrollTo({ top: history.state?.scroll ?? returnScroll, behavior: 'instant' });
    const trigger = links.get(entity);
    (trigger?.isConnected ? trigger : search).focus({ preventScroll: true });
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(positionLinks);
    return;
  }
  back.hidden = false;
  const product = products.find(item => item.id === id);
  if (!product) { tx?.cancel(); announce('未找到这件器材，请返回目录。'); return; }
  lastProductId = id;
  const controller = new AbortController();
  pending = controller;
  announce('正在加载 ' + product.name + '…');
  controller.signal.addEventListener('abort', () => tx?.cancel(), { once: true });
  const timeout = window.setTimeout(() => {
    if (pending !== controller) return;
    controller.abort();
    pending = undefined;
    announce('加载超时。可以重试或返回目录。', true);
  }, 8000);
  try {
    const detail = await loadProductDetail(product, controller.signal);
    const node = ProductDetail(detail);
    await Promise.all([...node.querySelectorAll('img')].map(image => image.decode()));
    if (controller.signal.aborted || pending !== controller || routeId() !== id) return;
    commit(() => { selected = product; detailNode = node; renderView(); });
    announce('');
    back.focus({ preventScroll: true });
    if (root.getBoundingClientRect().top < 0) back.scrollIntoView({ block: 'start' });
  } catch {
    tx?.cancel();
    if (pending === controller && routeId() === id) announce('详情暂时无法加载。可以重试或返回目录。', true);
  } finally {
    clearTimeout(timeout);
    if (pending === controller) {
      if (controller.signal.aborted && routeId() === id) announce('加载已中止。可以重试或返回目录。', true);
      pending = undefined;
    }
  }
}

function filterList() {
  saveFilters();
  if (!selected) renderView();
  else count.textContent = `${results().length} 件器材`;
}
search.addEventListener('input', filterList);
category.addEventListener('change', filterList);
sort.addEventListener('change', filterList);
back.addEventListener('click', goBack);
retry.addEventListener('click', () => void resolveRoute(false));
window.addEventListener('popstate', () => void resolveRoute(true));
document.addEventListener('keydown', event => { if (event.key === 'Escape' && routeId()) goBack(); });
const resize = new ResizeObserver(positionLinks);
resize.observe(root);
search.value = history.state?.query ?? '';
category.value = history.state?.category ?? '';
sort.value = history.state?.sort ?? 'featured';
returnScroll = history.state?.scroll ?? 0;
renderView();
const inspector = attachInspector(host, root, () => region);
const diagnostics = new MutationObserver(() => {
  inspector.refresh();
  status.textContent = host.dataset.gpuState === 'ready' ? 'GPU 场景已就绪' : `DOM 显示 · ${host.dataset.gpuReason ?? '准备中'}`;
});
diagnostics.observe(host, { attributes: true, attributeFilter: ['data-gpu-state', 'data-gpu-reason'] });
try {
  if (host.dataset.gpuState === 'pending') region = await mountRegion(host);
} catch (error) { status.textContent = `DOM 显示 · ${error instanceof Error ? error.message : String(error)}`; }
inspector.refresh();
if (routeId() && !pending && !selected) void resolveRoute(false);
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  cancelAnimationFrame(layoutFrame);
  pending?.abort();
  inspector.destroy();
  diagnostics.disconnect();
  resize.disconnect();
  region?.destroy();
}, { once: true });
