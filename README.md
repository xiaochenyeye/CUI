# Motion Engine — Phase 0 / 1 / 2 / 3 / 4 / 5

当前引擎以 Motion IR 为动画资产，使用自研 Scene 和 PixiJS 渲染器绘制 GPU 界面。编译器规划已选定常驻 GPU 路线。开发者照常编写 Web 页面，浏览器计算布局，编译器将标记区域映射到 Scene。区域从首个可见帧起由 GPU 绘制，既有 Runtime 根据标记执行动画。首个试用适配器支持 React 19：运行 `pnpm dev`，打开 `/shop.html` 可在外部来源的 Redux 购物车中验证选区绘制、原生对照和可诊断的 DOM 回退。[v1 接入指南和支持矩阵](docs/compiler-v1.md) · [增量验收报告](docs/compiler-v1-performance.md)。历史规划详见 [UI to GPU Compiler 方向讨论稿](<docs/UI_to_GPU_Compiler_方向讨论稿.md>)。

```text
开发者动画 API ── 编译 ─┐
                              ├─ Motion IR → 同一 Validator → Motion Runtime
Vibe Motion / AI JSON（后续） ──┘                              ↓
                                         Scene → Renderer Interface → Pixi → GPU
```

当前交付 Phase 0 技术验证、Phase 1 Engine Core、Phase 2 基础布局与交互，以及 Phase 3 的 IR 驱动动画运行时。手写 Tween / Sequence / Parallel 先生成可保存的 IR，导入 JSON 使用相同校验与播放器；支持关键帧、数值/RGB 插值、弹簧/贝塞尔/阶梯缓动与播放控制。Phase 4 已增加共享几何 Morph、结构化内容复制、裁剪与交接，演示 Button → Dialog / Card → Page。**任意 GPU 材质快照、正式路由集成、生产 Dialog 与 AI 生成仍未实现。**

## 自然语言动效创作

运行 `pnpm dev`，打开 `/author.html`。在预览里点选对象，描述「点击按钮打开新页面，采用流星坠落」或「点击这张卡片，平滑过渡到详情」。生成后点击实际对象预览，再输入「保留打开动画，只把关闭改成快速淡出」。支持按对象撤销与保存，刷新后仍可播放。两个对象的导航地址由页面预先绑定，生成结果通过声明式配方校验后由 Motion Runtime 播放。

本地解析可离线演示上述指令。AI 模式支持 OpenAI 兼容服务。在启动 Vite 的终端设置 `CUI_AI_BASE_URL`（例如 `http://127.0.0.1:11434/v1`）、`CUI_AI_MODEL` 和服务所需的 `CUI_AI_API_KEY`。配置后默认选择模型生成。请求仅发送指令、选中对象和当前配方，密钥保留在服务端。

## Ant Design 官方组件文档站

运行 `pwsh -File scripts/start-antd-docs.ps1` 可在本机 8001 端口浏览 Ant Design 6.7.2 官方发布的中文文档。从 `/components/overview-cn/` 进入「Modal 对话框」，在代码演示的「基本」旁打开「CUI 共享表面」。启动脚本会获取固定版本的官方源码和站点产物，将同一份 CUI 示例注册到中英文 Modal 文档。`-Mode Source` 可切换到本地 dumi 源码开发启动流程。

## 工作区组件包示例

`pnpm dev` 后打开 `/antd-modal.html`，使用顶部导航切换原版 `antd` 与工作区改造包 `@gpu-ui/antd`，左侧选择组件。版本与组件都可用 URL 分享，例如 `?edition=original&component=modal` 或 `?edition=cui&component=input`。第一批只覆盖受控 Modal，传入 `motionTriggerRef` 即启用共享表面转场。Button、Input 及其他未覆盖导出沿用 AntD；目前目录只展示三个组件，不代表整个库都已经过验收。[官方源码来源](apps/playground/src/vendor/antd-modal/README.md)

## 摄影目录的异步详情转场

打开 `/catalog.html` 后选择器材，地址栏会出现 `?product=nikon-f3` 等商品参数。复制该地址可以分享详情，刷新或使用浏览器前进、后退也能恢复视图。目录采用 History API 和同源静态 JSON，可直接部署到静态站点。

