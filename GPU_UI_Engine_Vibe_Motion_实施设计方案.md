# GPU UI Engine：基于 PixiJS + 自研 UI 引擎 + WebGL/WebGPU 的实施设计方案

> 版本 1.2 · UI to GPU Compiler 方向讨论稿
>
> 更新日期 2026-12-01
>
> 项目定位：面向 Web 的 GPU 驱动 UI 渲染与动效引擎  
> 核心技术：TypeScript、PixiJS、WebGL2、WebGPU、Motion IR、AI Motion Authoring  
> 设计原则：运行时确定性、动画可组合、渲染后端可替换、AI 生成受约束、DOM 与 GPU 混合协作

---

## 0. 执行摘要

**已选产品路线 B（编译器处于规划阶段）**：开发者用 HTML/CSS 或框架组件编写页面。浏览器完成排版后，UI to GPU Compiler 将选定区域的可绘制内容转换为 Scene 节点，并将组件标记绑定到节点。手写 API 和未来的 AI 工作流仍产出 Motion IR，由同一个 Runtime 驱动 GPU 动画。

标记区域的第一帧可见内容由 GPU 绘制。浏览器负责布局，GPU 场景承载静态显示、后续内容更新和动画。首个验证对象建议采用普通 Web 商品卡片，观察首帧、价格更新、滚动与缩放，再验证卡片展开为详情后的 GPU 场景交接。[编译器方向讨论稿](<docs/UI_to_GPU_Compiler_方向讨论稿.md>)

下列条目及后续章节记录 Phase 0–5 已交付的运行时与原路线设计。编译器提案另用 C0–C5 描述待验证工作。原运行时的分工如下。

- 组件在逻辑上仍然是 Button、Dialog、Card、Menu、Input 等 UI 组件。
- 视觉层由 Canvas 中的场景图绘制，主要使用 PixiJS 提供的 GPU 渲染能力。
- 布局、组件状态、事件命中、动画编排、形变过渡、特效参数由自研引擎管理。
- WebGL2 是第一阶段生产渲染后端；WebGPU 作为可选后端逐步接入。
- DOM 不承担主要视觉绘制，但保留输入法、文本编辑、无障碍、文本选择、原生表单等适合浏览器的能力。
- Vibe Motion 的理念用于“自然语言描述 → 动效设计 → 结构化动画代码/数据 → 预览与迭代”，而不是把 Remotion 视频运行时直接塞进 UI。

最终目标是：**开发者可以像使用组件库一样构建 UI，也可以像使用动效软件一样定义组件的运动、形变、材质和转场。**

### 0.0 Motion IR 优先的工程约束（Phase 0–5 基础落地）

Motion IR 是整个项目的核心可保存资产，不仅是 AI 输出格式。开发者手写动画 API 与 Vibe Motion 的自然语言创作工作流，都必须产出同一个 MotionDocument，并进入同一 Validator、目标绑定与 Runtime。动画执行器不根据 manual / ai 来源分支，不允许手写 API 绕过协议另建 Pixi Ticker 动画。

```text
开发者手写动画 API ── 编译 ─┐
                           ├─ Motion IR → Validator → Motion Runtime → Scene → GPU
AI / Vibe Motion ── 生成 ───┘
```

当前完成 Phase 0/1：pnpm monorepo、Engine Core、Scene、Renderer Interface、Pixi Adapter、图元/事件/Resize/DPR、交互 Playground。为避免后续架构返工，已提前实现版本化 IR 类型、JSON Schema、严格校验和 defineMotion 手写数据入口；这是 Phase 1 的窄协议预览，不等于 Phase 5 完整动画运行时已经完成。这部分已在 Phase 3 进一步扩展为统一动画运行时；复杂效果与 AI 生成仍按后续阶段交付，Morph MVP 状态见下文。

Phase 2 已落地基础 measure/arrange（Absolute/Stack/Row/Column、padding/gap/align/min/max/auto/fill）、独立世界矩阵与圆角命中、统一 Pointer/键盘输入、Canvas Button 状态及最后激活源追踪。布局位置与视觉偏移分离；转场事务冻结来源与目标的几何数据，支持单次消费/取消和异步期间不串源。尚未捕获 GPU 视觉快照或播放转化动画。布局当前完整重排，文本测量、无障碍代理树、布局缓存与完整浏览器排版仍有明确边界。

Phase 3 已实现 IR 驱动的数值/RGB 关键帧 Timeline 与 Tween/Sequence/Parallel 手写编排入口，并接入 Engine 唯一时钟。IR 1.0 保持兼容，1.1 增加解析 Spring、cubicBezier、steps；运行时通过唯一目标解析与封闭属性绑定执行。暂停/恢复/反向/seek/取消/finish、同属性新动画接管、目标卸载取消、布局后尺寸覆盖均有明确语义。Spring 按指定段时长采样且末端精确落值；Repeat/Yoyo、Stagger、Gesture 编排、AI 服务尚未交付，不将 Phase 5 所有任务标为完成。

Phase 4 Morph MVP 已实现：通过 root 相对几何捕获、单共享圆角表面、结构化内容代理与裁剪，把按钮/卡片连续变成目标弹窗/页面表面。动画编译为现有 IR 1.1 并走同一 Runtime；支持内容 Reveal、打开交接、反向关闭、中途反向/取消、Resize 从当前几何继续、卸载清理与 Reduced Motion。首版不提供任意GPU材质纹理捕获、共享子元素逐一匹配、完整router或模态焦点管理；旋转/镜像/非rect形态明确降级为淡入。实际实现边界见 [Morph API](<packages/morph/README.md>)。

Phase 5 资产管理基础已实现：受约束的内存 Preset Registry、对象键规范化 JSON、显式 Motion IR 1.0→1.1 迁移、来源标签/provenance 保留；Renderer 用于能力报告的 feature 字段按实测管线填 true/false/unknown，并与 IR profile 分版本。能力预检返回结构化字段问题、预算/属性/缓动/组合不匹配及 selector 概览，但不执行文档、不解析实时 Scene 目标，也不替代 `MotionRuntime.play()` 的验证与绑定。无隐式存储、网络、自动迁移或“unknown即支持”。

实际接口与运行方式见 [README](<README.md>)；协议边界见 [Motion IR 契约](<specs/motion-ir-contract.md>)；实测与待测范围见 [兼容性记录](<docs/rendering-capabilities.md>)。后文包含 Morph/Effects 的丰富 IR 示例属于目标设计，当前 1.0/1.1 profile 仍会明确拒绝尚未支持的语义属性或效果。

### 0.1 核心场景

用户点击一个按钮，按钮本身连续变成一个弹窗：

1. 点击发生，按钮进入 `opening` 状态。
2. 引擎捕获按钮当前的视觉快照、几何边界、圆角、背景、阴影和内容。
3. 引擎计算弹窗目标几何形态。
4. 按钮与弹窗共享一个过渡视觉节点，连续插值位置、尺寸、圆角、裁剪、颜色和阴影。
5. 弹窗内部标题、表单、按钮等内容按时间线出现。
6. 动画结束后，视觉节点交接给弹窗正常场景节点。
7. 关闭时反向执行，弹窗收缩回触发按钮，或者执行另一个指定的关闭动效。

用户感受到的是一个对象连续变化，而不是两个 DOM 元素互相淡入淡出。

### 0.2 技术决策摘要

| 领域 | 决策 |
|---|---|
| 主渲染 | PixiJS |
| 第一生产后端 | WebGL2 |
| 后续后端 | WebGPU |
| UI 组件模型 | 自研 retained-mode scene graph |
| 布局 | 自研布局抽象，参考 Yoga/Flexbox 思想 |
| 动画 | 自研 Timeline + Tween + Spring + Gesture |
| 形变 | 自研 Morph Transition |
| 特效 | Shader/Filter/RenderTexture |
| AI 动效生成 | Prompt → Motion Spec → Motion IR → Runtime |
| AI 输出 | 受约束 JSON/DSL，不允许任意 JS 直接执行 |
| DOM | 输入、编辑、无障碍、原生浏览器能力的辅助层 |
| 开发语言 | TypeScript |
| 构建 | Vite + pnpm workspace |
| 测试 | Vitest + Playwright + 截图/帧差测试 |

