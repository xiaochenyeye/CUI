# cui-motion

CUI 的浏览器动效包，提供输入字形粒子、单元素消散和双元素粒子转场。使用 ESM，附带 TypeScript 声明。

```sh
npm install cui-motion
```

```js
import { bindInputPulse } from 'cui-motion';

const input = document.querySelector('input[type="text"]');
const dispose = bindInputPulse(input);
// 在组件卸载时调用 dispose()。
```

单行文本框的新增字符从右向左聚合，删除时从笔画位置爆散。连续退格会产生重叠的粒子组。效果使用 WebGL2，遵循减少动态效果偏好。调用 `setCuiEnabled(false)` 可关闭输入动效。