列表和详情分别声明商品身份与共享元素名。页面在激活时调用 `beginEntityTransition` 捕获来源，详情通过数据校验且图片解码后调用事务的 `commit`。新选择和返回操作会取消旧请求与事务。等待期间可继续选择商品，加载失败可重试。返回时按商品身份恢复焦点与列表滚动位置，若商品已被筛掉则聚焦搜索框。

## 常驻 GPU 区域原型

运行 `pnpm dev` 后打开 `/compiler.html`。商品卡片由普通 HTML/CSS 排版，`data-gpu-root` 指定视觉区域，`data-motion-id` 将价格等元素绑定到现有 Motion Runtime。示例支持改价、缩放和价格淡入。初始 HTML 通过关键样式保留 DOM 布局，首个 GPU 帧就绪后显示画布，初始化失败、加载超时或重复标记会恢复可读 DOM。

首版支持单色矩形、统一圆角、常规 Arial 单行文字、按浏览器行框绘制的多行纯文本段落，以及同源图片。图片支持 `object-fit` 的 `fill`、`cover`、`contain`，可用双轴百分比、像素值或方向关键词设置 `object-position`。摄影目录列表以 16:9 展示裁切封面，详情以 4:3 图框完整展示商品图。同步按区域合并变更，重新测量后按标记复用节点。外部样式表更新等未自动观察的变化可调用 `invalidate()`，卸载时调用 `destroy()`。复杂视觉样式会触发区域级回退。每个区域每次支持一个活动动画。详见 [编译器入口](<packages/ui-compiler/src/index.ts>) 和 [商品卡片](<apps/playground/compiler.html>)。

## 运行

要求 Node.js 22+、pnpm 10.24+ 和支持 WebGL2 的现代浏览器。

```sh
pnpm install
pnpm dev
pnpm build
pnpm test
pnpm exec playwright install chromium --no-shell
pnpm test:e2e
```

`pnpm dev` 使用 Vite 默认端口，按终端输出访问。端到端测试使用 `127.0.0.1:5187`；已有验证实例也使用该地址。`build` 先执行全仓 TypeScript 检查，再构建 Playground。

## 实际目录

```text
apps/playground/             TypeScript + Vite 交互站、静态 SVG 图片
packages/
  core/                      Engine、唯一帧循环、Resize/DPR、ResourceManager
  scene/                     UINode、Scene、世界矩阵/Bounds、圆角精确命中
  layout/                    Absolute / Stack / Row / Column 两遍布局
  interaction/               激活源追踪、单次消费转场事务、冻结几何快照
  components/                原生 TypeScript Button 与状态反馈
  renderer-core/             后端无关的 Renderer 协议
  renderer-pixi/             PixiJS v8 增量投影、GPU 后端校验、图片资源
  motion-ir/                 MotionDocument 1.0/1.1、严格校验与手写定义入口
  animation/                 解析弹簧/缓动/插值、Tween 与扁平 IR 编排
  motion-runtime/            目标解析、封闭属性注册、统一 Timeline 播放控制
  morph/                     root相对捕获、IR编译、共享表面、内容交接与生命周期
  motion-assets/             内存Preset Registry、确定性JSON交换、显式IR版本迁移
  motion-capabilities/       Renderer报告 + IR属性/预算静态协商
specs/                       JSON Schema、IR 双入口与版本演进契约
tests/                       Playwright 真实浏览器集成测试
docs/                        渲染兼容性记录、测试截图
```

## 核心接口

```ts
import { createEngine } from '@gpu-ui/core';
import { UINode } from '@gpu-ui/scene';
import { PixiRenderer } from '@gpu-ui/renderer-pixi';

const engine = await createEngine({
  canvas: document.querySelector('canvas')!,
  host: document.querySelector<HTMLElement>('#stage')!,
  renderer: new PixiRenderer(), backend: 'webgl', maxDpr: 2,
});
const node = new UINode({
  id: 'surface', type: 'rect', x: 24, y: 24,
  width: 240, height: 100, radius: 16, fill: 0xc1e799,
  interactive: true, morphId: 'create-task',
});
engine.mount(node);
node.on('pointerdown', () => { node.style.fill = 0xa0c880; });
engine.unmount(node); // 保留子树，可重新 mount
engine.mount(node);
engine.stop();       // 暂停帧循环，engine.start() 恢复
engine.destroy();    // 释放观察器、监听器、渲染资源及树，可重复调用
```