---

# 1. Vibe Motion 如何融入 UI Engine

## 1.1 对 Vibe Motion 的理解

Vibe Motion 的核心工作方式是通过自然语言描述动画意图，再由 AI 生成程序化动态图形代码，并进行预览和迭代。其公开项目方向包括：

- 基于 Remotion 的 2D 程序化视频和动态图形工作流。
- 基于 Three.js 的 3D 动画工作流。
- 面向 AI Agent 的动效 Skills。
- 自动化分镜、镜头和动态图形生产流程。

参考：
- Vibe Motion GitHub 组织：https://github.com/vibe-motion
- Vibe Motion 项目说明：https://github.com/vibe-motion
- Remotion：https://www.remotion.dev/
- Three.js：https://threejs.org/

## 1.2 不应该直接复用的部分

Remotion 的主要目标是按时间生成视频帧、预览和导出视频。UI Engine 的目标则是实时响应用户输入、状态变化、布局变化和手势。

两者有交集，但不是同一个运行环境。

不建议：
- 在每个 UI 动画中启动 Remotion。
- 把 AI 生成的 React/JSX 直接作为 UI 组件运行。
- 把 MP4/GIF 当成所有组件动效的默认实现。
- 让 AI 自由生成 WebGL Shader 并在生产环境直接执行。
- 让动画依赖固定视频帧，而忽略真实布局、用户输入和设备尺寸。

## 1.3 推荐的结合方式

把 Vibe Motion 的“自然语言动效创作流程”抽象成独立的 AI Motion Authoring 层：

```text
自然语言需求
    |
    v
AI Motion Designer
    |
    +--> 动效意图分析
    +--> 场景与对象识别
    +--> 时间线设计
    +--> 运动曲线设计
    +--> 材质与特效选择
    |
    v
Motion Spec（可读的动效规格）
    |
    v
Motion IR（标准动画中间表示）
    |
    v
Validator（结构、类型、能力、安全校验）
    |
    v
Preview Runtime（PixiJS 实时预览）
    |
    v
人工反馈 / AI 迭代
    |
    v
发布为可复用 Motion Preset
    |
    v
UI Engine Runtime
```

**最关键的架构决策：Motion IR 是 AI 创作系统与 UI Engine Runtime 之间的稳定协议。**

未来无论 AI 使用 Claude、Codex、其他模型，还是 Vibe Motion 的 Skills，都只要生成符合 Motion IR 的数据即可。运行时不需要知道动画是由哪个模型创作的。

## 1.4 Motion Authoring 的三种输入方式

1. 自然语言：例如“按钮像液态金属一样膨胀成一个弹窗，边缘有轻微折射”。
2. 参考动画：上传视频、GIF、动图或参考帧，AI 分析节奏、运动路径和视觉风格，再转成 Motion IR。
3. 手动编辑：开发者在时间线编辑器中调整关键帧、缓动、延迟、材质和参数。

参考视频只用于分析和创作，不要求运行时播放参考视频。

---

# 2. 产品范围与非目标

## 2.1 第一阶段产品范围

第一阶段实现一个可运行的 GPU UI Runtime：

- Canvas 应用挂载。
- 场景树。
- 基础布局。
- Button、Card、Dialog、Popover。
- Pointer 事件和命中测试。
- Tween、Spring、Timeline。
- Button → Dialog Morph。
- 基础 Shader/Filter。
- Motion IR 解析、校验和播放。
- DOM 输入框桥接。
- WebGL2 渲染。
- WebGPU 后端接口预留，不要求首版全部特效等价。

## 2.2 暂不实现

- 完整替代浏览器 DOM。
- 完整网页排版引擎。
- 完整富文本编辑器。
- 任意 HTML/CSS 到 GPU 的无损转换。
- 复杂 3D 场景编辑器。
- AI 自动生成任意可执行 Shader 并直接发布。
- 视频剪辑和视频导出系统。
- 第一版就支持所有浏览器和所有 GPU。

## 2.3 成功标准

MVP 应证明以下能力：

1. 组件不依赖 DOM 绘制也能完成视觉显示。
2. 按钮、卡片和弹窗能够响应鼠标、触控和键盘代理事件。
3. Button → Dialog 的过渡中不存在明显的视觉断裂。
4. 动画能够被暂停、继续、反向、seek 和取消。
5. 同一个 Motion IR 可以由 WebGL 后端执行。
6. DOM 输入层与 Canvas 视觉层可以同步位置、尺寸和焦点。
7. AI 生成的数据经过校验后可以安全预览和保存。
8. 在目标设备上达到明确的帧率和交互延迟目标。

---

# 3. 总体技术架构

## 3.1 分层架构

```text
┌──────────────────────────────────────────────────────────┐
│                    Application Layer                     │
│  App / Page / Component / State / Theme / Accessibility   │
├──────────────────────────────────────────────────────────┤
│                    Component System                      │
│ Button / Dialog / Card / Menu / Tooltip / Input / List   │
├──────────────────────────────────────────────────────────┤
│                       UI Engine                           │
│                                                          │
│ Layout       Scene Graph       State & Lifecycle         │
│ Event        Hit Testing       Focus & Accessibility      │
│ Animation    Morph             Gesture                   │
│ Effects      Text              Resource Management        │
├──────────────────────────────────────────────────────────┤
│                 Rendering Abstraction                     │
│      DisplayObject / Graphics / Texture / Filter          │
├─────────────────────────┬────────────────────────────────┤
│       Pixi WebGL2       │       Pixi WebGPU               │
├─────────────────────────┴────────────────────────────────┤
│                     Browser Platform                      │
│ Canvas / DOM Overlay / Pointer / Resize / Font / GPU      │
└──────────────────────────────────────────────────────────┘

独立创作链路：
Prompt / Reference Video
       ↓
AI Motion Designer + Vibe Motion Skills
       ↓
Motion Spec → Motion IR → Validator
       ↓
Preview / Timeline Editor → Preset Registry
       ↓
UI Engine Runtime
```

## 3.2 关键原则

### 原则 A：组件模型与渲染对象分离

Button 是逻辑组件，不应该直接继承 PixiJS Graphics 或 Sprite。

建议：

```text
ButtonComponent
  ├── props
  ├── state
  ├── events
  ├── layoutNode
  └── visualNode
        └── Renderer Adapter
              └── Pixi Container / Graphics / Text
```

这样可以避免业务组件被 PixiJS API 锁定。

### 原则 B：统一场景图

所有可视组件都映射到自研 Scene Node：

```ts
interface UINode {
  id: string;
  type: string;
  parent?: UINode;
  children: UINode[];

  layout: LayoutBox;
  transform: Transform;
  style: VisualStyle;

  visible: boolean;
  opacity: number;
  zIndex: number;

  state: string;
  metadata?: Record<string, unknown>;
}
```

Scene Graph 是逻辑真相来源。PixiJS 对象只是渲染投影，不是业务状态的唯一存储。

### 原则 C：动画系统与渲染后端无关

动画只修改 UI Engine 的可动画属性；渲染器读取变化后的节点并绘制。

不要让 Motion IR 直接操作 PixiJS 的内部对象。

### 原则 D：逻辑时钟统一

动画时间、手势进度、弹簧积分、时间线编排统一由 Engine Clock 管理。

避免每个组件单独使用 `requestAnimationFrame` 或各自的计时器。

---

# 4. Monorepo 工程结构

建议使用 pnpm workspace：

