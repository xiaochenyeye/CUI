import type { CatalogDetail, CatalogProduct } from './catalog-data';

export function marked<K extends keyof HTMLElementTagNameMap>(tag: K, id: string, className: string, text?: string) {
  const element = document.createElement(tag);
  element.dataset.motionId = id;
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0, minimumFractionDigits: 0 });

function productSurface(product: CatalogProduct, view: 'card' | 'detail') {
  const prefix = `${view}/${product.id}`;
  const surface = marked('article', prefix, `product-${view}`);
  surface.dataset.motionEntity = product.id;
  surface.dataset.motionShared = 'surface';
  const image = marked('img', `${prefix}/photo`, 'product-image');
  image.dataset.motionShared = 'cover';
  image.src = product.image;
  image.alt = product.name;
  image.width = 800;
  image.height = 560;
  surface.append(image);
  for (const [part, value] of [['title', product.name], ['price', money.format(product.price)], ['category', product.category]] as const) {
    const element = marked(part === 'title' ? 'h2' : 'p', `${prefix}/${part}`, `product-${part}`, value);
    element.dataset.motionShared = part;
    surface.append(element);
  }
  return surface;
}

export function ProductCard(product: CatalogProduct) {
  return productSurface(product, 'card');
}

export function ProductDetail(product: CatalogDetail) {
  const surface = productSurface(product, 'detail');
  const copy = marked('div', `detail/${product.id}/copy`, 'detail-copy');
  copy.dataset.motionEnter = '';
  copy.append(marked('p', `detail/${product.id}/description`, 'description', product.description.join(' ')));
  const swatch = marked('div', `detail/${product.id}/border`, 'detail-border-sample');
  swatch.setAttribute('aria-hidden', 'true');
  copy.append(swatch);
  surface.append(copy);
  return surface;
}
