# @gpu-ui/vue

Vue 3.5 工作区适配器。业务状态和原生控件由 Vue 管理，`GPURegion` 使用默认插槽中的标记元素生成 GPU 场景。

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { GPURegion, type GPURegionInstance } from '@gpu-ui/vue';
import '@gpu-ui/vue/region.css';
const price = ref(80);
const region = ref<GPURegionInstance | null>(null);
</script>
<template>
  <GPURegion ref="region" id="camera-quote" first-paint="dom" style="font:16px Arial,sans-serif">
    <p data-motion-id="price">¥{{ price }}</p>
  </GPURegion>
  <button @click="price += 80">增加一天</button>
</template>
```

`ready` 事件携带 `RegionHandle`，可调用 `play()` 播放 Motion IR。`fallback` 事件携带 `RegionFallbackReport`，其中包含错误分类和相关 CSS 属性。也可以通过模板引用的 `handle` 属性访问当前句柄。关闭 CUI、卸载或停用 KeepAlive 组件时，句柄会被清空，编译器释放对应资源。

运行 `pnpm dev` 打开官网，在「框架接入」中查看 Vue 接入方式。
