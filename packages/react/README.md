# @gpu-ui/react

[v1 接入指南、支持矩阵与实际购物车验收](../../docs/compiler-v1.md)。使用 `onFallback(report)` 接收原因（`code`、`nodeId`、可选 `property` 和 `message`）；回调时原 DOM 已可见，失败的画布已移除。单个区域主动卸载不算回退。

React 19 客户端适配器。先引入首帧样式，再把已标记的 JSX 视觉子树放入 `GPURegion`。状态、按钮事件和路由仍由 React 管理；编译器只负责支持范围内的视觉投影。

```tsx
import { GPURegion } from '@gpu-ui/react';
import '@gpu-ui/react/region.css';

<GPURegion id="quote" className="quote">
  <p data-motion-id="price">{`¥${price}`}</p>
</GPURegion>
```

使用受支持的 CSS（例如显式指定 Arial 常规字体）；不支持的表现会整块回退到 DOM。原生交互控件放在区域外。`regionRef` 可选，用于调用现有 Motion IR 播放/转场 API。保持 `id` 和 ref 稳定。组件卸载会取消初始化并释放运行资源。默认 `firstPaint="gpu"` 延续 GPU 首帧策略。需要预渲染时可显式选择 `firstPaint="dom"`，让 HTML 内容在脚本抵达前可读，GPU 成功提交首帧时再切换视觉。服务端与客户端应使用相同的组件与初始状态，且首帧样式需随 HTML 加载。示例 `/hydration.html` 在开发时按请求渲染，在生产构建时预生成静态 HTML；尚不覆盖流式 SSR、React Server Components 或 Portal。