Scene 节点类型为 `container / rect / text / image`；圆角矩形由 rect 的 radius 控制。直接修改 transform/layout/style、opacity 等字段，下次 render 同步。引擎与上层应用不接触 Pixi 对象。

Renderer 提供 `init / resize / render / destroy` 与真实 `capabilities`；默认严格要求 WebGL2，WebGPU 探测单独初始化且拒绝静默回退。Engine 通过注入 Renderer 保持 `core` 不依赖 Pixi；渲染器没有独立 ticker。

ResourceManager 按注册反序释放资源，即使某次清理失败也继续清理，并通过 AggregateError 报告。图片纹理由 Adapter 独立拥有，节点卸载、替换或销毁时释放，并拒绝已过期的异步回调。

## Phase 2 布局、Button 与交互源

```ts
import { Button } from '@gpu-ui/components';
const row = new UINode({ id: 'actions', type: 'container', width: 400, height: 80 });
const button = new Button({ id: 'create', text: 'Create', morphId: 'create-task' });
row.add(button.node);
engine.layout.set(row, { mode: 'row', padding: 16, gap: 12, align: 'center' });
engine.layout.set(button.node, { width: 'fill', height: 48, maxWidth: 240 });
engine.mount(row);
const unregister = engine.registerInteractive(button.node, 'Create');
engine.resources.add(unregister);
button.onPress(() => {
  const transaction = engine.interaction.begin(); // 固定本次激活来源
  // 异步目标加载完，再 transaction.bindTarget(targetNode).consume()
  // 当前只保存来源/目标几何，不生成纹理，也不播放 Morph。
});
```

布局位置 `layout.x/y` 与视觉偏移 `transform.x/y` 分离，Renderer 与命中共同使用二者之和。布局支持 auto/fill、padding、gap、align、justify、min/max；使用 `engine.layout.set` 声明，Engine 在渲染前完成 measure/arrange。每次显式重排遍历全树，尚未做布局脏子树缓存。无换行、百分比、flex shrink、margin 或完整文本排版；intrinsic 文本测量可注入 LayoutEngine callback。

Engine 默认使用自研 InputController 与 Scene hitTest，关闭 Pixi 的原生事件桥接以避免重复。支持 Pointer Capture、按下后在外部释放/取消、拖动阈值、Canvas CSS 坐标映射、Tab/Shift+Tab 顺序、Enter/Space 激活、Escape 取消按下、禁用/隐藏节点跳过；焦点到边界后正常离开 Canvas。当前是单 Canvas 焦点代理，尚无完整无障碍树或 DOM 控件桥。

Button 的 hover/pressed/focused/disabled 由组件管理；注册到 Engine 后才参与键盘焦点与统一激活。`engine.activate(node)` 先记录激活再发事件，组件回调当场创建事务即可拿到正确来源。手动 resize 按钮时可调用 `button.sync()` 重置标签位置；当前标签仅为单行估算测量。

转场事务支持显式来源 > 指定激活记录 > 当前有效最后激活来源，拒绝跨根/伪造记录；绑定后只可消费一次，可取消，销毁 Tracker 时取消所有未完成事务。已创建事务保留不可变几何快照，后续点击或源卸载不串改来源。详见 [interaction API](<packages/interaction/README.md>)。

## Motion IR 双入口

