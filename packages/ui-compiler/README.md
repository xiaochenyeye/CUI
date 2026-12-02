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

## 增量编译会话

`createCompileSession(root)` 将测量缓存与一个挂载根关联。首次调用 `session.compile()` 建立全量快照。仅修改纯文本后，传入直接受影响的文本元素，例如 `session.compile(new Set([price]))`。结构、样式、字体或窗口布局变化时，调用无参数的 `compile()` 进行全量编译。

会话每次检查当前结构、计算样式、预算和几何，复用验证通过的文字测量与相同的不可变 IR 节点。`session.stats` 给出最近一次编译的文字 Range 几何读取次数 `textRangesMeasured`、文字测量复用数 `reusedText` 和 IR 节点复用数 `reusedNodes`。`mountRegion` 根据浏览器的变更记录选择编译路径。全量 `compileRegion(root)` 提供一致性基准。
