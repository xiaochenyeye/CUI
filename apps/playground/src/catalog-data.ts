export interface CatalogProduct {
  readonly id: string;
  readonly name: string;
  readonly category: '相机' | '镜头' | '配件';
  readonly price: number;
  readonly image: string;
  readonly description: readonly string[];
}

export const products: readonly CatalogProduct[] = [
  { id: 'nikon-f3', name: 'Nikon F3 HP', category: '相机', price: 3280, image: '/catalog/nikon-f3.webp',
    description: ['35mm 胶片单反 · Nikon F 卡口', '高眼点取景器，佩戴眼镜也能观察画面。', '图示为机身，镜头需另外搭配。'] },
  { id: 'helios', name: 'Helios 44-2', category: '镜头', price: 680, image: '/catalog/helios.webp',
    description: ['58mm 定焦 · 最大光圈 f/2', '手动对焦环配合预设光圈环调节曝光。', '大光圈下的旋转焦外是其代表特征。'] },
  { id: 'sekonic', name: 'Sekonic L-208', category: '配件', price: 790, image: '/catalog/sekonic.webp',
    description: ['Twinmate 指针式测光表', '通过表盘直接读取光圈与快门组合。', '移动受光罩可切换入射光与反射光测量。'] },
  { id: 'rolleiflex', name: 'Rolleiflex 2.8F', category: '相机', price: 12800, image: '/catalog/rolleiflex.webp',
    description: ['120 胶卷 · 6 × 6 方画幅', '上下双镜头分别负责取景与成像。', '腰平取景器适合放慢节奏构图。'] },
  { id: 'nikkor', name: 'Nikkor-S Auto 50mm', category: '镜头', price: 1180, image: '/catalog/nikkor.webp',
    description: ['50mm 标准定焦 · 最大光圈 f/1.4', '金属镜身配有独立对焦环与光圈环。', '前组刻有 NIKKOR-S Auto 镜头标识。'] },
  { id: 'speedlight', name: 'Nikon Speedlight SB-600', category: '配件', price: 580, image: '/catalog/speedlight.webp',
    description: ['热靴闪光灯 · 四节 AA 电池供电', '可转动灯头，用墙面或天花板反射补光。', '内置广角扩散片可扩大照明范围。'] },
];