```text
gpu-ui-engine/
├── apps/
│   ├── playground/              # 组件与动效预览站
│   ├── motion-studio/            # 动效编辑器，后续实现
│   └── docs/                     # 文档站
│
├── packages/
│   ├── core/                     # UI Engine 核心、生命周期、时钟
│   ├── scene/                    # Scene Graph、节点、变换
│   ├── layout/                   # 布局引擎
│   ├── renderer-core/             # 渲染抽象接口
│   ├── renderer-pixi/             # PixiJS 适配
│   ├── animation/                 # Tween、Spring、Timeline
│   ├── morph/                     # Morph Transition
│   ├── effects/                   # Shader、Filter、材质
│   ├── interaction/               # Pointer、Hit Test、Gesture
│   ├── text/                      # 文本测量和绘制
│   ├── dom-bridge/                # DOM 输入与无障碍桥接
│   ├── components/                # Button、Dialog、Card 等
│   ├── motion-ir/                 # Motion IR 类型、Schema、Validator
│   ├── motion-runtime/            # Motion IR 执行器
│   ├── motion-presets/            # 内置动效预设
│   ├── ai-motion/                 # Prompt 转 Motion Spec/IR 的服务端接口
│   └── devtools/                  # Inspector、性能面板
│
├── examples/
│   ├── button-dialog-morph/
│   ├── liquid-glass/
│   ├── card-detail-transition/
│   └── gesture-sheet/
│
├── specs/
│   ├── motion-ir.schema.json
│   ├── component-contract.md
│   └── renderer-contract.md
│
├── pnpm-workspace.yaml
├── package.json
├── tsconfig.base.json
└── README.md
```

依赖方向必须单向，避免循环依赖：

```text
core ← scene ← layout
core ← animation
core ← interaction
renderer-core ← renderer-pixi
scene + layout + animation + interaction + renderer-core
                    ↓
                 components
motion-ir → motion-runtime → animation + scene + effects
ai-motion → motion-ir（服务端/工具链）
```

`core` 不允许依赖 `renderer-pixi`。`components` 不允许直接操作 WebGL context。

---

# 5. 核心模块详细设计

## 5.1 Core Runtime

职责：

- 创建和销毁 Engine。
- 管理组件树和场景树。
- 管理帧循环。
- 统一调度布局、动画、事件和渲染。
- 处理 Resize、DPR、Visibility。
- 管理插件和资源生命周期。

建议 API：

```ts
const engine = await createEngine({
  canvas,
  renderer: {
    preference: ['webgl', 'webgpu'],
    antialias: true,
    resolution: window.devicePixelRatio,
  },
  performance: {
    maxDpr: 2,
    targetFps: 60,
  },
});

engine.mount(root);
engine.destroy();
```

注意：PixiJS 当前文档将 WebGL/WebGL2 标为稳定且推荐生产使用；WebGPU 虽已具备较完整功能，但浏览器实现差异仍存在。因此首版默认 WebGL2，WebGPU 作为 opt-in 或实验后端，并提供降级策略。  
参考：https://pixijs.com/guides/components/renderers/

## 5.2 Scene Graph

建议节点类型：

- `ContainerNode`：容器。
- `ShapeNode`：矩形、圆角矩形、圆形、自定义路径。
- `TextNode`：文本。
- `ImageNode`：图片。
- `SpriteNode`：精灵。
- `EffectNode`：特效节点。
- `PortalNode`：跨层渲染或弹层。
- `DOMNode`：DOM Overlay 的逻辑代理。
- `MorphNode`：过渡期间的共享视觉对象。

节点至少维护：

```ts
interface Transform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  pivotX: number;
  pivotY: number;
}

interface LayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
}

interface VisualStyle {
  fill?: Color;
  stroke?: StrokeStyle;
  radius?: CornerRadius;
  opacity?: number;
  shadow?: ShadowStyle;
  blur?: number;
  clip?: ClipShape;
}
```

必须区分：
- Layout Bounds：布局计算后的盒子。
- Local Transform：节点自身变换。
- World Transform：累计父级变换。
- Visual Bounds：实际绘制边界，可能包含阴影、滤镜外扩。
- Hit Bounds：事件命中区域。

不要默认这些边界完全相同。

## 5.3 Layout Engine

首版只实现必要布局，不要试图一次性复刻浏览器 CSS：

MVP 支持：
- Absolute。
- Stack/Overlay。
- Horizontal Flex。
- Vertical Flex。
- Padding。
- Gap。
- Align。
- Min/Max Size。
- Intrinsic Size。

后续：
- Grid。
- 百分比尺寸。
- 文本换行驱动尺寸。
- Constraint Layout。
- 虚拟列表。

布局流程：

```text
Measure
  ↓
Resolve Constraints
  ↓
Arrange
  ↓
World Transform Update
  ↓
Visual Bounds Update
  ↓
Hit Test Index Update
```

布局计算尽量采用脏标记：
- `layoutDirty`
- `transformDirty`
- `paintDirty`
- `hitTestDirty`

只有受影响的子树才重新计算。

## 5.4 Renderer Abstraction

自研渲染接口，不允许上层直接依赖 PixiJS：

```ts
interface Renderer {
  init(options: RendererOptions): Promise<void>;
  resize(width: number, height: number, dpr: number): void;
  render(scene: RenderScene): void;
  createGraphics(): GraphicsHandle;
  createText(options: TextOptions): TextHandle;
  createTexture(source: TextureSource): TextureHandle;
  createContainer(): ContainerHandle;
  createFilter(descriptor: FilterDescriptor): FilterHandle;
  destroy(): void;
}
```

PixiJS Adapter 负责把自研节点映射到 PixiJS Container、Graphics、Sprite、Text、Filter 等对象。

建议采用“增量同步”而不是每帧销毁重建：
- 节点首次创建时创建 Pixi 对象。
- 属性变化时只更新对应字段。
- 节点销毁时释放 GPU/CPU 资源。
- 场景结构变化时才更新父子关系。

## 5.5 Interaction Engine

事件类型：

- Pointer Down / Move / Up / Cancel。
- Click。
- Wheel。
- Keyboard。
- Focus / Blur。
- Drag。
- Pan。
- Pinch。
- Long Press。

事件命中建议：
1. 使用空间索引快速筛选候选节点。
2. 按 zIndex 和渲染顺序逆序检测。
3. 将屏幕坐标转换到节点局部坐标。
4. 做矩形、圆角矩形或路径精确命中。
5. 触发 Capture / Target / Bubble 阶段。

空间索引初期可用简单网格或 R-Tree；节点数量较少时先用脏矩形和分层遍历，避免过早优化。

## 5.6 Animation Engine

动画引擎是核心基础设施，不应只是 PixiJS ticker 上的几个 Tween。

必须支持：

- Tween：从 A 到 B 的插值。
- Spring：弹簧物理动画。
- Keyframes：关键帧。
- Timeline：多动画编排。
- Sequence：顺序播放。
- Parallel：并行播放。
- Stagger：交错播放。
- Delay：延迟。
- Repeat / Yoyo。
- Reverse。
- Pause / Resume。
- Seek。
- Cancel。
- Finish。
- Gesture-driven progress。

统一接口：

```ts
interface AnimationHandle {
  play(): void;
  pause(): void;
  resume(): void;
  reverse(): void;
  seek(progress: number): void;
  cancel(): void;
  finish(): void;
  readonly progress: number;
  readonly status: 'idle' | 'running' | 'paused' | 'finished' | 'cancelled';
}
```

缓动：
- linear。
- easeIn / easeOut / easeInOut。
- cubicBezier。
- steps。
- spring。

弹簧参数建议暴露：
- stiffness。
- damping。
- mass。
- initialVelocity。
- restSpeed。
- restDelta。

注意：弹簧应采用稳定的时间步长或解析解，避免不同刷新率导致明显不同的运动结果。

---

# 6. Morph Transition：核心差异化能力

## 6.1 设计目标

Morph 不是简单的两个节点同时缩放或淡入淡出，而是将两个组件的视觉表现映射到一个临时过渡节点。

```text
Source Component ─┐
                  ├── Morph Transition Node ──> Target Component
Target Component ─┘
```

