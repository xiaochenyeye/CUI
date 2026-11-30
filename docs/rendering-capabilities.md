# Phase 0 / 1 渲染能力与兼容性记录

测试日期：2026-11-30。环境：Windows、本机 Playwright Chromium 159.0.8154.6；PixiJS 实际安装版本见锁文件。E2E 使用独立 Chromium 进程、`--enable-unsafe-swiftshader`，不能据此推断独立显卡、移动设备或生产驱动的性能。

| 能力 | 结果 | 证据与限制 |
|---|---|---|
| WebGL2 初始化 | 通过 | Adapter 核验真实 GL VERSION，WebGL1 不被视为成功；页面实际显示 GPU 场景 |
| 矩形、圆角矩形、文字、图片 | 通过 | 浏览器截图中存在四类图元；图片为本地 SVG 纹理，非 DOM 图片覆盖 |
| 场景节点基础 Pointer | 通过 | Canvas 内点击 surface，事件经 Adapter 进入 UINode，并向父节点冒泡 |
| 键盘等价操作 | 通过 | Select surface 原生按钮的 Enter 触发相同行为；不是完整 Canvas 无障碍代理树 |
| 暂停/恢复 | 通过 | Engine stop/start；调度唯一性、时间连续性另有单元测试 |
| Resize | 通过 | 1440px 桌面切换 375px 手机宽度；Canvas backing size 跟随宿主，页面无水平溢出 |
| DPR | 通过 | DPR 3 的测试上下文被 maxDpr=2 截断，backing/CSS 宽度比例约 2 |
| WebGPU 初始化 | 通过 | 单独 64×64 Canvas 初始化并检查真实 backend=webgpu，随后销毁；未做 WebGPU 场景渲染/视觉一致性/性能验收 |
| IR 严格校验 | 通过 | 合法样本通过，`window.location` 非法属性被拒绝，未执行动画 |
| 保留式显示对象 | 通过（单测） | 相同 Node 复用对象；未变化 Graphics 不重绘；文字与 hitArea 按变化同步 |
| 图片资源竞态/释放 | 通过（单测） | 过期回调不覆写新资源，卸载/销毁释放专有纹理 |
| macOS / Safari / iOS / Android / Firefox / Edge | 待测 | 本轮未在这些浏览器或设备实测 |
| Context lost / restoration | 待实现 | 尚无恢复状态机 |
| 60 / 120 FPS 与大场景预算 | 待测 | 本轮为能力验证，无性能承诺 |

截图：[桌面](<playground-desktop.png>)、[375px 移动宽度](<playground-mobile.png>)。

运行：`pnpm exec playwright install chromium --no-shell`，然后 `pnpm test:e2e`。测试配置使用 `channel: chromium`，无需独立 Headless Shell。本机完整 Chromium 已安装成功；额外 Headless Shell 下载受网络中断影响失败，不影响已通过的 Chromium 测试。

生产构建目标为 ES2022，使用现代浏览器；WebGPU 可用性同时取决于安全上下文、浏览器、系统及驱动。默认生产路线仍为 WebGL2。无 WebGL2 时界面展示明确初始化失败，不假装回退成功。
