export type Binding = {
  id: string;
  label: string;
  kind: 'navigation' | 'card';
  destination: string;
  entity?: string;
};
export type Clip = { effect: 'meteor' | 'shared' | 'fade' | 'none'; durationMs: number };
export type TransitionPlan = { version: 1; bindingId: string; enter: Clip; exit: Clip };

type Direction = 'enter' | 'exit';
const directions: Direction[] = ['enter', 'exit'];
const names = { enter: '打开', exit: '关闭' };
const labels = { meteor: '流星坠落', shared: '共享元素过渡', fade: '淡化', none: '无动画' };
const durations = { meteor: 900, shared: 580, fade: 180, none: 0 };

// Copy only own data properties. Never invoke getters or merge a model-controlled object.
function fields(raw: unknown, keys: string[], context: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || ![null, Object.prototype].includes(Object.getPrototypeOf(raw))) {
    throw new Error(`${context}需要普通 JSON 对象。`);
  }
  const data: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(raw)) {
    const prop = Object.getOwnPropertyDescriptor(raw, key)!;
    if (typeof key !== 'string' || !keys.includes(key) || !('value' in prop) || !prop.enumerable) {
      throw new Error(`${context}不支持字段 ${String(key)}。`);
    }
    data[key] = prop.value;
  }
  return data;
}

function checkBinding(binding: Binding) {
  if (!binding || !['navigation', 'card'].includes(binding.kind) ||
      ![binding.id, binding.label, binding.destination].every(value => typeof value === 'string' && value.trim()) ||
      (binding.entity !== undefined && (typeof binding.entity !== 'string' || !binding.entity.trim()))) {
    throw new Error('页面绑定无效，请重新选择按钮或卡片。');
  }
}

function readClip(raw: unknown, binding: Binding, side: Direction): Clip {
  const { effect, durationMs } = fields(raw, ['effect', 'durationMs'], `${names[side]}动画`);
  if (effect !== 'meteor' && effect !== 'shared' && effect !== 'fade' && effect !== 'none') {
    throw new Error(`${names[side]}动画不支持该效果。`);
  }
  if (effect === 'meteor' && binding.kind !== 'navigation') throw new Error('流星坠落适用于导航按钮，请选择对应按钮。');
  if (effect === 'shared' && binding.kind !== 'card') throw new Error('共享元素过渡适用于卡片，请选择对应卡片。');
  if (typeof durationMs !== 'number' || !Number.isInteger(durationMs) || durationMs > 2000 ||
      (effect === 'none' ? durationMs !== 0 : durationMs < 1)) {
    throw new Error('动画时长须为 1 至 2000 的整数毫秒，无动画时须为 0。');
  }
  return { effect, durationMs };
}

export function validatePlan(raw: unknown, binding: Binding): TransitionPlan {
  checkBinding(binding);
  const plan = fields(raw, ['version', 'bindingId', 'enter', 'exit'], '转场方案');
  if (plan.version !== 1) throw new Error('仅支持版本 1 的转场方案。');
  if (plan.bindingId !== binding.id) throw new Error('转场方案与当前选中的页面对象不匹配。');
  return { version: 1, bindingId: binding.id, enter: readClip(plan.enter, binding, 'enter'), exit: readClip(plan.exit, binding, 'exit') };
}

function preset(effect: Clip['effect']): Clip { return { effect, durationMs: durations[effect] }; }
function basePlan(binding: Binding, current?: TransitionPlan): TransitionPlan {
  if (current !== undefined) return validatePlan(current, binding);
  checkBinding(binding);
  return { version: 1, bindingId: binding.id, enter: preset(binding.kind === 'card' ? 'shared' : 'meteor'),
    exit: preset(binding.kind === 'card' ? 'shared' : 'fade') };
}

const open = /打开|开启|进入|入场|展开|进场|开场|进详情|到详情|\b(?:enter|open|opening)\b/i;
const close = /关闭|关掉|退出|离开|出场|离场|退场|收起|返回|退回|回到|\b(?:exit|close|closing|return)\b/i;
const keep = /保留|保持|维持|不变|不动|(?:不要|不用|别|不)(?:再)?(?:改|动|变)|\b(?:keep|preserve|unchanged)\b/i;
const only = /只(?:需|要|用)?(?:把|将|改|调整|修改|在)?|仅(?:把|将|改|调整|修改)?|\bonly\b/i;
const unsupported = /颜色|色彩|[红橙黄绿青蓝紫黑白粉金银]色|配色|背景色|字体|字号|文案|音效|声音|震动|振动|粒子|旋转|翻转|弹跳|弹簧|缩放|模糊|爆炸|烟花|自定义代码|脚本|(?:改变|修改|更改)(?:路由|链接|目标页面)|#[\da-f]{3,8}\b|\b(?:color|colour|background|font|sound|rotate|zoom|bounce|blur|particles)\b/i;
function clauses(text: string): string[] {
  if (typeof text !== 'string' || !text.trim()) throw new Error('请描述打开或关闭时要使用的转场。');
  if (text.length > 2000) throw new Error('指令过长，请简述要修改的效果或速度。');
  if (unsupported.test(text)) throw new Error('当前只支持转场效果和时长，暂不支持颜色、样式或其他自定义效果。');
  if (/(?:不要|别用|不用|取消|去掉|禁用)\s*(?:用|使用)?(?:流星|陨石|共享|淡入|淡出|淡化)/.test(text)) {
    throw new Error('请指定替换后的效果，例如「关闭时无动画」。');
  }
  return text.split(/[，,。；;！!\n]|(?:但(?:是)?|同时|然后|而且|并且)|(?=(?:只把|仅把|只改|仅改))/).map(part => part.trim()).filter(Boolean);
}
function mentioned(part: string): Direction[] {
  const named = directions.filter(side => (side === 'enter' ? open : close).test(part));
  if (named.length) return named;
  return directions.filter(side => (side === 'enter' ? /淡入|渐入|fade[ -]?in/i : /淡出|渐出|fade[ -]?out/i).test(part));
}