Morph Node 在动画期间拥有视觉控制权，源和目标组件在逻辑上仍然存在，但其原始视觉输出可以临时隐藏。

## 6.2 Morph 的阶段

### 阶段 1：Capture

捕获源节点：
- 世界坐标边界。
- 局部坐标边界。
- 圆角。
- 填充颜色/渐变。
- 描边。
- 阴影。
- 透明度。
- 裁剪区域。
- 内容快照或可继续渲染的子树。
- 文本和图片资源引用。

捕获目标节点的对应属性。

### 阶段 2：Normalize

将源和目标的属性转为统一的 Morph Geometry：

```ts
interface MorphGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: [number, number, number, number];
  opacity: number;
  rotation: number;
  background: ColorOrGradient;
  shadow: ShadowStyle;
  clip: ClipDescriptor;
}
```

### 阶段 3：Interpolate

对可插值属性进行统一插值：

- x / y。
- width / height。
- radius。
- rotation。
- opacity。
- color / gradient stops。
- shadow blur / spread / offset。
- clip path 参数。
- corner smoothing（如果形状支持）。

对不适合直接插值的属性使用专门策略：
- 图片内容：纹理交叉渐变或内容裁剪。
- 文本内容：共享文本保持、淡入淡出或字符级动画。
- 不同拓扑的路径：先转为兼容路径，或采用纹理过渡。
- 阴影：分层混合，不强行把所有阴影转为单一数值。

### 阶段 4：Content Reveal

弹窗内容独立编排时间线：

```text
0ms    容器开始扩展
120ms  标题开始出现
220ms  正文开始出现
300ms  输入框开始出现
380ms  操作按钮出现
600ms  Morph 完成
```

内容动画不应该改变 Morph 主体的几何运动，避免时间线互相干扰。

### 阶段 5：Handoff

Morph 完成后：
- 隐藏 MorphNode。
- 显示目标节点。
- 恢复目标节点交互。
- 将焦点转移到弹窗合适的位置。
- 清理临时纹理和快照。

关闭时可使用反向 Morph，或使用独立的 close transition。

## 6.3 API 设计

```ts
await engine.morph.open({
  from: triggerButton,
  to: dialog,
  duration: 620,
  easing: {
    type: 'spring',
    stiffness: 280,
    damping: 30,
    mass: 1,
  },
  properties: [
    'bounds',
    'radius',
    'background',
    'shadow',
    'clip',
  ],
  content: {
    selector: '[data-role="dialog-content"]',
    reveal: 'stagger',
    delay: 140,
    duration: 260,
  },
});
```

声明式用法：

```ts
<Button
  morphId="create-task"
  onPress={() => dialog.open()}
/>

<Dialog
  morphId="create-task"
  transition="morph"
>
  <DialogContent />
</Dialog>
```

`morphId` 是共享元素匹配键，不是 DOM id。

## 6.4 全元素连续转化：Universal Element Transformation（新增产品规划）

### 产品目标

任意可视元素都可以成为另一个元素的转化起点，不局限于 Button → Dialog。用户最后一次**触发本次展示动作**的元素，应延续为最新展示的目标元素，让用户感知到对象在扩展、收缩或重新组织，而不是旧对象消失、新对象突然出现。

典型场景：
- 点击卡片进入详情：卡片的表面扩展为详情页面，图片、标题等共享内容连续移动到目标位置，页面其余内容随后出现。
- 点击按钮打开弹窗：按钮连续扩展为弹窗主体，标签交接给标题或渐隐，弹窗内容分阶段显示。
- 点击列表项打开侧栏：列表项的视觉身份延续为侧栏容器与标题。
- 图片展开为预览、图标扩展为菜单、卡片转为另一张卡片、弹窗转为页面，都使用相同的转化抽象。
- 返回或关闭时，优先逆向回到原触发元素；原元素不再可用时采用明确的降级过渡。

“最新展示”包括从隐藏状态进入的目标，也包括路由切换后挂载的页面；不是每新增一个装饰节点都启动一次转化。多个节点同时出现时，由应用声明一个主要转化目标，其余节点作为内容 Reveal 或共享子元素编排。

### 交互源追踪与转场事务

1. Interaction 层记录指针按下/激活的目标节点、事件时间和 Engine/页面作用域；鼠标悬停、移动不覆盖激活源。键盘 Enter/Space、触控激活采用同样规则。
2. 当激活行为发起页面导航、弹窗打开或其他展示动作时，创建 Transition Transaction，将事件的源节点与本次动作绑定。异步加载结束后继续使用该事务的源，不能被之后其他点击串改。
3. 源优先级为：显式 `from` → 事务绑定的激活源 → 当前作用域内有效的最后激活源。没有有效源时使用普通 Enter，不从任意历史点击猜测。
4. 点击文本/图标等装饰子节点时，沿 Scene 祖先查找声明的转化宿主（如卡片），避免误将整页从一个文字碎片展开。应用可以显式指定宿主，嵌套交互控件拥有自己的事务。
5. 页面或弹层准备目标布局后，事务以显式 `to` 或匹配键绑定主要目标，捕获两端几何与内容。目标不可见但已测量时可以参与；未准备好则保留源快照并等待有限超时。
6. 临时 Transition Layer 跨越源/目标页面的挂载周期，持有过渡视觉控制权；目标准备好且交接完成后才释放源快照和临时资源。业务导航与逻辑状态由应用管理，动画不能代替路由。
7. 同一动作只消费一次事务。快速点击、导航取消、目标加载失败、节点卸载均需取消或从当前视觉状态重定向；跨 Engine 的对象不直接共享 GPU 资源。

### 任意元素之间的统一映射

转化单位为 `Visual Snapshot / Morph Geometry / Shared Content Mapping`，而不是某个组件类。组件类型不同不阻止发起转场；运行时基于实际能力选择映射策略：

| 转化内容 | 优先策略 | 无法连续映射时 |
|---|---|---|
| 位置、尺寸、圆角、颜色、透明度 | 统一几何与材质插值 | 保留几何主体，降级不兼容属性 |
| 图片、标题、图标等共享子元素 | 显式 shared key 一对一映射，保持身份 | 裁剪或纹理交叉渐变 |
| 文本、表单、不同内容结构 | 稳定主体几何，独立内容退出/进入 | 淡入淡出后交接 DOM/焦点 |
| 不兼容的路径拓扑或材质 | 兼容路径归一化或快照过渡 | 受控交叉渐变 |

所有元素可以参与转化，不承诺任意内容拓扑都能直接逐点插值。匹配键冲突、一个源对应多个目标等歧义必须校验失败或要求显式主目标，不能随机选取。首版先实现单源 → 单目标与少量共享子元素，多源合并/单源拆分作为后续扩展。

### Motion IR 与统一执行链路

手写 API 和 AI 工作流都描述“源、目标、共享内容、阶段、预算与降级策略”，并编译为同一种版本化 Motion IR。IR 保持 JSON 数据形态，不能携带事件对象、Node 引用、任意回调或 Shader。

`lastInteraction` 是**未来待设计的语义源绑定能力**：由 Runtime 在编译/绑定阶段解析为事务内确定的节点或快照，并检查场景归属、生命周期与能力；AI 只能引用应用授权的目标与语义绑定。录制/重放需要保存解析后的绑定与布局快照，不能依赖播放时全局“最后点击”的可变状态。

完整链路为：交互 → 转场事务 → 手写定义或 AI Motion IR → 同一 Validator → 目标与属性绑定 → Timeline/Morph Runtime → Transition Layer → 目标场景交接。

当前 Phase 1 的 Motion IR profile **尚不接受此语义绑定、转场事务或 morph.progress**。实现时须先更新协议、Schema、Validator、能力声明与版本迁移策略，再开放 API；不得把规划字段写入现有 1.0 文档后静默忽略。

### 排期与验收

