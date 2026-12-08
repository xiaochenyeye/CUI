# 目标稍后出现的页面转场

`createStagedParticleTransfer` 从 `cui-motion@0.2.0` 起加入发行包。接入前用 `npm ls cui-motion` 确认项目实际安装的版本。工作区也可以从 `@gpu-ui/site-motion/particle-transfer` 导入。

一次导航持有一个句柄。启动时同步捕获来源；随后可以立即卸载旧路由。详情组件在完成布局和所需图片解码后提供目标。第一段耗时默认 280ms，第二段默认 400ms。如果目标还在加载，中间画面可以静止等待 2500ms，然后释放临时资源。超时时间从第一段结束时开始计算。

```ts
import { createStagedParticleTransfer } from '@gpu-ui/site-motion/particle-transfer';

function openWork(thumbnail: HTMLElement, workId: string) {
  const transition = createStagedParticleTransfer(thumbnail);
  // 宿主将句柄保存在路由外，通过此次导航的 ID 传给目标组件。
  navigateToWork(workId, transition);
  return transition.finished;
}

// 由目标组件的挂载/提交回调触发；image 已经位于最终的布局位置。
async function onWorkImageReady(transition, image: HTMLImageElement) {
  try {
    await image.decode();
    const accepted = transition.attachTarget(image);
    if (!accepted) console.debug('目标未绑定', transition.phase);
  } catch {
    transition.cancel();
  }
}
```

在 React 中，通过路由上方的协调器保存句柄，在目标的 layout effect 中注册已经就绪的 DOM。需要异步解码时，清理函数应让该次注册失效，以免组件卸载后继续提交。读取 `finished` 可以区分完成、用户取消、等待超时与能力降级。直接返回或放弃导航时调用 `cancel()`。连续两次启动时，后一次导航会自动取消前一次，同一文档只有一个活跃的页面转场。

真实目标应当已经挂载、具有有效尺寸，并保持最终的可见样式。渲染器在捕获后自动控制它的显示和最后一帧交接。超时、取消、关闭动效、改变窗口尺寸或在目标完成测量后滚动会清理临时视觉资源。路由加载、错误提示、重试和焦点恢复仍由宿主管理。

## 接入前核对

1. **在导航前捕获来源。** 点击处理函数里先创建句柄，再让路由卸载旧页面。把句柄存在路由出口上方，连同本次导航标识交给目标页。此接口用于同一 document 内的切换。
2. **选用户真正要看的目标。** 对设置页，可以选已填入数据的表单主体。对图库，可以选已解码的主图。空的路由容器也可能有正常宽高。接口响应或组件挂载后，再核对可见内容。给图片预留宽高；有浮层定位时，等按钮和目标的实际坐标连续两帧稳定再绑定。
3. **在最终样式下绑定。** 保留目标的正常透明度和尺寸。播放器会记录此时的透明度并在结束时恢复，预先给目标设置 opacity: 0 会把零记录为终点。父容器上的淡入、缩放或延迟显示也会影响真实画面。把这次交接的可见性控制交给一个播放器。
4. **检查返回值。** attachTarget 返回 true 表示本次句柄已接收目标。返回 false 时读取 phase；若元素尚未挂载或尺寸为零，可在其布局就绪后重试。已经成功绑定过的句柄只接受一次目标。React 异步回调应捕获本次导航句柄，避免晚到的数据绑定到后一次导航。
5. **准备慢网和退出路径。** finished 的结果可能是 finished、timeout、cancelled 或 fallback。保留业务自己的加载、错误和重试界面，让所有结果都有可读内容和可用焦点。发生 timeout 时临时画布会被释放，原路由若已卸载，此时应已有加载界面接手。

## 出现闪烁时怎样定位

用同一个导航标识记录点击、目标内容首次可见、attachTarget 的调用时间与返回值、finished 的结果。在浏览器 Performance 中开启 Screenshots，将这些时刻与**第一张正文空白帧**对齐。

| 空白帧出现时机 | 优先检查 |
|---|---|
| 仍在 waiting，目标尚未绑定 | 源快照是否有可见像素，画布是否被路由容器或其他覆盖层遮挡。此阶段应能保持中间画面。 |
| 刚绑定目标 | 记录实际元素、边界、图片解码情况及祖先的可见样式。检查采样时是否只有空壳或临时坐标。 |
| finished 前后 | 比较交接前后连续几帧；检查是否有另一个 CSS 过渡、组件重挂载或延迟填充又改变了真实目标。 |
| 已经 timeout、cancelled 或 fallback | 按记录的终态检查宿主当前显示的内容，以及触发取消的导航、滚动或尺寸变化。 |

发布前至少试三次：缓存为空且目标延迟 800 毫秒时打开；快速点击 A 再点 B 并返回；开启系统减少动态效果后导航。分别确认正文或加载界面始终可见、迟到的 A 无法绑定 B、焦点落在当前页面。截图间隔明显变大时，同时检查主线程长任务，单凭截图无法确定具体调用方。