// Resolve the user's write scope independently of the proposed model fields.
function scope(parts: string[]): Direction[] {
  const protectedSides = new Set<Direction>();
  const named = new Set<Direction>();
  const exclusive = new Set<Direction>();
  for (const part of parts) {
    const sides = mentioned(part);
    if (keep.test(part) && sides.length !== 1) throw new Error('请分别说明要保留和修改的方向。');
    if (only.test(part) && sides.length > 1) throw new Error('请确认只修改打开还是关闭动画。');
    for (const side of sides) {
      if (keep.test(part)) protectedSides.add(side);
      else if (only.test(part)) exclusive.add(side);
      else named.add(side);
    }
  }
  if (exclusive.size > 1 || (protectedSides.size && !exclusive.size && !named.size && parts.every(part => keep.test(part)))) {
    throw new Error('请说明要修改打开还是关闭动画。');
  }
  if (parts.some(part => only.test(part) && !mentioned(part).length)) throw new Error('请指定只修改打开还是关闭动画。');
  const requested = exclusive.size ? exclusive : named;
  const result = directions.filter(side => !protectedSides.has(side) && (!requested.size || requested.has(side)));
  if (!result.length) throw new Error('请指定需要修改的方向。');
  return result;
}

export function applyModelPatch(raw: unknown, binding: Binding, current?: TransitionPlan, instruction?: string): TransitionPlan {
  const plan = basePlan(binding, current);
  const allowed = instruction === undefined ? directions : scope(clauses(instruction));
  if (typeof raw === 'string') {
    if (raw.length > 4096) throw new Error('模型补丁过长。');
    try { raw = JSON.parse(raw); } catch { throw new Error('模型补丁需要有效的 JSON 对象。'); }
  }
  const patch = fields(raw, directions, '模型补丁');
  if (!Object.keys(patch).length) throw new Error('模型补丁至少需要一个打开或关闭动画。');
  for (const side of directions) {
    if (!(side in patch)) continue;
    if (!allowed.includes(side)) throw new Error(`指令未授权修改${names[side]}动画。`);
    plan[side] = readClip(patch[side], binding, side);
  }
  return plan;
}

function change(part: string, previous: Clip): Clip | undefined {
  const effects: Clip['effect'][] = [];
  if (/低动态|减少动(?:态|效|画)|减弱动效|无动(?:效|画)|(?:禁用|取消|不要)(?:所有)?动(?:效|画)|reduced.?motion|\bnone\b/i.test(part)) effects.push('none');
  if (/流星|陨石|meteor/i.test(part)) effects.push('meteor');
  if (/共享|平滑过渡|平滑展开|shared/i.test(part)) effects.push('shared');
  if (/淡入|淡出|淡化|渐入|渐出|fade/i.test(part)) effects.push('fade');
  const faster = /快|加速|缩短|fast|quicker/i.test(part);
  const slower = /慢|减速|延长|slow/i.test(part);
  const duration = part.match(/(-?\d+(?:\.\d+)?)\s*(毫秒|ms|秒|s\b)/i);
  if (effects.length > 1 || (faster && slower)) throw new Error('同一方向有多个效果或速度，请分别描述打开和关闭动画。');
  if (!effects.length && !faster && !slower && !duration) return undefined;
  const clip = effects.length ? preset(effects[0]) : { ...previous };
  if (duration) clip.durationMs = Number(duration[1]) * (/^(秒|s)$/i.test(duration[2]) ? 1000 : 1);
  else if (clip.effect === 'none' && (faster || slower)) throw new Error('无动画没有播放速度，请先选一个转场效果。');
  else if (faster || slower) clip.durationMs = Math.min(2000, Math.max(1, Math.round(clip.durationMs * (faster ? 0.75 : 1.35))));
  return clip;
}

export function proposeLocal(text: string, binding: Binding, current?: TransitionPlan): { plan: TransitionPlan; summary: string } {
  const parts = clauses(text);
  const allowed = scope(parts);
  const plan = basePlan(binding, current);
  const edited = new Set<Direction>();
  let active = allowed;
  for (const part of parts) {
    if (keep.test(part)) continue;
    const named = mentioned(part);
    if (named.length) active = named.filter(side => allowed.includes(side));
    for (const side of active) {
      const clip = change(part, plan[side]);
      if (clip) { plan[side] = readClip(clip, binding, side); edited.add(side); }
    }
  }
  if (!edited.size) throw new Error('请说明所需效果或速度，例如「打开时流星坠落」「关闭时快速淡出」或「变慢一点」。');
  return { plan, summary: [...edited].map(side => `${names[side]}：${labels[plan[side].effect]}（${plan[side].durationMs} 毫秒）`).join('，') };
}
