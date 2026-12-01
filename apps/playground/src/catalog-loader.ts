import { products, type CatalogProduct, type CatalogDetail } from './catalog-data';

const detailPaths = new Map(products.map(({ id }) => [id, `/catalog/details/${id}.json`]));
const maxBytes = 8192;

async function readDetail(response: Response): Promise<unknown> {
  if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    await response.body?.cancel();
    throw new Error(`商品详情响应无效（HTTP ${response.status}）`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) throw new Error('商品详情超过大小限制');
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function loadProductDetail(product: CatalogProduct, signal: AbortSignal): Promise<CatalogDetail> {
  signal.throwIfAborted();
  const path = detailPaths.get(product.id);
  if (!path) throw new Error('未知商品');
  const response = await fetch(path, { signal, mode: 'same-origin', redirect: 'error' });
  const detail = await readDetail(response);
  signal.throwIfAborted();
  if (typeof detail !== 'object' || detail === null || !('id' in detail) || detail.id !== product.id ||
      !('description' in detail) || !Array.isArray(detail.description) ||
      detail.description.length < 1 || detail.description.length > 8 ||
      !detail.description.every(line => typeof line === 'string' && line.trim().length > 0 && line.length <= 160 && !/[\r\n]/.test(line))) {
    throw new Error('商品详情数据无效');
  }
  return { ...product, description: detail.description };
}
