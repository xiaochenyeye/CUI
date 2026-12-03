# CUI

CUI 是一个界面动效运行时。它把组件标记、场景描述和可校验的动效配方分开，提供 React 与 Vue 适配器，并允许应用随时恢复原生交互。

## 开发者动效创作技能

在支持项目级 Agent Skills 的编码助手中打开本仓库，调用 `cui-vibe-motion`，选定组件并描述期望的动作。例如「保留这个 Dialog 的打开效果，只把关闭改成 180 毫秒淡出」。技能引导助手检查组件绑定、编排关键姿态、选择 CUI 支持的协议、验证 JSON 并在浏览器中检查开闭交接。技能附有可运行的单元素消散与 Tabs 局部粒子配方。[技能说明与验证命令](.agents/skills/cui-vibe-motion/SKILL.md)

## 官网

仓库只有一个公开站点：[CUI 官网源码](apps/site/)。组件入口、框架接入说明和交互均在此站内。官网的粒子控制器提供「聚合成形」和「消散重组」两种效果。用户可以关闭动效；系统减少动态效果偏好优先。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm build
pnpm test
pnpm test:e2e
```

## 包

- [统一开关](packages/core/src/cui-switch.ts)：即时启停 CUI，浏览器同源共享偏好。
- [Motion IR](packages/motion-ir/) 与 [运行时](packages/motion-runtime/)：验证和播放声明式动画。
- [UI 编译器](packages/ui-compiler/)：将支持的标记区域转换成场景，并在不支持时报告原因。
- [React](packages/react/) 与 [Vue](packages/vue/)：保留框架对状态、语义和事件的所有权。
- [自然语言配方](packages/motion-author/)：为已绑定的页面对象生成、验证局部动效修改。
- [官网粒子](packages/site-motion/)：将官网交互的视觉变化交给一个可中断的控制器。

各包是工作区源码包，并非公共 npm 发行版。
