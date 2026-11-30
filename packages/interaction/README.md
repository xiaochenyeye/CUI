# @gpu-ui/interaction

Phase 2 的 renderer 无关激活源追踪与**单源 → 单目标几何事务**。仅依赖 `@gpu-ui/scene`；不注册 DOM/Pixi pointer 监听，不实现 PointerController，不播放动画、不创建纹理/GPU 快照，也不扩展 Motion IR 1.0。

## 在激活事件自身的 handler 中使用

```ts
import { InteractionTracker } from '@gpu-ui/interaction';
import type { ActivationEvent } from '@gpu-ui/interaction';

const tracker = new InteractionTracker(root, {
  scopeId: 'engine:main/page:inbox',
  now: () => performance.now(), // 毫秒，默认 Date.now
});

button.on('activate', () => {
  // Button/input bridge 必须先 record，再 emit；因此这里已经是本次 activation。
  const tx = tracker.begin();
  void loadDialog().then(dialog => {
    if (tx.state === 'cancelled') return;
    // 将 dialog 挂入同一 root、完成 layout 后绑定（允许已测量但隐藏的 target）。
    tx.bindTarget(dialog);
    const binding = tx.consume();
    // 后续 runtime 可使用 binding；这里没有捕获或播放视觉资源。
  }).catch(() => tx.cancel());
});

function activateButton() {
  const activationRecord = tracker.record(button, { input: 'pointer' });
  if (!activationRecord) return; // disabled / hidden / detached 等不激活
  const event: ActivationEvent = { input: 'pointer', activationRecord };
  button.emit('activate', event);
}
```

**集成 API：** `event.activationRecord` 必须是同一 tracker 的 `record()` 原样返回对象（不能 spread/JSON 复制），且其原始 `target` 与 `event.target` 相同。根监听识别它后**不会再次 record**，所以不会生成第二份记录/时间戳，也不会覆盖 handler 内发生的更新。该机制即使 handler 调用 `stopPropagation()` 也能支持自身事件内的 `begin()`。

未预先记录的 `node.emit('activate', { input: 'keyboard' })` 也会在冒泡到 root 时自动记录，并写回 `event.activationRecord`；但 root 是 bubble 监听，**不能承诺更早执行的目标 handler 已经读到本次 activation**。需要此语义的 Button 必须遵循上述 record-before-emit。缺省 input 为 `programmatic`；仅 `activate` 被监听，hover/move/down 不改变最后激活源。伪造、其他 tracker 或 target 不匹配的事件 token 被忽略，不会转换成有效记录。

## 记录与宿主规则

```ts
tracker.record(node, {
  input: 'pointer', // 'pointer' | 'keyboard' | 'programmatic'
  timestamp: 123,  // 可选；未传使用 now()
  point: { x: 10, y: 20 }, // 可选世界坐标元数据，不用于命中判定
  pointerId: 1,   // 可选
  key: 'Enter',   // 可选
}); // ActivationRecord | undefined
```

- `target` 为原始节点；向上到最近 `interactive` 节点得到激活 owner (`record.node`)。没有 owner 则无记录。
- 从 target 到 owner（含两端）选最近 `transitionHost === true` 为 `record.source`；没有 host 则 source 为 owner。
- **interactive owner 是边界。** 例如 Card(host + interactive) → Button(interactive) → Icon，Icon/Button 激活均以 Button 为源，不提升到 Card。Card → Label(非 interactive) 激活则以 Card 为源。owner 下声明的更近装饰 host 会被优先选择。
- target、owner、source 必须在 tracker root 内；它们及所有祖先不能 destroyed/disabled，来源必须有效可见（`visible && opacity > 0`）。记录、指针 point 都复制并冻结；场景节点引用保持可变。
- 无效节点返回 `undefined`，不会覆盖仍然有效的最后一次 activation。`lastActivation` 只返回当前仍然有效的记录；最新记录的原始 target / owner / source 卸载、隐藏、禁用，target 移离原 owner，或 owner 失去 interactive 时不会退回更早的点击。
- 一个 tracker 的记录不能给另一个 tracker 使用，即使 root/scopeId 字符串相同。没有全局最后点击状态。

## 事务 API

```ts
const tx = tracker.begin({
  from: explicitSource,       // 可选；显式节点不自动提升到 host
  activation: earlierRecord, // 可选；必须由此 tracker 发出
});

tx.source;         // UINode | undefined，保留引用
// { sourceId, scopeId, timestamp, bounds: { x, y, width, height } } | undefined
// snapshot 及 bounds 是独立副本、Object.freeze
// 时间为 activation 时间；显式 from 为 begin 时的 now()
tx.sourceSnapshot;
tx.activation;     // ActivationRecord | undefined

tx.bindTarget(target); // 返回 this，可在 consume 前替换目标
const binding = tx.consume();
// { source, sourceSnapshot, target, targetSnapshot, activation } | undefined
// targetSnapshot: { targetId, scopeId, timestamp, bounds }

tx.cancel(); // 第一次取消返回 true；已取消/已消费返回 false
```

来源优先级为 `from` → 显式 `activation` → 当前有效 `lastActivation`。显式传入的 activation 总是先校验归属，伪造/外部记录即使与 `from` 同传也会抛错。显式 from 无需 interactive，但必须 live、enabled、可见且挂载于同 root。显式 activation 已失效会抛错，不会偷偷改用最新点击。没有来源时 `begin()` 仍返回事务，`source`/`sourceSnapshot` 为 undefined，可供上层执行普通 Enter；不会猜测任意旧来源。

几何只在 `begin()` 时对最终 source 调用 `getWorldBounds()`：为节点自身 layout 矩形的世界 AABB，包括祖先 transform 与 layout.x/y，不 union 子树。**此后源变化、卸载或 destroy 不会改变已开始事务的快照**，仍可绑定后续目标；源无效后不能借旧 activation 新建事务。几何或 clock 含非有限值会抛错。

目标必须 live、enabled 且挂载于同 root，但可以 noninteractive、隐藏或 opacity=0，以支持先测量再展示。`bindTarget()` 捕获并冻结目标当时的世界 bounds 与时间；之后几何变化不改写该快照。`consume()` 再检查目标仍属于该 root；失效目标抛错，事务保持可替换/可取消状态。源的节点引用可能已 destroyed，不能据此声称仍有可绘制内容。

状态机：

```text
pending --bindTarget--> bound --consume--> consumed (terminal)
   |                     |
   +-------cancel--------+-----------> cancelled (terminal)
```

`consume()` 未绑定或已终止时返回 undefined，成功最多一次；终止后 `bindTarget()` 抛错。`cancel()` 幂等。异步失败、导航取消应显式 cancel；本包没有路由、超时、快照资源或 Transition Layer 的自动管理。

`tracker.dispose()` 幂等：解除 root activate 监听，清空记录，并取消所有未终止事务；后续 `record()` / `begin()` 抛错。已交出的不可变快照不被改写。

## 测试

从 workspace 根目录执行（依赖由根项目安装）：

```powershell
.\node_modules\.bin\vitest.cmd run packages/interaction
.\node_modules\.bin\tsc.cmd --noEmit
```

覆盖激活过滤、record-before-emit 同事件与去重、宿主/嵌套 interactive、无效来源、快速点击不串源、冻结世界坐标、异步源卸载、跨 root/伪造拒绝、隐藏目标、目标失效复查、单次消费/取消及 dispose。
