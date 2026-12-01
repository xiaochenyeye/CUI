# Phase 0–5 渲染、能力与资产验证记录

## 本轮 Phase 5 最终验证

- 201 项单元测试通过（18 suites）。
- 9 项 Playwright Chromium 集成测试通过。
- `tsc --noEmit` 和 `pnpm build` 通过。
- Chromium `SwiftShader`；仅验证当前桌面适配器初始化和UI功能，不代表硬件性能或所有设备支持。

| 能力 | 结果 | 证据 / 限制 |
|---|---|---|
| WebGL2 后端 | 通过 | 检查真实 GL VERSION，拒绝 WebGL1 静默回退 |
| WebGPU 初始化 | 通过（测试环境） | 初始化检查真实 device；未完成跨后端视觉一致性、性能或生产设备矩阵 |
| Scene 图形、文字和图片 | 通过 | E2E展示 rect/圆角/文字/本地SVG；初始化后 Pixi 管线报告当前可确认的基础支持 |
| 圆角裁剪与命中裁剪 | 通过 | retained Pixi mask，scene hitTest使用一致祖先clip；renderSuppressed和eventBlocked分离逻辑状态与展示/交互 |
| Resize / DPR | 通过 | 375px视口无横向溢出；DPR 3限制到2 |
| Engine布局与输入 | 通过 | 基本自动/列行/Stack、pointer/键盘、Button disabled及触发事务来源 |
| Runtime运动 | 通过 | 唯一Engine时钟；手写 API和JSON同runtime，可暂停/反向/seek/cancel/finish |
| Morph | 通过（MVP） | Button→Dialog、Card→Page根相对矩形；Reveal/Handoff/close/Resize/interruption/reduced motion |
| Asset Registry | 通过 | 内存 Preset、排序确定性JSON、导入导出、显式1.0→1.1迁移并保留 provenance |
| Capability preflight | 通过 | IR schema/property/easing/composite/budget 与 Renderer明确/unknown能力报告；selector binding明确延后到 runtime |
| Context loss / restore | 未实现 | 没有GPU恢复状态机 |
| 大场景/60或120 FPS预算 | 未测试 | 尚无性能基准与帧差阈值 |
| Safari/iOS/Android/Firefox/Edge | 未测试 | 尚未覆盖跨OS浏览器设备矩阵 |

Morph截图：[过渡中](<morph-midpoint.png>)、[交接完成](<morph-dialog.png>)；Playground总体：[桌面](<playground-desktop.png>)、[移动](<playground-mobile.png>)。

Phase 4 已知边界：内容以限额Scene子树代理复制，不是RenderTexture纹理快照；仅正轴矩形/圆角变换实现几何共享表面。旋转/镜像/非矩形表面降级。未实现router/focus trap、shared-key子元素匹配及复杂材质。

Phase 5 已知边界：Registry为进程内内存Map；消费方决定文件/网络/浏览器存储策略。IR迁移必须显式opt-in，当前只支持1.0→1.1。能力报告描述本次已初始化Adapter的可验证管线，不代替运行时scene target binding，也不证明任意filter/shader/纹理资源可用。`unknown`绝不等同于supported。
