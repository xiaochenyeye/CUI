# 如何为网页设计和接入特效

设计一个网页特效时，先写清四件事。**什么内容参与？由什么驱动进度？画面怎样变化？结束后用户能在哪里继续操作？** 同样的消散，可以由点击触发并播放到结束，也可以让滚动位置决定当前帧。这两种设计可以共享像素绘制方法，但需要不同的事件绑定和结束条件。

## 选择视觉对象与驱动方式

| 想实现的变化 | 现有路径 | 页面负责什么 |
|---|---|---|
| 一块内容退出，像素散开后消失 | `dissolveElement(element)` 采样单个可见元素，沿 `effect.dissolve` 轨道播放，结束时设置 `hidden` | 决定何时触发、退出后焦点去哪、是否从业务数据中移除 |
| 两块内容之间传递形状和颜色 | `createParticleTransfer(source, target)` 测量两端，配对采样点，沿随机轨迹绘制迁移过程 | 提供两个已挂载且可测量的端点，安排旧内容离场与新 DOM 接手。可选择保留触发元素或局部 1 CSS px 模式 |
| 一个区域更新为新的状态 | `createSiteMotion().change(region, mutate, effect)` 围绕同步更新捕获前后状态，播放 `assemble` 或 `scatter` | 提供稳定容器，在 `mutate` 中提交真实更新。此控制器使用有预算的 Canvas 2D 采样和绘制 |
| 页面边缘随滚动聚合与消散 | `bindParticleScroll(header)` 将 `main` 的可采样内容绘入条带，使用滚动位置和 WebGL2 更新上下边缘 | 使用原生滚动，传入固定页头或 `null`，卸载时调用返回的清理函数 |
| 状态改变后给出局部反馈 | `pulse(element, kind)` 让元素轮廓聚合或迸散。`bindInputPulse(input)` 从新插入或删去的字形生成粒子 | 控件继续处理点击、输入法和光标。字形效果当前适用于从左到右的单行 text/search 输入框 |

如果点击时目标尚未挂载，用 `createStagedParticleTransfer(source)` 在卸载来源前捕获画面，目标就绪后再绑定。详见[异步导航与闪烁排查](staged-navigation.md)。

`isCuiEnabled`、`setCuiEnabled`、`subscribeCui` 用于读写和订阅站点偏好。直接使用 `createParticleTransfer` 的宿主应在开始前检查此偏好与系统减少动态效果设置，中途关闭时释放播放器并提交最终状态。[工作区发行入口的类型声明](../release/cui-motion/public-api.d.ts)

## 更新同一块内容

```js
import { createSiteMotion } from 'cui-motion';

const motion = createSiteMotion();
const panel = document.querySelector('#feature-panel');
function showFeature(text) {
  motion.change(panel, () => { panel.textContent = text; }, 'assemble');
}
// 页面卸载时调用 motion.destroy()。
```

保持容器挂载并尽量缩小范围。异步数据在外部获取，框架更新须在 `mutate` 返回前同步提交。真实 DOM 接管焦点和事件，无须预先隐藏。`assemble` 将粒子聚合到新文字与表面，`scatter` 从旧内容向周围散开。同一控制器的新调用会取消旧动画。滚动、视口变化、页面隐藏或关闭动效会移除画布。减少动态、CUI 关闭或实例已销毁时，`change` 只执行更新，跳过布局与采样。

**采样范围。** 区域更新和单元素消散都近似绘制可见的实色圆角表面、文字和带 `data-site-motion-art` 的可读同源 2D 画布。区域中的画布应在 `mutate` 内同步重绘。普通图片、伪元素、表单值和复杂渐变由真实 DOM 显示。用 `data-site-motion-ignore` 跳过子树，用 `--site-motion-z` 调整装饰层层级。每次捕获最多处理 160 个节点、160 次 Range 测量、1600 个字符，标记画布合计限 4,194,304 源像素。[采样实现](../packages/site-motion/src/capture.ts)

区域更新复用一张 Canvas 2D 画布，以上一次可见框为边界，超出 1,048,576 个物理像素或单边 2048 的范围从右侧和底部裁剪。每端最多采样 2600 粒，每粒占一个物理像素。正常播放时可在调用返回后检查 `canvas[data-site-motion="assemble"]` 或 `canvas[data-site-motion="scatter"]` 的 `data-dpr`、`data-pixel-size`、`data-particles` 和 `data-art-particles`。结束或取消后对应画布应已移除。