- Phase 2：补充激活源追踪、转化宿主声明与事务关联的交互基础。
- Phase 4：将 Button → Dialog Morph 扩展为通用单源 → 单目标；增加 Card → Page、路由过渡层、共享子元素映射、中断/返回策略。
- Phase 5：补充 IR 的转场描述、语义源绑定、能力校验与可重放记录；与手写 API 共用执行器。
- Phase 6：让 Vibe Motion 依据这些能力生成配置，支持“让刚点击的元素变成新页面”等自然语言意图。

验收需覆盖：卡片 → 页面、按钮 → 弹窗、不同类型元素互转；快速连续点击不串源；异步页面仍绑定原激活源；返回能恢复身份；中途取消/反向与 Resize 不闪断；未找到源、资源失败、Reduced Motion 均有安全降级；手写与 AI 导入的等价 IR 在相同布局和时钟下产生一致结果。

此节总体仍是长期产品规划。**Phase 2 已完成激活源与单次消费几何事务；Phase 4 已实现单表面 Transition Layer/Morph 播放与结构内容交接。GPU材质快照、匹配子元素、正式router生命周期及任意形态互转尚未完成**。

## 6.5 失败与降级

必须处理：
- 源节点已被销毁。
- 目标节点不可见。
- 两个节点不在同一个 Engine。
- 动画中窗口尺寸变化。
- 动画中目标布局改变。
- 图片纹理尚未加载。
- 用户连续点击触发重复开关。
- 页面切换导致节点卸载。

降级策略：
1. 优先使用完整几何 Morph。
2. 不支持的属性使用淡入淡出或交叉渐变。
3. 找不到源节点时使用普通 Dialog Enter 动画。
4. `prefers-reduced-motion` 开启时使用短淡入或直接切换。

---

# 7. Motion IR：AI 与运行时之间的标准协议

这是整个方案最重要的接口设计。

## 7.1 设计目标

Motion IR 必须：
- 与 PixiJS 无关。
- 与 WebGL/WebGPU 无关。
- 与 AI 模型无关。
- 可序列化为 JSON。
- 可校验。
- 可版本化。
- 可预览。
- 可编辑。
- 可暂停、反向、seek。
- 可限制执行能力。
- 可以映射到多个组件。

## 7.2 建议结构

```ts
interface MotionDocument {
  schemaVersion: '1.0';
  id: string;
  name: string;
  description?: string;

  metadata: {
    author?: string;
    createdAt?: string;
    tags?: string[];
    source?: 'manual' | 'ai' | 'imported';
  };

  defaults: {
    duration: number;
    easing: EasingSpec;
  };

  targets: MotionTarget[];
  timeline: TimelineTrack[];
  effects?: EffectSpec[];
}
```

目标对象：

```ts
interface MotionTarget {
  id: string;
  selector: {
    type: 'componentId' | 'morphId' | 'role';
    value: string;
  };
}
```

时间线轨道：

```ts
interface TimelineTrack {
  id: string;
  targetId: string;
  property: string;
  keyframes: Keyframe[];
  composite?: 'replace' | 'add' | 'multiply';
}

interface Keyframe {
  at: number;             // 0~1，相对时间
  value: unknown;
  easing?: EasingSpec;
}
```

缓动：

```ts
type EasingSpec =
  | { type: 'linear' }
  | { type: 'preset'; name: string }
  | { type: 'cubicBezier'; x1: number; y1: number; x2: number; y2: number }
  | {
      type: 'spring';
      stiffness: number;
      damping: number;
      mass: number;
      initialVelocity?: number;
    };
```

## 7.3 Motion IR 示例：按钮变弹窗

```json
{
  "schemaVersion": "1.0",
  "id": "button-to-dialog",
  "name": "Button expands into dialog",
  "description": "The trigger button continuously morphs into a dialog.",
  "metadata": {
    "source": "ai",
    "tags": ["morph", "dialog", "shared-element"]
  },
  "defaults": {
    "duration": 620,
    "easing": {
      "type": "spring",
      "stiffness": 280,
      "damping": 30,
      "mass": 1
    }
  },
  "targets": [
    {
      "id": "surface",
      "selector": {
        "type": "morphId",
        "value": "create-task"
      }
    },
    {
      "id": "dialog-title",
      "selector": {
        "type": "role",
        "value": "dialog-title"
      }
    },
    {
      "id": "dialog-content",
      "selector": {
        "type": "role",
        "value": "dialog-content"
      }
    }
  ],
  "timeline": [
    {
      "id": "surface-bounds",
      "targetId": "surface",
      "property": "morph.progress",
      "keyframes": [
        { "at": 0, "value": 0 },
        { "at": 1, "value": 1 }
      ]
    },
    {
      "id": "title-opacity",
      "targetId": "dialog-title",
      "property": "opacity",
      "keyframes": [
        { "at": 0, "value": 0 },
        { "at": 0.35, "value": 0 },
        { "at": 0.75, "value": 1 }
      ]
    },
    {
      "id": "content-opacity",
      "targetId": "dialog-content",
      "property": "opacity",
      "keyframes": [
        { "at": 0, "value": 0 },
        { "at": 0.48, "value": 0 },
        { "at": 1, "value": 1 }
      ]
    }
  ],
  "effects": []
}
```

说明：示例中的 `morph.progress` 是语义属性，运行时必须确认目标存在合法 Morph Controller；不能允许 IR 随意访问任意对象属性。

## 7.4 属性注册表

不要允许 IR 写入任意属性路径。建立 Property Registry：

```ts
interface MotionPropertyDefinition {
  name: string;
  valueType: 'number' | 'color' | 'vector2' | 'radius' | 'boolean';
  interpolator: string;
  validate(value: unknown): boolean;
  apply(target: UINode, value: unknown): void;
}
```

内置可动画属性：
- transform.x
- transform.y
- transform.scaleX
- transform.scaleY
- transform.rotation
- bounds.width
- bounds.height
- opacity
- radius
- fill.color
- shadow.blur
- shadow.offsetX
- shadow.offsetY
- clip.progress
- morph.progress
- filter.intensity（仅允许注册的 Filter）

## 7.5 IR 校验

校验项目：
- schemaVersion 是否支持。
- 节点 ID 是否存在。
- 属性是否在注册表。
- 值类型是否合法。
- 数值范围是否合法。
- duration 和 delay 是否有上限。
- 关键帧是否排序。
- 特效是否在白名单。
- Shader 是否为已注册名称。
- 纹理资源是否可访问。
- 动画总节点数是否超过限制。
- 嵌套时间线深度是否超过限制。

AI 生成的 Motion IR 只能被当作不可信输入。

---

# 8. AI Motion Designer：Vibe Motion 工作流

## 8.1 AI 生成链路

```text
用户输入：
“让这个按钮像液态玻璃一样膨胀成弹窗”

       ↓

1. Intent Parser
   识别源对象、目标对象、风格、时长、动作

       ↓

2. Motion Planner
   设计动作阶段和时间线

       ↓

3. Capability Resolver
   检查引擎支持哪些动作和效果

       ↓

4. Motion IR Generator
   生成标准 JSON

       ↓

5. Validator
   校验结构、属性、范围、资源

       ↓

6. Preview Runtime
   在 PixiJS Canvas 中实时播放

       ↓

7. AI Critic / Human Review
   检查节奏、连续性、视觉层级

       ↓

8. Save Preset
   保存为可复用动效
```

## 8.2 Motion Spec：先设计，再生成 IR

建议 AI 不要一步直接生成最终 IR。先生成一份人类可读的 Motion Spec：

```yaml
name: Liquid Glass Button To Dialog

intent:
  source: create-button
  target: create-dialog
  transition: shared-element-morph

style:
  material: liquid-glass
  mood: premium
  intensity: subtle

timing:
  total: 620ms
  mainMotion: 0-620ms
  contentReveal: 180-620ms

stages:
  - name: expand
    range: 0-0.55
    description: button expands toward dialog bounds

  - name: settle
    range: 0.55-1.0
    description: corners and shadow settle into final shape

  - name: reveal-content
    range: 0.3-1.0
    description: title and content appear in staggered order

constraints:
  no-layout-jump: true
  preserve-trigger-identity: true
  reduced-motion-fallback: true
```

