import { useEffect, useState } from 'react';
import { GPURegion } from '@gpu-ui/react';

/** Rendered unchanged on the server and during the first client render. */
export function RentalPreview() {
  const [days, setDays] = useState(1);
  const [interactive, setInteractive] = useState(false);
  useEffect(() => setInteractive(true), []);
  return <section>
    <a href="/react.html">← React 器材试用台</a>
    <h1>器材报价预览</h1>
    <p>报价随页面直接送达，交互就绪后可切换天数。</p>
    <GPURegion id="quote" firstPaint="dom">
      <article data-motion-id="camera" className="detail">
        <img data-motion-id="cover" src="/catalog/nikon-f3.webp" alt="Nikon F3 HP 胶片相机" />
        <div data-motion-id="description"><h2 data-motion-id="name">Nikon F3 HP</h2>
          <p data-motion-id="price">{`¥${80 * days} · ${days} 天`}</p>
        </div>
      </article>
    </GPURegion>
    <nav><button disabled={!interactive} onClick={() => setDays(days === 1 ? 3 : 1)}>切换租期</button></nav>
  </section>;
}
