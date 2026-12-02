# @gpu-ui/react

React 19 客户端适配器。先引入首帧样式，再把已标记的 JSX 视觉子树放入 `GPURegion`。状态、按钮事件和路由仍由 React 管理；编译器只负责支持范围内的视觉投影。

```tsx
import { GPURegion } from '@gpu-ui/react';
import '@gpu-ui/react/region.css';

<GPURegion id="quote" className="quote">
  <p data-motion-id="price">{`¥${price}`}</p>
</GPURegion>
```

使用受支持的 CSS（例如显式指定 Arial 常规字体）；不支持的表现会整块回退到 DOM。原生交互控件放在区域外。`regionRef` 可选，用于调用现有 Motion IR 播放/转场 API。保持 `id` 和 ref 稳定。组件卸载会取消初始化并释放运行资源。当前示例为客户端渲染，不代表已支持 SSR hydration、Portals、所有组件库或任意 CSS。
