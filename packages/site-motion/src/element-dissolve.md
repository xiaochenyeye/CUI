# 单元素消散

`dissolveElement(element, options?)` 让一个元素原地消散，完成时设置它的 `hidden = true`。适合删除通知、收起卡片等只有来源元素的场景。

```ts
import { dissolveElement } from '@gpu-ui/site-motion';

const notice = document.querySelector<HTMLElement>('#notice')!;
const effect = dissolveElement(notice, { durationMs: 500, seed: 17 });
// 用户撤销时调用 effect.cancel()。
const result = await effect.finished; // 'finished' | 'cancelled'
```

默认时长为 450 毫秒，时长受 Motion IR 的 `maxDuration` 限制。`seed` 固定纹理的粒子分布。可选的 `onFinish()` 在提交隐藏、清理资源后进入微任务队列，每次完成只调用一次。取消会恢复原来的内联样式和 `inert` 状态，保留元素的可见性。同一元素重复调用会先取消前一次。句柄结束后可以安全地再次调用 `cancel()`。

CUI 关闭、系统偏好减少动态、时长为零或元素已隐藏时，会同步提交 `hidden`，跳过捕获。GPU 不可用或丢失上下文时同样提交隐藏。在途关闭 CUI、滚动、调整视口或页面转入后台会立即清理装饰层并提交隐藏。调用方可以通过设置 `element.hidden = false` 再次显示它。

## 绘制范围

控制器通过 `capture` 读取来源元素可见部分的纯色背景、圆角、文本和显式标记的同源 2D 画布，一次绘制到透明的离屏输入画布并上传 GPU。WebGL2 画布四周预留 32 CSS 像素容纳飞散的粒子。含留白的纹理限 1,048,576 个物理像素、单边最多 2048。超出预算或未捕获到材质时直接完成。照片、复杂 CSS 和自定义绘制组件的视觉保真度取决于捕获器支持范围。

`defineDissolveMotion` 创建单一节点的 IR。每个动画帧由 `MotionRuntime.update(deltaMs)` 推进节点的 `effectDissolve`，GPU 绘制器读取节点状态。原始 DOM 在这段时间保留布局，临时透明并设为 `inert`。装饰层使用 `canvas[data-site-motion="element-dissolve"]`，可用 CSS 变量 `--site-motion-z` 指定层级。

## 浏览器验收

使用有纯色背景和文字的可见元素。正常播放时，同步检查装饰层已挂载、元素 `hidden` 仍为 `false`，随后等待 `finished` 并断言结果为 `finished`、`hidden === true`、装饰层已移除。取消用例可预设 `style="opacity:.8!important"`，在首帧后调用两次 `cancel()`，验证结果为 `cancelled`、原内联属性和原 `inert` 均已恢复，且 `onFinish` 调用数为零。

分别在初始关闭 CUI、开启减少动态、禁止 WebGL2 的环境中调用，验证返回时元素已经隐藏。初始关闭和减少动态时可对 `getBoundingClientRect` 与 `createElement('canvas')` 计数，二者均应为零。在活动帧关闭 CUI 时应同步隐藏并清空装饰层，完成回调只触发一次。
