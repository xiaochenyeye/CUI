# 接入官网局部转场

```ts
import { createSiteMotion } from '@gpu-ui/site-motion';
const motion = createSiteMotion();
const panel = document.querySelector<HTMLElement>('#feature-panel')!;
next.onclick = () => motion.change(panel, () => renderSelectedFeature(), 'assemble');
back.onclick = () => motion.change(panel, () => renderPreviousFeature(), 'scatter');
// 页面卸载：
motion.destroy();
```

传入稳定且尽量小的内容容器；`mutate` 必须在返回前完成 DOM 更新，异步数据先在外部获取。框架延迟渲染时请在回调中执行同步提交。业务控件、焦点与事件始终留在真实 DOM；不要为了转场替换根节点或设置 `aria-hidden`、`opacity`、`pointer-events`。不需要加载 CSS。可选 `:root { --site-motion-z: 55; }` 指定装饰层在导航/弹窗下方；可在不采样的子树上设置 `data-site-motion-ignore`。推荐使用有明确纯色背景的内容面板。

仅近似重绘可视区域中的实色圆角面和可测量文本，不是网页截图；不读取图片、表单值、伪元素、复杂渐变或跨源内容，不复制业务树。需要转场的原创 2D 画布可标记 `data-site-motion-art`，在 mutate 中同步重绘；同源可读素材通过 CanvasPattern 固定前后帧（每端所有标记图合计不超过 4,194,304 源像素）。不会创建第二张转场 canvas。以变更前可视框为覆盖范围，超出预算裁剪其右/下部分而不是放大像素。上限：一张 1,048,576 backing-pixel 画布、单边最多 2048，每端最多 160 节点/160 次 Range 测量/1600 字符/140 条绘制记录/2600 粒。画布只在动画时存在，1 粒 = 1×1 backing pixel。超出近似范围的内容始终以真实 DOM 为准。

聚合从局部中心向新文字/表面收束；消散在旧像素周围炸开，新材质从外侧回落。新调用取消旧动画，窗口尺寸/滚动、隐藏、减少动态或 CUI 关闭都会清除在途画布。已销毁实例的 change 仅执行 mutate。减少动态或关闭 CUI 时既不读取布局也不创建 canvas。

测试：`canvas[data-site-motion="assemble"]` 或 `canvas[data-site-motion="scatter"]` 仅在活动期存在；`data-dpr`、`data-pixel-size="1"`、`data-particles` 为实际分辨率、粒径和两端总数，`data-art-particles` 是其中来自标记 2D 主图的实际粒子数；`aria-hidden="true"`、`inert`、`pointer-events:none`。在同一 JS task 中读取可验证同步首帧；动画结束或取消后断言匹配数为 0。
