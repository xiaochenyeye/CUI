# React 选区编译器 v1 · 工作区试用契约

**验收范围**：React 19 在已有页面中选择视觉子树，浏览器负责布局，GPU 绘制下表支持的表现。遇到已识别的不支持项，整块恢复原 React DOM，调用方收到可处理的原因。此版本不宣称可以无损接管任意网页，也不改变页面业务逻辑。

## 最短接入路径

1. 在本工作区的应用中声明 `@gpu-ui/react: workspace:*`，引入 `@gpu-ui/react/region.css`。这些包是 workspace 私有包，尚未发布到公共 npm。
2. 用 `GPURegion` 包住一个视觉区域，给其中每个 HTML 元素加作用域内唯一的 `data-motion-id`。组件自己透传标记或在它的真实 DOM 根上添加标记。区域保持正尺寸；输入、焦点与原生按钮留在外面。
3. 让父组件通过 `onFallback` 接收诊断。回退后 React 状态仍可更新。改正原因后显式重新挂载 **GPURegion 边界**（改变边界的 React key 即可）；不要清空业务 store。默认 GPU-first；需要无脚本可读的服务端 HTML 时显式选 `firstPaint="dom"` 并随 HTML 发送所需样式。

```tsx
import { GPURegion } from '@gpu-ui/react';
import '@gpu-ui/react/region.css';

<GPURegion id="summary" className="product-region" onFallback={report => {
  console.warn(report.code, report.nodeId, report.property, report.message);
}}>
  <div data-motion-id="price">{`¥${price}`}</div>
</GPURegion>
```

为该区域使用支持的字体/CSS，例如 `.product-region { font: 16px Arial, sans-serif; }`。要在 CI 或编辑器中只检查编译结果而不创建画布，使用 `@gpu-ui/ui-compiler/compile` 的 `compileRegion(root)`。需要先挂载 DOM 并加载图片；这不是仅凭 JSX 源码的构建期转换。

## v1 支持矩阵（Chromium 桌面与模拟移动视口）

| 项目 | 承诺范围 | 拒绝 / 边界 | 主要验收 |
|---|---|---|---|
| 结构与布局 | 带唯一标记的容器、文字、图片；读取浏览器排好的块、行、flex、grid 等盒子，父局部 CSS 像素 | 节点缺标记、重复、无有效几何、未知标签及混合文字和子元素拒绝；不是 CSS 排版引擎 | [编译入口](../tests/compiler-core.spec.ts) |
| 表面 | 不透明 RGB 或透明背景、统一圆角、四边同宽同色不透明实线 | 阴影、渐变、非统一边框及圆角、滤镜、生成的伪元素内容拒绝 | [裁剪与边框像素](../tests/compiler-clipping.spec.ts) |
| 裁剪 | 矩形容器两个轴均为 hidden；支持嵌套与圆角，边框内缘裁剪 | 单轴裁剪、滚动条、复杂路径拒绝 | [GPU/DOM 对照](../tests/compiler-clipping.spec.ts) |
| 文字 | 常规 Arial、从左到右、单行或单一文本节点组成的自然折行段落；行位置取自 DOM | 富文本混排、自定义字体、非正常字重、双向复杂行不在承诺内。GPU 抗锯齿与原生字形有像素误差 | [行框](../tests/text-lines.spec.ts) · [清晰度](../tests/catalog-clarity.spec.ts) |
| 图片 | 已加载同源 HTTP(S) 图片、fill/cover/contain、像素或百分比焦点定位 | 跨源/嵌入图片、未加载资源、未知 fit、非零图片 padding 拒绝 | [图片像素](../tests/image-fit.spec.ts) |
| 更新与动画 | React state 更新；区内稳定 ID 和共享元素绑定；运行时按需绘制；支持 DOM 回退和显式重挂载 | 外部样式表变化等未自动观察的变更须 `regionRef.current?.invalidate()`；GPU 不是任意 DOM 事件系统 | [React 生命周期](../tests/react-region.spec.ts) · [购物车验收](../tests/react-v1.spec.ts) |
| SSR、性能与资源 | 支持经验证的静态预渲染 / hydration；尺寸、节点、纹理、文本预算；独立全量 IR 作增量基准 | 不含流式 SSR、Portal 自动绑定、跨浏览器/真机性能保证；新 CSS 属性并未全部枚举，超出矩阵应先验收或保留 DOM | [预渲染](../tests/hydration.spec.ts) · [测量口径](compiler-v1-performance.md) |

## 接入与回退验收

启动 `pnpm dev`，打开 `/shop.html`。对照版 `/shop.html?renderer=dom` 使用相同组件和业务逻辑。它基于 [Redux v4.2.1 的 Shopping Cart](https://github.com/reduxjs/redux/tree/v4.2.1/examples/shopping-cart/src)，[源文件和改动清单](../apps/playground/src/vendor/redux-shop/README.md)已保留。

在 GPU 版中加购，再点击「启用不支持的阴影」：报告应包含 `UNSUPPORTED_CSS`、`product`、`box-shadow`，原节点显示、画布移除、库存和总额保留。继续加购、点击「恢复支持样式并重试」，再结算。额外的验收控件属于宿主，不进入编译器。每个 `GPURegion` 单独拥有渲染资源，长列表优先划定较大的非交互区域，而不是每行新建一个 WebGL 上下文。

## 发布门槛与限制

运行 `pnpm build`、`pnpm test`、`pnpm test:e2e`。验收以固定输入的 IR、原生 DOM 像素容差、诊断字段、状态和事件结果为准。不把宿主无法执行任何 JavaScript 的纯 CSR 页面、浏览器进程崩溃或任意第三方组件的样式都能识别，作为该试用版的承诺。
