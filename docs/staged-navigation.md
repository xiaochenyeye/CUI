# 目标稍后出现的页面转场

在同一文档内切换路由时，`createStagedParticleTransfer(source, options?)` 会同步捕获来源。路由随后可以卸载旧页面，目标内容就绪后再开始聚合。该接口从 `cui-motion@0.2.0` 起提供。工作区入口是 `@gpu-ui/site-motion/particle-transfer`。

```ts
import { createStagedParticleTransfer } from 'cui-motion';

type Transfer = ReturnType<typeof createStagedParticleTransfer>;

function openWork(thumbnail: HTMLElement, workId: string) {
  const transfer = createStagedParticleTransfer(thumbnail);
  // 宿主把句柄保存在路由出口上方，传给本次导航的目标页。
  navigateToWork(workId, transfer);
  return transfer.finished;
}

async function onWorkImageReady(transfer: Transfer, image: HTMLImageElement) {
  try {
    await image.decode();
    if (!transfer.attachTarget(image)) console.debug('目标未绑定', transfer.phase);
  } catch {
    transfer.cancel();
  }
}
```

## 绑定与交接

1. **导航前捕获来源。** 同一文档只有一个活跃转场。新导航自动取消前一个句柄。返回、组件卸载或放弃导航时，取消该次注册或其句柄，避免迟到的回调继续提交。
2. **绑定用户要看的内容。** 等表单填好数据、主图解码或浮层定位稳定后再调用 `attachTarget`。元素必须位于同一文档，已挂载，宽高均大于零，且与来源不同。空容器也可能有正常尺寸。保留目标最终的透明度和尺寸，避免叠加父容器的淡入或缩放。
3. **检查返回值。** `true` 表示接收成功，每个句柄只能成功绑定一次。若绑定发生在 `departing`，播放器在第一段结束后进入 `arriving`。若返回 `false`，读取 `phase`；目标尚未挂载或尺寸为零时，可在布局就绪后重试。React 可在目标的 layout effect 中注册，异步回调应捕获本次句柄。
4. **处理等待与退出。** `departureMs` 默认 280，`arrivalMs` 默认 400。第一段结束仍无目标时画面停在 `waiting`，此时才开始计算 `timeoutMs`（默认 2500）。三项取值都必须是 0–60000 的有限毫秒数。`finished` 会解析为 `finished`、`timeout`、`cancelled` 或 `fallback`。宿主负责所有终态的正文、加载提示、重试入口与焦点恢复。

## 出现闪烁时怎样定位

用同一个导航标识记录点击、首次出现正文、`attachTarget` 的调用时间与返回值、`finished` 的结果。在浏览器 Performance 中开启 Screenshots，将这些时刻与第一张正文空白帧对齐。

| 空白帧出现时机 | 优先检查 |
|---|---|
| 仍在 `waiting` | 来源是否有可采样的像素，临时画布是否被其他覆盖层遮挡。 |
| 刚绑定目标 | 检查实际元素、边界、图片解码和祖先的可见样式，确认没采到空壳或临时坐标。 |
| `finished` 前后 | 比较交接前后的连续几帧，检查 CSS 过渡、组件重挂载或延迟填充是否又改变了真实目标。 |
| `timeout`、`cancelled` 或 `fallback` | 检查此时宿主显示的内容。窗口尺寸变化或目标测量后的滚动会取消转场，关闭 CUI 会触发回退。 |

发布前分别测试冷缓存且目标延迟 800 ms、快速点击 A 再点 B 并返回，以及系统开启减少动态效果的情况。确认正文或加载界面始终可见，A 的迟到回调无法绑定 B，焦点落在当前页面。若截图间隔明显变大，同时检查主线程长任务。
