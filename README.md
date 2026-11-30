# Motion Engine — Phase 0 / 1

以 Motion IR 为核心资产的动态 UI 引擎。GPU 负责绘制，自研 Scene 是逻辑状态来源，PixiJS 仅承担 Renderer Adapter。

```text
开发者动画 API（后续） ── 编译 ─┐
                              ├─ Motion IR → 同一 Validator → Motion Runtime（后续）
Vibe Motion / AI JSON（后续） ──┘                              ↓
                                         Scene → Renderer Interface → Pixi → GPU
```

当前交付 Phase 0 技术验证和 Phase 1 Engine Core，并提前建立 IR 类型、Schema 与校验契约。**当前不播放动画，IR 示例只验证协议；完整动画 API、Timeline、Morph 和 AI 生成还未实现。**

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
  scene/                     UINode、Scene、树操作、基础事件冒泡
  renderer-core/             后端无关的 Renderer 协议
  renderer-pixi/             PixiJS v8 增量投影、GPU 后端校验、图片资源
  motion-ir/                 MotionDocument 类型、严格校验与手写定义入口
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
// engine.motion.play 尚未提供；后续只接受已校验 IR，再做场景目标与能力绑定。
```

详见 [协议契约](<specs/motion-ir-contract.md>)、[JSON Schema](<specs/motion-ir.schema.json>)。

## 验证与阶段边界

已覆盖场景树生命周期、循环防护、事件冒泡/阻断、GPU 后端拒绝回退、显示对象复用、增量绘图、图片竞态/纹理释放、唯一帧调度、暂停与页面隐藏时间、初始化失败清理、IR 非法数据与预算。

Playground 提供 Canvas 点击、键盘等价选择、Engine 暂停/恢复、WebGPU 独立探测、IR 正确/非法样本切换、矩形/圆角矩形/文字/图片、Resize 与 DPR 显示。

[兼容性记录](<docs/rendering-capabilities.md>) 区分实测结果与待测试设备。当前没有完整布局引擎、独立命中系统、焦点/无障碍代理树、DOM 输入桥、组件库、动画播放器、Morph 或 AI 服务。

新增产品规划：全元素连续转化。触发本次展示动作的最后激活元素成为转化源，例如 Card → Page、Button → Dialog；转场事务固定异步操作的源，共享子元素保持身份，不兼容内容采用受控交接与降级。完整规则与分期验收见 [设计方案 §6.4](<GPU_UI_Engine_Vibe_Motion_实施设计方案.md#64-全元素连续转化universal-element-transformation新增产品规划>)。这是后续规划，Phase 0/1 尚未实现。

下一步建议：先将 IR 的属性注册/目标解析/能力检查对接统一 Clock 与确定性 Timeline，再在其上实现手写动画 API，确保 API 产物与 AI JSON 没有第二套执行逻辑。布局与交互按原 Phase 2 推进；不要绕过 IR 单独引入 Pixi Ticker 动画。

风险：每帧仍遍历 Scene 同步，尚未做子树脏标记；长场景性能未基准测试。图片暂不共享纹理缓存。Context lost/recovery、跨设备 GPU 差异、WebGPU 特效一致性仍待后续处理。
