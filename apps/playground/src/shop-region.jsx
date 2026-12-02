import React, { createContext, useContext } from 'react';
import { GPURegion } from '@gpu-ui/react';

export const Integration = createContext(null);

// Only this boundary knows about the renderer. Product actions and store stay upstream.
export function ProductRegion({ children }) {
  const { native, shadow, report, generation } = useContext(Integration);
  const className = `product-region${shadow ? ' original-shadow' : ''}`;
  if (native) return <div className={className}>{children}</div>;
  return <GPURegion key={generation} id="product" className={className} firstPaint="dom" onFallback={report}>{children}</GPURegion>;
}
