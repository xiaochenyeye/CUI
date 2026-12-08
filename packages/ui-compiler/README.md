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

输入元素、字体与图片的范围见[选区支持矩阵](../../docs/compiler-v1.md)。采集预算为 256 个元素、24 层（根为第 1 层）、2,048 个 DOM 节点和 16,384 个 UTF-16 文本码元。空白与注释也占用 DOM 节点预算。[采集实现](src/capture.ts)

## 输出契约

`schemaVersion` 当前为 `1.0`。`rootId` 指向 `nodes` 的首个节点。节点按 DOM 前序排列，同层顺序用于支持范围内的绘制。根的 `parentId` 为 `null`，其余节点引用此前出现的父节点。`x`、`y` 是相对父节点的 CSS 像素坐标，根原点为 `(0, 0)`。

`rect` 保存尺寸、统一圆角、颜色和透明度。颜色使用 RGB 整数，透明背景用 `fill = -1`。`text` 保存文字、字号和颜色，`lines` 可记录相对文字边界的浏览器行框。`image` 保存已加载的同源资源地址，`imageFrame` 指定图片在元素框内的位置和尺寸。可选的 `markers` 保存当前元素自身声明的 `entity`、`shared` 和 `enter`。整个 IR 可序列化，节点和嵌套测量值均为只读快照。

### 实线边框

矩形容器四边同宽、同色且为 `solid` 时，节点输出 `border: { width, color }`。`width` 是 CSS 像素，包含在节点的外框尺寸内。透明背景仍然透出底层。容器设置 `overflow: hidden` 时，后代按边框内缘裁剪，内圆角是 `max(0, 外圆角 − 边框宽度)`。当前只支持不透明 RGB 边框；非统一边框、虚线、图片边框、直接作用于文字或图片叶节点的边框返回 `UNSUPPORTED_CSS`。

### 容器裁剪

两个轴的计算值均为 `overflow: hidden` 时，受支持的非内联矩形容器输出 `clip: true`。投影按节点本地边界和统一圆角裁剪后代，嵌套边界取交集；改为 `visible` 后移除遮罩。程序设置 `scrollLeft` 或 `scrollTop` 时按照浏览器的实际滚动位置重新采集。`auto`、`scroll`、单轴裁剪和裁剪祖先以外的绝对定位包含块尚未支持，会返回 `UNSUPPORTED_CSS`。文本本身需要裁剪时请用独立容器包裹。

## 诊断

一次编译遇到首个已知错误即返回 `ok: false`。`diagnostics[0]` 包含稳定的分类码、可定位时的 `nodeId`、解释原因的 `message`，以及适用时的 `property`。分类码包括 `UNSUPPORTED_CSS`、`INVALID_MARKUP`、`INVALID_RESOURCE`、`INVALID_LAYOUT` 和 `BUDGET_EXCEEDED`。调用方可以依据分类决定如何提示或回退。意外的程序异常继续抛出，便于发现实现缺陷。

## 增量编译会话

`createCompileSession(root)` 将测量缓存与一个挂载根关联。首次调用 `session.compile()` 建立全量快照。仅修改纯文本后，传入直接受影响的文本元素，例如 `session.compile(new Set([price]))`。结构、样式、字体或窗口布局变化时，调用无参数的 `compile()` 进行全量编译。

### 可选的隔离分支

区域的直接子容器可以声明 `data-gpu-cache="isolated"`，并设置 `contain: strict` 和明确尺寸。标记表示应用保证：其他分支的纯文本变化不会单独改变本分支内部的样式、资源或排版（例如不要依赖跨分支 `:has(...:empty)` 选择器）；CSS containment 本身不是样式隔离。无法作此保证时不要加标记。外部样式表、资源或环境改变时须显式全量失效。

纯文本批次仍会测量隔离边界。如果尺寸不变、没有脏文本位于其中且预算允许，可以直接拼接上一次编译的后代 IR；边界自身的位置始终使用当前值。局部文字变更、尺寸变化、样式或结构失效则重新访问后代。`stats.skippedBranches` 和 `stats.skippedNodes` 只计实际跳过 DOM 遍历的分支和后代。这不是对任意 CSS 依赖的自动推断。

未跳过的部分每次检查当前结构、计算样式、预算和几何，复用验证通过的文字测量与相同的不可变 IR 节点。`session.stats` 给出最近一次编译的文字 Range 几何读取次数 `textRangesMeasured`、文字测量复用数 `reusedText` 和 IR 节点复用数 `reusedNodes`。`mountRegion` 根据浏览器的变更记录选择编译路径。全量 `compileRegion(root)` 提供一致性基准。[订单清单基准与复现命令](../../docs/compiler-v1-performance.md)