再把 Motion Spec 编译成 Motion IR。

## 8.3 Prompt 模板

建议给 AI 一份固定 System Prompt：

```text
You are a motion designer for a GPU-based UI engine.

Your task is to convert natural-language animation requests into
a Motion Spec and then a valid Motion IR document.

Rules:
1. Never generate arbitrary JavaScript or executable code.
2. Only use registered targets, properties, easing functions and effects.
3. Preserve source-target visual continuity for shared-element transitions.
4. Keep layout changes separate from visual interpolation.
5. Use normalized timeline positions from 0 to 1.
6. Prefer subtle, physically plausible motion over excessive bouncing.
7. Include reduced-motion behavior.
8. Respect duration and effect budgets.
9. If an effect is unsupported, select a safe fallback.
10. Return schema-valid JSON only for the final Motion IR.
```

## 8.4 Vibe Motion Skills 的使用建议

可以借鉴 Vibe Motion 的 Agent Skills 组织方式，把动效知识拆成可组合技能：

```text
motion-skills/
├── motion-principles/
├── shared-element-transition/
├── button-dialog-morph/
├── card-detail-transition/
├── liquid-glass/
├── spring-physics/
├── kinetic-typography/
├── particle-transition/
├── shader-effects/
├── gesture-driven-motion/
└── accessibility-motion/
```

每个 Skill 包含：
- 适用场景。
- 动效设计原则。
- 推荐时长。
- 推荐缓动。
- 支持的 IR 属性。
- 反例。
- 示例 IR。
- 降级策略。

AI 通过技能组合设计动画，而不是每次从零猜测。

## 8.5 AI 迭代方式

用户反馈：
- “太慢了”
- “弹性再明显一点”
- “不要那么果冻”
- “标题晚一点出现”
- “背景模糊减弱”
- “关闭动画也要反向回到按钮”

AI 不应重写整个项目代码。应当对 Motion Spec/IR 做局部 Patch：

```json
{
  "patches": [
    {
      "op": "replace",
      "path": "/defaults/duration",
      "value": 520
    },
    {
      "op": "replace",
      "path": "/effects/0/params/intensity",
      "value": 0.18
    }
  ]
}
```

Patch 应先校验，再应用；需要保留历史版本和一键回滚。

---

# 9. Shader 与特效系统

## 9.1 设计目标

效果系统应当是可注册、可组合、可预算的，不允许组件任意创建无约束的 GPU 程序。

首批效果：
- Gaussian Blur。
- Drop Shadow。
- Inner Shadow（后续）。
- Displacement。
- Noise。
- Liquid Distortion。
- Glass Refraction（需要背景采样策略）。
- Glow。
- Gradient。
- Mask / Clip。
- Dissolve。
- Ripple。
- Chromatic Aberration（谨慎使用）。

## 9.2 Effect Descriptor

```ts
interface EffectDescriptor {
  id: string;
  type: string;
  enabled: boolean;
  params: Record<string, number | string | boolean>;
  quality?: 'low' | 'medium' | 'high';
}
```

运行时通过 Registry 查找效果实现：

```ts
effectRegistry.register('liquid-distortion', {
  schema: {
    intensity: { type: 'number', min: 0, max: 1 },
    frequency: { type: 'number', min: 0.1, max: 20 },
    speed: { type: 'number', min: 0, max: 3 }
  },
  create: renderer => new LiquidDistortionEffect(renderer)
});
```

IR 只能引用已注册的 `type`，不能直接携带任意 Shader 源码。

## 9.3 背景折射与 Liquid Glass 的现实约束

玻璃效果不只是给组件加一个 blur：
- 需要采样背景内容。
- 需要定义背景 RenderTexture 或 Backdrop Pass。
- 需要控制模糊半径和采样次数。
- 需要考虑透明叠层和混合顺序。
- 需要避免多个玻璃层重复生成昂贵的背景纹理。

建议先做近似玻璃：半透明渐变 + 高光 + 边缘描边 + 轻微位移。真正背景折射作为高级效果。

## 9.4 特效预算

每个效果需要声明：
- 是否需要额外 RenderTexture。
- 是否需要多次 Pass。
- 是否需要背景采样。
- 估算像素成本。
- 低端设备降级方式。

例如：
- Low：不使用背景模糊，保留渐变和描边。
- Medium：小半径模糊。
- High：背景采样 + 位移 + 高光。

---

# 10. DOM Bridge：混合渲染策略

完全 Canvas 化会失去大量浏览器原生能力，因此建议采用 GPU 主视觉 + DOM 辅助交互。

## 10.1 DOM 负责

- Input / Textarea。
- IME 输入法。
- 复杂文本编辑。
- 复制、粘贴和选择。
- 文件选择。
- 原生日期、颜色等输入（按需）。
- 无障碍语义和屏幕阅读器。
- 焦点管理。
- 少量不可替代的原生控件。

## 10.2 Canvas 负责

- Button 外观。
- Card。
- Dialog 背景与容器。
- Menu / Tooltip。
- 图标。
- 动画。
- 视觉文本（非编辑场景）。
- 粒子和 Shader 特效。

## 10.3 Overlay 对齐

DOM Overlay 的位置来自 UI Engine 的 World Bounds：

```ts
const rect = engine.getWorldBounds(inputNode);

domBridge.update(inputId, {
  x: rect.x,
  y: rect.y,
  width: rect.width,
  height: rect.height,
  transform: engine.getWorldTransform(inputNode),
});
```

必须考虑：
- Canvas 在页面中的偏移。
- CSS transform。
- 页面滚动。
- DPR。
- 浏览器缩放。
- 父容器缩放。
- 设备旋转。
- VisualViewport。

输入框在 Morph 期间的策略：
- 如果是弹窗内容输入框，等容器展开到一定程度再创建或显示。
- DOM 输入框在视觉位置稳定后同步显示。
- 避免 DOM 输入框和 Canvas 文本重复绘制。
- 关闭弹窗时合理转移焦点。

---

# 11. 组件 API 设计

组件 API 尽量接近现代声明式 UI，但不暴露 PixiJS 类型。

## 11.1 Button

```tsx
<Button
  id="create-button"
  morphId="create-task"
  variant="primary"
  size="lg"
  onPress={openDialog}
>
  Create task
</Button>
```

## 11.2 Dialog

```tsx
<Dialog
  id="create-dialog"
  morphId="create-task"
  open={open}
  transition="morph"
>
  <DialogHeader>
    <DialogTitle>Create task</DialogTitle>
  </DialogHeader>

  <DialogBody>
    <Input placeholder="Task name" />
  </DialogBody>

  <DialogFooter>
    <Button onPress={closeDialog}>Cancel</Button>
    <Button variant="primary">Create</Button>
  </DialogFooter>
</Dialog>
```

上面 JSX 是建议的开发者 API 形态，不意味着组件内部必须由 React 绘制。第一阶段可先提供原生 TypeScript API；React/Vue 适配器后续实现。

## 11.3 原生 API

```ts
const button = ui.button({
  text: 'Create task',
  variant: 'primary',
  morphId: 'create-task',
});

const dialog = ui.dialog({
  morphId: 'create-task',
  content: createDialogContent(),
});

button.onPress(() => {
  dialog.open({
    transition: 'morph',
    motion: 'liquid-glass-expand',
  });
});
```

## 11.4 组件生命周期

组件至少有：
- create。
- mount。
- measure。
- layout。
- update。
- render。
- unmount。
- destroy。

必须区分 unmount 和 destroy：
- unmount：暂时离开场景树，可能稍后重新挂载。
- destroy：彻底释放资源。

---

# 12. 帧循环与性能设计

## 12.1 推荐帧循环

