# 选区编译器 v1 支持矩阵

浏览器先排版，编译器将已挂载的 HTML 子树同步转换为 Scene IR。要接入 React 19，按 [GPURegion 接入示例](../packages/react/README.md) 引入组件与首帧样式。要单独检查 IR 或诊断，使用 [compileRegion(root)](../packages/ui-compiler/README.md)。

| 输入 | 支持范围 | 常见拒绝条件 |
| --- | --- | --- |
| HTML 与布局 | 根为矩形容器。允许 `article`、`section`、`main`、`aside`、`header`、`footer`、`div`、`span`、`p`、`h1`–`h6`、`img`。每个元素需要区域内唯一的 `data-motion-id` 和正尺寸。块、行、flex、grid 等盒子的位置取自浏览器布局。 | 未知标签、重复标记、同一元素混排文字与子元素、交互控件、分片盒子 |
| 容器表面 | 透明或不透明 RGB 背景、统一像素圆角、四边同宽同色的不透明实线。两个轴都为 `overflow: hidden` 时，按边框内缘裁剪后代，支持嵌套。 | 阴影、渐变、滤镜、生成的伪元素内容、单轴裁剪、滚动条、复杂路径 |
| 文字 | 首选字体 Arial，常规字重、从左到右。单行文字按 Range 测量。自然折行需要块级元素、`white-space: normal` 和单个文本节点。 | 自定义首选字体、非正常字重、富文本混排。文字叶节点的背景、边框和裁剪需要移到包裹容器上。 |
| 图片 | 已加载的同源 HTTP(S) 图片，支持 `object-fit: fill / cover / contain` 及简单的关键字、百分比或像素位置。 | 跨源或嵌入图片、未加载资源、非零图片 padding、未知 fit 或复杂位置表达式 |

[采集规则与预算](../packages/ui-compiler/src/capture.ts) · [图片定位](../packages/ui-compiler/src/image-fit.ts) · [裁剪与边框像素测试](../tests/compiler-clipping.spec.ts)

## 更新与回退

React 保留业务状态和交互控件，GPU 区域展示状态更新后的视觉子树。遇到已识别的编译或渲染失败，区域移除画布、显示原 DOM，并通过 `onFallback(report)` 报告原因。外部样式表等未自动观察的变化应调用 `regionRef.current?.invalidate()`。修正回退原因后，改变 `GPURegion` 的 React key 以重新挂载边界。需要脚本到达前即可阅读的静态 HTML 时，使用 `firstPaint="dom"` 并随 HTML 加载首帧样式。[React 适配器](../packages/react/README.md) · [运行时挂载与清理](../packages/ui-compiler/src/index.ts)

## 验证

在仓库根目录运行 `pnpm build`、`pnpm test`、`pnpm test:e2e`。Chromium 核心用例检查独立入口的 IR、诊断及缓存失效。订单清单用例在同一 DOM 上逐步比较全量与增量结果。超出矩阵的 CSS 需要对实际页面另做像素验证。[核心用例](../tests/compiler-core.spec.ts) · [订单清单测量](compiler-v1-performance.md)