```ts
import { defineMotion, parseMotionDocument } from '@gpu-ui/motion-ir';

const handwritten = defineMotion({
  schemaVersion: '1.0', id: 'fade', name: 'Fade', metadata: { source: 'manual' },
  defaults: { duration: 300, easing: { type: 'linear' } },
  targets: [{ id: 'surface', selector: { type: 'componentId', value: 'surface' } }],
  timeline: [{ id: 'fade-track', targetId: 'surface', property: 'opacity',
    keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }],
});
const imported = parseMotionDocument(JSON.stringify(handwritten));
// 两者使用完全相同的校验器，都是可保存的 MotionDocument。
const handle = engine.motion.play(imported); // 同一校验、目标解析、属性绑定与运行时
handle.pause(); handle.seek(0.5); handle.resume();
handle.reverse(); handle.finish(); handle.cancel();
```

详见 [协议契约](<specs/motion-ir-contract.md>)、[JSON Schema](<specs/motion-ir.schema.json>)。

## Phase 3 手写动画与统一 Runtime

```ts
import { tween, sequence, parallel } from '@gpu-ui/animation';
const move = tween({
  id: 'move-surface', target: { type: 'componentId', value: 'surface' },
  property: 'transform.x', from: 0, to: 120, duration: 600,
  easing: { type: 'spring', stiffness: 180, damping: 18, mass: 1 },
});
const fade = tween({ id: 'fade-surface',
  target: { type: 'componentId', value: 'surface' },
  property: 'opacity', from: 0.3, to: 1, duration: 300,
});
const document = parallel([move, fade], { id: 'entrance' });
const handle = engine.motion.play(document);
// 保存 JSON，再导入仍走同一条链路：
const serialized = JSON.stringify(document);
const importedHandle = engine.motion.play(serialized); // 冲突属性的新播放接管并取消旧 handle
```

- 保留 IR 1.0；1.1 新增 `cubicBezier`、`spring`、`steps`。曲线纯函数按绝对段时间采样，Spring 使用解析解，与积分步数无关；指定 duration 的末端精确归一，不是自动 rest 阈值停止。
- Sequence / Parallel 将文档编译为一个规范化时间线。单轨道时间由首尾 keyframe 确定，区间外保持值；同一实际对象属性的轨道允许顺序衔接，真正重叠会拒绝。
- 所有入口均检查结构、预算、场景目标与属性能力。componentId/morphId/role 当前要求唯一目标，缺失/歧义不猜测。属性绑定使用封闭注册表，不动态写任意对象路径。
- Engine 在唯一时钟中 `motion.update(delta)`，布局后 `motion.apply()`；暂停 Engine 或页面隐藏不累积后台时间。Runtime 无自己的 RAF/计时器，最大单帧逻辑推进沿用 Engine 的 100ms 上限。
- Handle 支持 play/pause/resume/reverse/seek/cancel/finish，具体终态、同属性接管和 composite 行为见 [Runtime 契约](<packages/motion-runtime/README.md>)。取消保留当前视觉值；卸载或销毁目标会取消对应动画。
- bounds.width/height 作为布局后的视觉尺寸覆盖，不触发兄弟重排；可用 `engine.motion.release(node, 'bounds.width')` 将终态尺寸控制权归还布局。当前不是 FLIP 或完整 Morph。
- Playground 有 API/JSON 播放、JSON 编辑、曲线/编排选择及进度定位，默认不自动播放；减少动态效果开启时直接完成。

## Phase 4 共享表面 Morph

```ts
// target 是已挂载、已测量但可隐藏的 rect，source 可为按钮/卡片表面。
const transaction = engine.interaction.begin({ from: source });
const transition = engine.morph.open({
  from: source, to: target, transaction, duration: 620,
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
});
transition.pause().seek(0.5).resume();
transition.close();     // 过渡中反向，已打开时构建返回动画
transition.cancel();    // 恢复原始状态并释放临时场景资源
```

过渡复用 IR 1.1 的基础属性轨道，通过同一个 MotionRuntime 执行；未新增不可校验的 `morph.progress` 后门。Engine 在布局与 motion.apply 后同步 Morph，支持 root 相对坐标、正轴缩放、圆角/颜色/几何插值、内容退出/Reveal、裁剪、交接和返回。Resize 重新绑定目标，从当前视觉几何继续；支持中途反向、取消、节点卸载和减少动态效果。