```text
requestAnimationFrame
        |
        v
Read Input / Events
        |
        v
Update State
        |
        v
Update Animation Clock
        |
        v
Evaluate Timeline / Spring
        |
        v
Resolve Layout (dirty only)
        |
        v
Update World Transforms
        |
        v
Update Hit Test Data
        |
        v
Sync Render Nodes
        |
        v
Render GPU Scene
        |
        v
Update DOM Overlay
```

不要在动画每一帧都重新执行整个组件树的创建和布局。

## 12.2 性能策略

- 静态节点缓存。
- 增量场景同步。
- 脏矩形和局部重绘能力（具体取决于 PixiJS 管线和效果）。
- 纹理图集。
- 字体缓存。
- 对象池。
- 避免每帧分配临时对象。
- 对高频属性使用 typed arrays 或紧凑结构。
- 限制 Filter 和 RenderTexture 数量。
- 降低后台标签页帧率。
- 根据设备 DPR 设置分辨率上限。
- 动画结束后停止不必要的持续渲染。
- 资源销毁和纹理 GC。
- 减少频繁的 GPU/CPU 数据往返。

## 12.3 帧率目标

不要把“GPU 渲染”误解为必然 120 FPS。实际性能受 CPU 布局、JS 执行、纹理上传、GPU Fill Rate、滤镜 Pass 和设备热状态影响。

建议目标：
- 普通 UI：60 FPS。
- 支持高刷设备时争取 90/120 FPS。
- 交互响应：主线程事件处理尽量控制在一个短帧预算内。
- 复杂滤镜场景：允许动态降级质量。
- 页面隐藏：暂停或显著降低动画更新频率。

以 60 FPS 为例，一帧约 16.67ms；120 FPS 约 8.33ms。引擎应为布局、动画、事件、渲染分别建立预算和性能埋点。

## 12.4 性能监控

记录：
- FPS / frame time。
- CPU update time。
- Layout time。
- Render submission time。
- GPU time（若可获得）。
- Draw calls。
- Texture count / memory estimate。
- RenderTexture 数量。
- Filter Pass 数量。
- Active animations。
- Scene node count。
- Long tasks。

---

# 13. WebGL2 / WebGPU 双后端策略

## 13.1 不要同时从零开发两个后端

首版应通过 PixiJS 的渲染器抽象实现双后端能力。

建议顺序：
1. PixiJS WebGL2 跑通完整 UI Engine。
2. 验证场景、动画、Morph、滤镜的后端无关性。
3. 评估 PixiJS WebGPU 后端能力和浏览器覆盖。
4. 接入 WebGPU 测试通道。
5. 对比功能、稳定性、性能和兼容性。
6. 只有在 PixiJS 某些能力不满足需求时，才考虑自研底层 GPU Adapter。

## 13.2 启动策略

```ts
const engine = await createEngine({
  renderer: {
    preference: ['webgl', 'webgpu'],
    fallback: true,
  },
});
```

实际实现应根据 PixiJS 当前版本 API 编写，并通过初始化结果识别真实后端。不要假定配置成功就一定运行在指定后端。

## 13.3 后端一致性测试

同一 Motion IR：
- 在 WebGL2 截取关键帧。
- 在 WebGPU 截取关键帧。
- 对比几何边界、颜色容差、透明混合和滤镜结果。
- 记录后端差异并设置允许误差。
- 对不支持的 Filter 提供降级。

---

# 14. 可访问性、输入和浏览器能力

必须把可访问性当作架构的一部分，而不是最后补丁。

建议：
- 每个可交互 GPU 节点有语义 ID、role、label。
- 维护一棵轻量 Accessibility Tree。
- 可交互节点可通过 DOM 隐藏代理元素暴露给辅助技术。
- 支持 Tab 顺序、Enter、Space、Escape。
- Dialog 打开时管理焦点陷阱和返回焦点。
- 支持 `prefers-reduced-motion`。
- 支持高对比度主题。
- 支持浏览器缩放和文本缩放的合理策略。

对于需要复杂文本编辑的区域，优先使用 DOM，而不是重新实现浏览器输入法和编辑行为。

---

# 15. 安全与稳定性

AI 动效生成系统必须默认不信任模型输出。

安全措施：
1. Motion IR 使用 JSON Schema 或 Zod 校验。
2. 禁止 IR 携带任意 JavaScript。
3. 禁止任意函数名、任意属性路径。
4. Effect 类型必须注册白名单。
5. Shader 只能使用内置或经过审核的程序。
6. 限制动画时长、节点数、轨道数、关键帧数。
7. 限制 Filter Pass 和纹理分辨率。
8. 限制外部资源 URL，资源加载需经过应用策略。
9. 对 Motion IR 做版本管理和签名/来源记录。
10. Preview 与 Production 使用同一 Validator。
11. 失败时回退到安全的默认动画。
12. AI 不能直接修改运行时核心对象或访问业务数据。

建议默认限制（后续通过真实测试调整）：
- 单份 Motion IR 轨道数不超过 100。
- 单轨关键帧不超过 200。
- 总动画时长默认不超过 5 秒，特殊场景可显式放宽。
- 同时运行的高成本滤镜数量设预算。
- 单个效果的参数范围由 Registry 定义。
- 不允许无限 repeat，除非声明为受控循环动画。

---

# 16. 测试方案

## 16.1 单元测试

- Easing 曲线。
- Spring 积分。
- Timeline 排程。
- Motion IR Schema。
- Property Registry。
- Layout 算法。
- World Transform。
- Hit Testing。
- Morph 插值。
- Resource lifecycle。

## 16.2 集成测试

- Button 点击触发 Dialog。
- Morph 打开和关闭。
- 动画中 Resize。
- 动画中节点卸载。
- 连续点击。
- 图片资源未加载。
- DOM Input Overlay 对齐。
- Reduced Motion。
- WebGL 初始化失败降级。

## 16.3 视觉回归测试

关键帧截图：
- 0%。
- 25%。
- 50%。
- 75%。
- 100%。

测试不应只比较像素完全相同。GPU、浏览器、抗锯齿和设备差异可能产生细微差异。采用阈值和区域对比，并重点检查：
- 轮廓是否连续。
- 是否有闪烁。
- 是否有明显跳位。
- 是否出现内容裁切。
- 阴影是否突变。
- 颜色是否异常。

## 16.4 设备测试矩阵

至少测试：
- Windows + Chrome/Edge。
- macOS + Chrome/Safari。
- iOS Safari。
- Android Chrome。
- 集显设备。
- 独显设备。
- WebGPU 可用和不可用环境。

---

# 17. MVP 实施计划

建议按阶段交付，每个阶段都必须有可运行结果。

## Phase 0：技术验证（约 3～5 天）

目标：验证 PixiJS 可以作为稳定渲染底座。

任务：
- 建立 TypeScript + Vite 项目。
- 初始化 PixiJS。
- 创建 Canvas。
- 绘制矩形、圆角矩形、文字、图片。
- 验证 Resize、DPR。
- 验证 WebGL2。
- 单独测试 WebGPU 初始化。
- 记录浏览器兼容性。

交付：
- 一个最小 Playground。
- 一份渲染能力与兼容性记录。

## Phase 1：Engine Core（约 1～2 周）

目标：建立引擎骨架。

任务：
- Engine 生命周期。
- Scene Graph。
- Node 类型。
- Renderer Interface。
- PixiJS Adapter。
- Frame Loop。
- Resize 管理。
- Resource Manager。
- 基础事件。

交付：
- 使用自研 Node 创建并绘制场景。
- 上层不直接使用 PixiJS 对象。

## Phase 2：布局与交互（约 1～2 周）

任务：
- Absolute / Stack / Flex。
- Measure / Arrange。
- World Transform。
- Hit Testing。
- Pointer 事件。
- Button 组件。
- Focus 与键盘基础支持。

交付：
- Canvas Button 可以点击、按下、悬停和禁用。

## Phase 3：Animation Engine（约 1～2 周）

