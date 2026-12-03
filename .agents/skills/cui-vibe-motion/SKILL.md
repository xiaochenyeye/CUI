---
name: cui-vibe-motion
description: 为使用 CUI 的开发者把自然语言动效意图变成可验证的 Motion IR 或双端粒子配方，并接入真实组件。适用于创建动效、只修改打开或关闭、调节像素粒径、设计组件状态交接及评审最终帧。
---

# 用语言创作 CUI 动效

在使用本技能的项目中找到 CUI 源码工作区。下列命令均在该工作区根目录执行。

## 从一句话到实际交互

1. 阅读目标组件，找出触发动作、实际渲染的源和目标、负责打开与关闭的状态，以及已有动效配置。单个元素消散只需一个目标。对于浮层，等待布局稳定后测量端点。用户指的是“这个按钮”且当前上下文能定位它时可直接绑定；存在多个合理目标时，请用户指出其一。
2. 用一句话描述主动作，并写下开始姿态、关键事件和最终姿态。对“像爆炸”“更轻”“近一点”这类描述，先看端点的大小和距离。相同位置的 Tabs 宜作局部迁移。跨位置的按钮和面板可以使用较大的轨迹。
3. 按下面的能力表选择交付格式。把用户要求的角色绑定到项目中真实存在的节点。修改既有动效时，先保存原配方，仅编辑获准的方向或字段。
4. 调用项目验证器，按报错修正资产。将通过验证的资产接入组件，并保留业务事件、键盘、焦点、减少动态效果和 CUI 关闭时的原生路径。
5. 在真实页面验证初次打开、关闭、快速反向和终点交接。检查运动中段，然后比较最后一个代理画面与真实 DOM。报告使用的资产、实际检查过的交互以及仍需要扩展的能力。

## 选择 CUI 能力

| 用户意图 | 交付物 | 执行路径 |
|---|---|---|
| 卡片展开、导航换页、只修改返回效果 | 已有 Binding 和 TransitionPlan 的局部补丁 | `packages/motion-author/src/index.ts` 中的 `applyModelPatch(patch, binding, current, instruction)`。现有 Clip 支持 meteor、shared、fade、none。由宿主接管路由交接。 |
| 节点变形、淡化、单元素消散 | MotionDocument JSON | `validateMotionDocument` → `MotionRuntime.play`。`effect.dissolve` 使用 IR 1.2，目标需要对应的 GPU 消散绘制能力。DOM 单元素可以用 `dissolveElement(element)`。 |
| 按钮变 Dialog、Popover 粒子开合、Tabs 内容重组 | 双端传输配方 JSON 和组件适配代码 | 调用 `createParticleTransfer(source, target, options)`。定位、保持触发器可见、粒径限制属于宿主选项；时长和散开幅度属于配方。 |

遇到能力表以外的要求，说明需要的新增属性、材质或渲染模块。将扩展作为独立实现项，附上可以先预览的近似方案及差异。用户输入和模型返回值按数据校验。

## 接入 Vibe Motion 上游创作方法

开发环境已安装对应技能时，针对动作生硬、节奏或视觉重心问题调用 `disney-animation-rule-skill` 描述姿态和时间，再按 CUI 的能力表落地。针对图形标志的入场使用 `pixel2motion` 的语义拆分和最终帧对齐方法。尚未安装时，可从以下固定版本查看对应上游说明，或直接按上述本地步骤离线创作。

- [Disney animation rules](https://github.com/vibe-motion/skills/blob/f558ec411484b7b20893dff0a1d4408dd386044c/disney-animation-rule-skill/SKILL.md)
- [Pixel2Motion](https://github.com/vibe-motion/skills/blob/f558ec411484b7b20893dff0a1d4408dd386044c/pixel2motion/SKILL.md)

## 运行验证

```sh
node --experimental-strip-types .agents/skills/cui-vibe-motion/check.mjs ir .agents/skills/cui-vibe-motion/examples/dissolve.json
node --experimental-strip-types .agents/skills/cui-vibe-motion/check.mjs transfer .agents/skills/cui-vibe-motion/examples/tabs.json
```

命令使用 Node 22.6+ 和项目实际验证器，输出规范化 JSON。未知字段、协议错误和超出预算的配方会以非零状态退出。宿主绑定和视觉效果需在浏览器中验证。

## 可复用的开发指令

> 用 cui-vibe-motion 让这个按钮点下后在 450ms 内消散。启用减少动态效果时直接提交隐藏。生成配方并验证。

> 用 cui-vibe-motion 调整这组 Tabs。标签栏留在原位，内容像素只在附近交替，粒径 1 CSS px；保留已有键盘行为。

对于第二条指令，读取 `examples/tabs.json` 作为起点，将实际旧面板与新面板传给播放器。先测两端的位置，交接完再释放旧面板。用下列参数开启已实现的局部像素模式。

```ts
import { createParticleTransfer } from '@gpu-ui/site-motion/particle-transfer';
const transfer = createParticleTransfer(oldPanel, newPanel, {
  recipe, pixelLocal: true, keepTrigger: true,
});
transfer.play(true, {
  frame(p) { oldPanel.style.opacity = String(1-p); newPanel.style.opacity = String(p); },
  finish() { newPanel.style.removeProperty('opacity'); transfer.dispose(); releaseOldPanel(); },
});
```

示意代码中的 `recipe` 来自已验证资产，`releaseOldPanel` 由宿主提供。实际组件还应在卸载或新切换取代旧切换时释放播放器并恢复临时样式。这里的 1 CSS px 限制单粒宽度与附加弧线幅度，源像素到目标像素的匹配距离取决于布局。
