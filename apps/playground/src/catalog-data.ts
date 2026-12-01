export interface CatalogProduct {
  readonly id: string;
  readonly name: string;
  readonly category: '相机' | '镜头' | '配件';
  readonly price: number;
  readonly image: string;
}

export interface CatalogDetail extends CatalogProduct {
  readonly description: readonly string[];
}

export const products: readonly CatalogProduct[] = [
  { id: 'nikon-f3', name: 'Nikon F3 HP', category: '相机', price: 3280, image: '/catalog/nikon-f3.webp' },
  { id: 'helios', name: 'Helios 44-2', category: '镜头', price: 680, image: '/catalog/helios.webp' },
  { id: 'sekonic', name: 'Sekonic L-208', category: '配件', price: 790, image: '/catalog/sekonic.webp' },
  { id: 'rolleiflex', name: 'Rolleiflex 2.8F', category: '相机', price: 12800, image: '/catalog/rolleiflex.webp' },
  { id: 'nikkor', name: 'Nikkor-S Auto 50mm', category: '镜头', price: 1180, image: '/catalog/nikkor.webp' },
  { id: 'speedlight', name: 'Nikon Speedlight SB-600', category: '配件', price: 580, image: '/catalog/speedlight.webp' },
];