任务：
- Clock。
- Tween。
- Easing。
- Spring。
- Timeline。
- Sequence / Parallel。
- Pause / Resume / Reverse / Seek。
- 动画状态管理。

交付：
- Button 可以使用统一动画 API。
- 动画不直接依赖 PixiJS Ticker 的业务 API。

## Phase 4：Morph MVP（约 1～2 周）

任务：
- Morph Geometry。
- Source/Target Capture。
- 统一属性插值。
- MorphNode。
- 内容 Reveal。
- Handoff。
- Reverse Morph。
- Resize 与取消处理。

交付：
- Button → Dialog 连续形变。
- Dialog → Button 反向关闭。
- 不支持的属性有明确降级。

## Phase 5：Motion IR（约 1 周）

任务：
- TypeScript 类型。
- JSON Schema。
- Validator。
- Property Registry。
- Motion Runtime。
- Preset Registry。
- IR 版本管理。

交付：
- 不写动画代码，仅加载 Motion IR 就能执行动画。

## Phase 6：AI Motion Authoring（约 1～2 周）

任务：
- Prompt 模板。
- Motion Spec 结构。
- IR 生成接口。
- 校验反馈。
- Patch 迭代。
- 预览面板。
- Preset 保存。

交付：
- 输入自然语言，生成按钮变弹窗动画。
- 可以通过自然语言调整时长、弹性、内容延迟和效果强度。

## Phase 7：DOM Bridge 与高级效果（约 2 周）

任务：
- DOM Input Overlay。
- Focus 同步。
- Accessibility Tree。
- Blur / Shadow / Gradient。
- Liquid Distortion。
- Reduced Motion。
- 性能预算和降级。

交付：
- 一个可实际使用的混合渲染 UI Demo。

> 时间是单人熟练开发者的粗略规划，不是承诺。若 PixiJS 版本、浏览器兼容或文本布局遇到问题，应优先保证核心链路，不要为了赶进度牺牲架构边界。

---

# 18. 首个 Demo 的验收标准

项目第一个真正有说服力的 Demo 不应该是粒子或炫酷背景，而应该是：

**一个按钮点击后，连续变成一个完整的创建任务弹窗。**

验收项：

- 按钮在 Canvas 中绘制。
- 弹窗在 Canvas 中绘制。
- 点击命中正确。
- 按钮与弹窗共享 morphId。
- 过渡过程中主体几何连续。
- 圆角从按钮形态平滑变化为弹窗形态。
- 背景遮罩逐渐出现。
- 标题和内容有独立的 Reveal 时间线。
- 关闭时可反向回到按钮。
- 动画可以中途取消或反向。
- 窗口 Resize 不会造成明显跳跃。
- Reduced Motion 有降级方案。
- 动画由 Motion IR 驱动。
- 不依赖 MP4/GIF。
- 不需要运行 Remotion。
- 渲染器可通过配置选择 WebGL2 或 WebGPU（后者按兼容性测试结果启用）。

---

# 19. 推荐的开发顺序与工程纪律

## 19.1 不要一开始就做完整组件库

建议顺序：

1. 单个 Canvas。
2. 自研 Node。
3. 自研 Renderer Interface。
4. Button。
5. Pointer 命中。
6. Tween。
7. Dialog。
8. Morph。
9. Motion IR。
10. AI 动效生成。
11. DOM Input。
12. Shader 特效。
13. 组件扩展。

## 19.2 不要过早自研 GPU 底层

PixiJS 已经提供渲染器、场景容器、纹理、事件和滤镜等成熟能力。第一阶段应该把精力放在 UI Engine 的抽象和 Morph/Timeline 上。

只有当出现以下情况才考虑自研 GPU 层：
- PixiJS 的渲染管线无法满足特定效果。
- 特定场景性能无法达到目标。
- 需要定制特殊 Render Pass。
- WebGPU 需要更精细的资源和 Pipeline 控制。

## 19.3 不要让 AI 直接生成 Runtime 代码

AI 应生成 Motion Spec / Motion IR，而不是任意 TypeScript、JS 或 Shader。

这样才能做到：
- 可验证。
- 可回滚。
- 可编辑。
- 可审计。
- 可跨渲染器。
- 可长期兼容。

---

# 20. 最终推荐方案

推荐采用以下技术组合：

| 层级 | 方案 |
|---|---|
| 创作层 | Vibe Motion 风格 Prompt-to-Motion |
| AI 工作流 | Agent Skills + Motion Planner + Validator |
| 动画协议 | 自研 Motion Spec + Motion IR |
| 组件系统 | 自研 UI Component System |
| 场景系统 | 自研 Scene Graph |
| 布局 | 自研 Layout Engine |
| 动画 | Tween + Spring + Timeline + Gesture |
| 形变 | Morph Transition |
| 特效 | 注册式 Shader / Filter |
| 渲染抽象 | 自研 Renderer Interface |
| 渲染实现 | PixiJS |
| 第一后端 | WebGL2 |
| 第二后端 | WebGPU |
| 原生能力 | DOM Bridge |
| 开发语言 | TypeScript |

## 20.1 最终产品形态

开发者：

```ts
const motion = await aiMotion.create({
  prompt: `
    Make the create button expand into a premium glass dialog.
    Keep the button identity during the transition.
    Reveal the title first, then the form and actions.
    Use a subtle spring and restrained glass distortion.
  `,
  context: {
    source: 'create-button',
    target: 'create-dialog',
  },
});

await engine.motion.play(motion);
```

运行时实际执行：

```text
Motion IR
   ↓
Schema Validation
   ↓
Target Resolution
   ↓
Property Binding
   ↓
Timeline Runtime
   ↓
Morph Controller
   ↓
Scene Graph Update
   ↓
PixiJS Renderer
   ↓
WebGL2 / WebGPU
```

## 20.2 项目最重要的三个资产

1. **UI Engine Runtime**：稳定、高性能、与渲染器解耦的 UI 运行时。
2. **Motion IR**：AI 与 Runtime 之间的标准化动画协议。
3. **Motion Preset / Skills Library**：可复用的动画设计知识和效果模板。

长期来看，真正有价值的不是某一个按钮或弹窗，而是这三者形成的生态：

- 开发者编写组件。
- 设计师定义动效。
- AI 根据自然语言生成动效。
- 引擎负责确定性地执行。
- 不同应用复用同一套组件和动画资产。

---

# 附录 A：官方参考资料

1. Vibe Motion GitHub 组织  
   https://github.com/vibe-motion

2. PixiJS 官方网站  
   https://pixijs.com/

3. PixiJS Rendering Guide  
   https://pixijs.com/guides/components/renderers/

4. PixiJS Architecture  
   https://pixijs.com/guides/concepts/architecture/

5. PixiJS WebGL / WebGPU 说明  
   https://pixijs.com/3d/guides/concepts/webgl-and-webgpu

6. Remotion  
   https://www.remotion.dev/

7. Three.js  
   https://threejs.org/

8. WebGPU API  
   https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API

9. Canvas API  
   https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API

---

# 附录 B：给 Codex 的项目启动任务

请按本文档实施，不要一次性生成整个系统。

第一轮只完成 Phase 0 和 Phase 1：

1. 建立 pnpm monorepo。
2. 使用 TypeScript + Vite 建立 Playground。
3. 安装并集成 PixiJS。
4. 实现 Engine 生命周期。
5. 定义 UINode、Scene Graph 和 Renderer Interface。
6. 实现 PixiJS Renderer Adapter。
7. 支持矩形、圆角矩形、文字和图片。
8. 实现 Canvas Resize 和 DPR。
9. 实现增量同步，不允许每帧重建整个 PixiJS 场景。
10. 编写基础单元测试和一个可交互 Playground。

完成后输出：
- 实际目录结构。
- 核心接口说明。
- 如何运行。
- 当前已实现功能。
- 尚未实现功能。
- 技术风险与下一阶段建议。

不要提前实现完整 Morph、AI 生成和复杂 Shader。先保证 Engine Core 的边界清晰、可运行、可测试。
