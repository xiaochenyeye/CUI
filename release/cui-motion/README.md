# cui-motion

**CUI 是面向交互式网页的动效引擎。** 你可以选择网页上的内容，定义它如何随点击、滚动或数据变化而移动、消散、重组，并决定动画结束后用户在哪里继续操作。效果绑定到实际元素及其状态，同一套视觉配方可以跨页面、跨组件复用。

例如，作品列表可以让缩略图上的像素迁移到详情区域，阅读页面可以让内容在滚动边缘解体和聚合，实时信息面板可以在数据更新时让旧内容过渡为新内容。网页继续管理布局、数据、键盘与焦点，CUI 负责视觉交接。

## 安装与第一次接入

```sh
npm install cui-motion
```

下面的例子为已有页面中的一段内容添加状态过渡。`region` 是需要保持挂载的容器。更新函数负责写入新内容，控制器捕获更新前后的视觉状态。

```js
import { createSiteMotion } from 'cui-motion';

const region = document.querySelector('[data-forecast]');
const motion = createSiteMotion();

function showForecast(summary) {
  motion.change(region, () => { region.textContent = summary; }, 'assemble');
}

// 在用户切换城市、拿到新的预报后调用。
showForecast('杭州 · 小雨 · 18°C');
// 页面卸载时调用 motion.destroy()。
```

## 可用接口

| 场景 | API | 行为 |
|---|---|---|
| 区域内容更新 | `createSiteMotion()` | 围绕一次同步 DOM 更新制作聚合或消散过渡，适合章节、筛选结果和内容状态切换。 |
| 两个对象之间的视觉交接 | `createParticleTransfer(source, target, options)` | 从两个真实元素采样颜色、位置和几何，控制粒子如何出发和抵达。配方可调时长、散射和数量，宿主可保留来源或启用局部 1px 模式。 |
| 单个对象离场 | `dissolveElement(element)` | 将一个展示元素消散并隐藏，返回可取消的播放句柄。 |
| 异步页面转场 | `createStagedParticleTransfer(source)` | 同步捕获来源，目标就绪后调用 `attachTarget(target)` 开始第二段聚合。支持等待超时和取消。 |
| 页面滚动 | `bindParticleScroll(header)` | 将 `main` 区域的可采样内容映射到视口上下边缘，随原生滚动产生粒子效果。 |
| 局部反馈 | `pulse(element, kind)`、`bindInputPulse(input)` | 对轮廓施加聚合或迸散反馈，或让单行文字输入的插入与删除产生字形粒子。 |
| 应用级偏好 | `isCuiEnabled()`、`setCuiEnabled(value)`、`subscribeCui(callback)` | 读取、切换和订阅站点动效偏好，便于在宿主中提供统一开关。 |

本包提供 ESM 和 TypeScript 声明。双端传输、字形与滚动粒子使用 WebGL2，区域更新控制器使用 Canvas 2D。接入双端播放器时，在布局稳定后测量端点，响应减少动态效果与站点开关，并在结束或取消时把视觉控制交还给页面。

## 跨页转场接入注意事项

在同一文档内导航时，先捕获来源，再卸载旧路由。等目标主体完成布局、图片解码后，调用本次导航句柄的 `attachTarget`。宿主在等待超时或取消时接管加载状态与焦点。[异步导航示例与闪烁排查](https://github.com/xiaochenyeye/CUI/blob/main/docs/staged-navigation.md)

## 创作自己的效果

源码工作区的发行入口还导出 `mountMotionBook(host, pages, onChange)` 和 `createMotionProgress({ durationMs, frame })`，分别用于 DOM 翻书和由输入驱动的进度采样。使用 npm 包时，以已安装版本的类型声明为准。在工作区中，可以用 Motion IR 将多个目标、关键帧、缓动与属性轨道保存成动画资产，或扩展渲染器支持新的视觉材料。[引擎与扩展指南](https://github.com/xiaochenyeye/CUI/blob/main/docs/web-effects.md)

使用编码助手时，可以加载项目级 `cui-vibe-motion` 技能，然后描述“让这段内容滚出时从边缘散开，保留标题可读，反向滚动时重新成形”。助手据此找出可绑定的对象，将要求映射为配方、组件接入代码和验收步骤。技能与验证工具位于源码仓库。[开发者技能](https://github.com/xiaochenyeye/CUI/tree/main/.agents/skills/cui-vibe-motion)