首版仅一个活动 presentation、单源→单目标；非rect/旋转/镜像表面采用目标位置淡入降级。内容为受预算限制的 Scene 子树复制与交叉淡化，非 RenderTexture 捕获或 shared key 子元素逐一映射。打开后清理内容代理，关闭时重建；关闭/取消销毁临时层。尚无正式router、焦点陷阱/恢复、影子/材质插值。详见 [Morph API 与边界](<packages/morph/README.md>)。

截图：[中间帧](<docs/morph-midpoint.png>)、[弹窗交接完成](<docs/morph-dialog.png>)。

## 验证与阶段边界

已覆盖场景树生命周期、循环防护、事件冒泡/阻断、GPU 后端拒绝回退、显示对象复用、增量绘图、图片竞态/纹理释放、唯一帧调度、暂停与页面隐藏时间、初始化失败清理、IR 非法数据与预算。

Playground 提供 Canvas 点击、键盘等价选择、Engine 暂停/恢复、WebGPU 独立探测、IR 正确/非法样本切换、矩形/圆角矩形/文字/图片、Resize 与 DPR 显示。

[兼容性记录](<docs/rendering-capabilities.md>) 区分实测结果与待测试设备。已具备基础布局、独立命中系统和 Button 键盘焦点；尚无完整 CSS 布局、无障碍代理树、DOM 输入桥、完整组件库、正式路由过渡、任意材质快照或 AI 服务。

新增产品规划：全元素连续转化。触发本次展示动作的最后激活元素成为转化源，例如 Card → Page、Button → Dialog；转场事务固定异步操作的源，共享子元素保持身份，不兼容内容采用受控交接与降级。完整规则与分期验收见 [设计方案 §6.4](<GPU_UI_Engine_Vibe_Motion_实施设计方案.md#64-全元素连续转化universal-element-transformation新增产品规划>)。Phase 2 已实现激活源与几何事务基础；Phase 4 已实现矩形共享表面与内容交接，GPU材质捕获、共享子元素映射与正式路由过渡仍为后续规划。

Phase 5 已交付资产与能力预检基础。新提案建议先验证普通 Web 组件能否按标记准确映射到 Scene，再依据实际支持的标记与属性推进 AI 创作。具体顺序待讨论。Morph 后续完善共享子元素匹配、图片加载屏障、正式router/焦点与高级材质降级。重复/交错播放、完整编辑器也仍待扩展。

## Phase 5 资产与能力协商

`@gpu-ui/motion-assets` 提供内存 Preset Registry、规范化 JSON 导入/导出和显式版本迁移；不直接写浏览器存储或远端，应用按自身信任边界持久化。`@gpu-ui/motion-capabilities` 以只读、冻结的 Renderer 实测能力声明与 IR profile/属性/缓动/预算进行结构化预检；selector 仅报告且目标绑定 deferred to runtime。Engine 提供 `engine.motionCapabilities` 快照与 `engine.negotiateMotion(input)`；后者不替代 MotionRuntime.play 的 live scene resolve / validate / bind。

```ts
const registry = new MotionPresetRegistry();
registry.register(motionDocument);
const json = registry.get('button-enter')!.canonicalJSON; // 由条目生成的规范 JSON
const imported = importMotion(json, { migrate: true });
const report = engine.negotiateMotion(imported.document);
if (report.compatible) engine.motion.play(imported.document);
```

当前迁移器只显式支持 1.0→1.1（保留原轨道与 provenance，并标注迁移 tag）；其它版本不猜测、默认不迁移。内置 Renderer 目前仅确认基础图形/变换/不透明度以及对该 Adapter 可证明的文字/图片/裁剪路径；shader/filter/native morph 保守报告不支持，未知不等于支持。完整 adapter×浏览器×设备兼容性矩阵仍待持续验证。详见 [资产包](<packages/motion-assets/README.md>) 与 [能力协商包](<packages/motion-capabilities/README.md>)。

风险：每帧仍遍历 Scene 同步，尚未做子树脏标记；长场景性能未基准测试。图片暂不共享纹理缓存。Context lost/recovery、跨设备 GPU 差异、WebGPU 特效一致性仍待后续处理。
