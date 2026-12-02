# UI 编译器与 Scene IR v1

`@gpu-ui/ui-compiler/compile` 提供独立编译入口。调用方传入已挂载的 HTMLElement，编译器同步读取当前浏览器的计算样式和布局。图片需要提前加载。输入相同且布局、样式和资源状态相同时，结果可重复。

```ts
import { compileRegion } from '@gpu-ui/ui-compiler/compile';

const result = compileRegion(root);
if (result.ok) {
  console.log(JSON.stringify(result.ir));
} else {
  const { code, nodeId, property, message } = result.diagnostics[0];
  console.warn(code, nodeId, property, message);
}
```

## 输出契约

`schemaVersion` 当前为 `1.0`。`rootId` 指向 `nodes` 的首个节点。节点按 DOM 前序排列，同层顺序用于支持范围内的绘制。根的 `parentId` 为 `null`，其余节点引用此前出现的父节点。`x`、`y` 是相对父节点的 CSS 像素坐标，根原点为 `(0, 0)`。

`rect` 保存尺寸、统一圆角、颜色和透明度。颜色使用 RGB 整数，透明背景用 `fill = -1`。`text` 保存文字、字号和颜色，`lines` 可记录相对文字边界的浏览器行框。`image` 保存已加载的同源资源地址，`imageFrame` 指定图片在元素框内的位置和尺寸。可选的 `markers` 保存当前元素自身声明的 `entity`、`shared` 和 `enter`。整个 IR 可序列化，节点和嵌套测量值均为只读快照。

## 诊断

一次编译遇到首个已知错误即返回 `ok: false`。`diagnostics[0]` 包含稳定的分类码、可定位时的 `nodeId`、解释原因的 `message`，以及适用时的 `property`。分类码包括 `UNSUPPORTED_CSS`、`INVALID_MARKUP`、`INVALID_RESOURCE`、`INVALID_LAYOUT` 和 `BUDGET_EXCEEDED`。调用方可以依据分类决定如何提示或回退。意外的程序异常继续抛出，便于发现实现缺陷。

运行时 `mountRegion` 使用同一入口编译，并将成功结果交给 Scene 投影层。Scene IR 描述当前视觉快照，Motion IR 描述动画轨道与时间。v1 目前是包内协议，后续增量编译可使用此全量结果作为一致性基准。
