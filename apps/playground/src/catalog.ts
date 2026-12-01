import { mountRegion, transitionEntity } from '@gpu-ui/ui-compiler';
import type { RegionHandle } from '@gpu-ui/ui-compiler';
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
const details = new Map(products.map(product => [product.id, ProductDetail(product)] as const));
const links = new Map<string, HTMLButtonElement>();
for (const product of products) {
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'card-link';
  link.setAttribute('aria-label', `查看${product.name}详情`);
  link.addEventListener('click', () => navigate(product));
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
    root.replaceChildren(details.get(selected.id)!);
  } else {
    root.replaceChildren(...listing.map(p => cards.get(p.id)!));
    if (!listing.length) root.append(marked('p', 'empty', 'catalog-empty', '没有匹配的器材，请调整搜索或分类。'));
    actions.append(...listing.map(p => links.get(p.id)!));
    positionLinks();
  }
  host.dataset.view = selected ? 'detail' : 'list';
  host.dataset.product = selected?.id ?? '';
}

function navigate(to?: Product) {
  if (selected === to) return;
  const source = selected ?? to!;
  if (!selected) returnScroll = window.scrollY;
  const commit = () => {
    selected = to;
    renderView();
  };
  if (region && host.dataset.gpuState === 'ready') {
    transitionEntity(region, root, source.id, commit, reduced.matches ? 0 : 580);
  } else {
    commit();
  }
  cancelAnimationFrame(layoutFrame);
  if (to) {
    back.focus({ preventScroll: true });
    if (root.getBoundingClientRect().top < 0) back.scrollIntoView({ block: 'start' });
  } else {
    window.scrollTo({ top: returnScroll, behavior: 'instant' });
    const trigger = links.get(source.id);
    (trigger?.isConnected ? trigger : search).focus({ preventScroll: true });
    layoutFrame = requestAnimationFrame(positionLinks);
  }
}

function filterList() {
  if (!selected) renderView();
  else count.textContent = `${results().length} 件器材`;
}
search.addEventListener('input', filterList);
category.addEventListener('change', filterList);
sort.addEventListener('change', filterList);
back.addEventListener('click', () => navigate());
document.addEventListener('keydown', event => { if (event.key === 'Escape' && selected) navigate(); });
const resize = new ResizeObserver(positionLinks);
resize.observe(root);
renderView();
const diagnostics = new MutationObserver(() => {
  status.textContent = host.dataset.gpuState === 'ready' ? 'GPU 场景已就绪' : `DOM 显示 · ${host.dataset.gpuReason ?? '准备中'}`;
});
diagnostics.observe(host, { attributes: true, attributeFilter: ['data-gpu-state', 'data-gpu-reason'] });
try {
  if (host.dataset.gpuState === 'pending') region = await mountRegion(host);
} catch (error) { status.textContent = `DOM 显示 · ${error instanceof Error ? error.message : String(error)}`; }
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  cancelAnimationFrame(layoutFrame);
  diagnostics.disconnect();
  resize.disconnect();
  region?.destroy();
}, { once: true });