## 让单个元素消散

```js
import { dissolveElement } from 'cui-motion';

const notice = document.querySelector('#notice');
const effect = dissolveElement(notice, { durationMs: 500, seed: 17 });
// 用户撤销时调用 effect.cancel()。
const result = await effect.finished; // 'finished' | 'cancelled'
```

默认时长 450 ms，上限 5000 ms。固定 `seed` 可复现纹理分布。播放时元素保留布局，临时透明并设为 `inert`。完成会设置 `hidden = true`，清理后在微任务中调用一次可选的 `onFinish`。取消会恢复之前的透明度、内联优先级和 `inert`，保留可见性并跳过回调。同一元素再次调用会取消前一次，重复 `cancel()` 安全。需要重新显示时设置 `element.hidden = false`。

控制器将采样结果上传至 WebGL2，用 Motion IR 的 `effect.dissolve` 推进画面。纹理四周留出 32 CSS px，含留白最多 1,048,576 个物理像素、单边最多 2048。超预算、无材质、WebGL2 不可用或丢失上下文时直接提交隐藏。初始关闭动效、减少动态或零时长会同步隐藏并跳过捕获。播放中滚动、调整视口、进入后台或关闭动效也会立即提交隐藏。

验证正常播放时，先确认 `canvas[data-site-motion="element-dissolve"]` 存在且原元素尚未隐藏，再等待 `finished` 检查 `hidden` 和画布清理。验证撤销时可预设 `opacity:.8!important` 并连续取消两次，核对样式、`inert` 和回调次数。初始关闭 CUI 或减少动态时，测量元素和创建画布的次数都应为零。

## 创作一段可以交互的动画

以展览报道为例。读者选择一件作品，缩略图扩展为详情；按返回键时，详情收回到列表中的原作品。设计时需要保存作品的业务标识，确保返回时能找到同一件作品。两端需要稳定的位置与尺寸；如果列表重新排序，应重新测量。如果作品已经移除，可以让详情自身消散并把焦点还给列表。

开发者可以手写时长、配色混合、粒子预算和散射幅度，也可以让编码助手依据这段描述生成双端配方。验收时要看第一次进入、快速返回以及最后一帧。代理图层消失前，真实详情应该已经可读；关闭动效后，一次选择仍然能打开同一作品。开发者技能提供了可运行的配方验证命令和示例。[创作技能](../.agents/skills/cui-vibe-motion/SKILL.md) · [双端配方及范围](../packages/site-motion/src/transport/transition-recipe.ts)

## 深入引擎与扩展视觉能力

**从网页到场景。** 开发者为展示区域设置边界，为参与动画的节点标记稳定 ID。浏览器先排版，编译器再读取受支持的元素几何、文字和图像，转换成场景。使用 React 或 Vue 适配器时，应用仍管理状态和语义。圆角裁剪、图像适配、文字排版、已知 CSS 回退与资源预算都有具体支持范围。[编译器支持矩阵](compiler-v1.md) · [React 适配器](../packages/react/) · [Vue 适配器](../packages/vue/)

**从编排到执行。** `MotionDocument` 记录目标选择器、属性、关键帧和缓动。可以组合平移、缩放、旋转、尺寸、透明度、圆角、填充颜色和单节点消散进度。运行时验证目标绑定，再执行播放、暂停、反向、定位进度和取消。手写文档与助手生成的文档可走同一个校验入口。双端粒子配方另有自己的结构和验证器，播放器内部使用 MotionRuntime 推进进度。[IR 契约](../specs/motion-ir-contract.md) · [运行时](../packages/motion-runtime/) · [共享形变](../packages/morph/README.md)

**从已有配方到新特效。** 调整粒子转场的密度、时长或散射范围，可以沿用双端配方。翻书则可使用工作区的 `mountMotionBook(host, pages, onChange)`，传入具有确定宽高的容器和按顺序排列的页面元素；卸载时调用返回句柄的 `destroy()`。它使用独立的翻页几何。编写 Motion IR 时，可用的属性以契约和渲染器能力报告为准。[渲染器能力与验证范围](rendering-capabilities.md)
