# CUI

CUI 是用于网页交互的动效引擎。它可以让按钮响应点击、让文字更新时聚成粒子，也可以在缩略图和详情之间延续同一个视觉对象。业务状态由页面管理，关闭动效时仍可直接操作。

[在线手册与交互示例](https://cui-motion-handbook.vercel.app/)

## 在项目中使用

在你的网页项目目录里运行：

```sh
npm install cui-motion
```

然后用编码助手打开项目，告诉它你想改变哪个组件、由什么操作触发。例如：“用已安装的 cui-motion 给保存按钮添加粒子聚拢反馈，保留现有保存行为。”

[浏览器 API 与示例](release/cui-motion/README.md) · [项目接入手册](https://cui-motion-handbook.vercel.app/#/page/25)

## 开发 CUI

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm build` 执行类型检查并构建官网。`pnpm test` 运行单元测试，`pnpm test:e2e` 运行浏览器测试。

- [官网源码](apps/site/) · [网页动效与扩展](docs/web-effects.md)
- [编译器支持矩阵](docs/compiler-v1.md) · [Motion IR 契约](specs/motion-ir-contract.md)
- [AI 动效创作技能与配方验证](.agents/skills/cui-vibe-motion/SKILL.md)
