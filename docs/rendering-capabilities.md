# 渲染器能力与验证范围

选择渲染后端时，读取已初始化的 `PixiRenderer.capabilities`。`backend` 给出本次使用的后端，`capabilities` 中各项分别报告 `true`、`false` 或 `'unknown'`。需要某项能力时应检查 `=== true`，因为 `'unknown'` 在 JavaScript 条件表达式中也是真值。[能力探测实现](../packages/renderer-pixi/src/capabilities.ts)

| 能力 | 实现范围 | 验证入口 |
| --- | --- | --- |
| WebGL2 / WebGPU | WebGL 路径检查 GL 版本并拒绝 WebGL1。WebGPU 路径检查 device。图形、变换、透明度、矩形裁剪、文字与图片按当前管线分别探测。 | [后端实现](../packages/renderer-pixi/src/index.ts) · [替换 GPU 初始化钩子的单元测试](../packages/renderer-pixi/src/init.test.ts) |
| 圆角和裁剪 | Scene 的矩形与圆角可作为祖先裁剪边界。Pixi 通过遮罩绘制，Scene 的命中测试也考虑祖先裁剪。 | [Scene 几何测试](../packages/scene/src/geometry.test.ts) · [DOM 与 GPU 裁剪像素对照](../tests/compiler-clipping.spec.ts) |
| 表面转场 | Morph 用常规 Motion IR 轨道驱动两个 Scene 表面的几何与内容交接。基础渲染器的 `morph` 字段表示原生几何变形能力。 | [Morph 接口与限制](../packages/morph/README.md) |
| 专用 WebGL2 特效 | 独立的 dissolve 渲染入口接受纹理，并按进度绘制像素粒子。基础 Scene API 的 `shaders`、`filters` 仍为 `false`。 | [纹理端点、方向和重复 seek 的像素测试](../tests/dissolve-renderer.spec.ts) |
| Motion IR 预检与资产 | 预检核对属性、缓动、合成、预算与渲染能力，目标选择器在运行时绑定。Registry 在内存中保存预设，支持确定性 JSON 导出和显式版本迁移。 | [预检测试](../packages/motion-capabilities/src/index.test.ts) · [资产测试](../packages/motion-assets/src/index.test.ts) |

## 如何验证

在仓库根目录运行 `pnpm test` 检查单元行为，运行 `pnpm test:e2e` 检查 Chromium 浏览器用例。Playwright 配置允许 SwiftShader 软件渲染。这些用例覆盖指定场景的行为或像素，真机帧率、跨浏览器兼容性及 WebGL/WebGPU 的画面一致性需要在目标设备上另行测量。[浏览器配置](../playwright.config.ts) · [编译耗时的测量范围](compiler-v1-performance.md)
