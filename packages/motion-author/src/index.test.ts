import { describe, expect, it } from 'vitest';
import { applyModelPatch, proposeLocal, validatePlan, type Binding, type Clip } from './index';

const navigation: Binding = { id: 'launch', label: '打开图鉴', kind: 'navigation', destination: '/gallery' };
const card: Binding = { id: 'camera', label: '相机', kind: 'card', destination: '/details/camera', entity: 'camera' };
const fade: Clip = { effect: 'fade', durationMs: 200 };
const buttonPrompt = '点击这个按钮打开新页面，采用流星坠落的方式。';
const cardPrompt = '点击这张卡片，平滑过渡到详情。';
const onlyClose = '保留这个打开动画，只把关闭改成快速淡出';
const current = proposeLocal(buttonPrompt, navigation).plan;

describe('本地转场指令', () => {
  it('产生绑定到导航和卡片的两种方案', () => {
    expect(current).toEqual({ version: 1, bindingId: 'launch', enter: {effect:'meteor',durationMs:900}, exit: {effect:'fade',durationMs:180} });
    const { plan, summary } = proposeLocal(cardPrompt, card);
    expect(plan.bindingId).toBe(card.id);
    expect(plan.enter).toEqual({effect:'shared', durationMs:580});
    expect(plan.exit).toEqual(plan.enter);
    expect(summary).toContain('共享元素');
  });
  it('保留另一个方向并支持连续调速', () => {
    const plan = proposeLocal(onlyClose, navigation, current).plan;
    expect(plan.exit).toEqual({ effect: 'fade', durationMs: 135 });
    expect(plan.enter).toEqual(current.enter);
    expect(current.exit.durationMs).toBe(180);
    const slower = proposeLocal('打开动画慢一点', navigation, plan).plan;
    expect(slower.enter.durationMs).toBeGreaterThan(plan.enter.durationMs);
    expect(slower.exit).toEqual(plan.exit);
    const quicker = proposeLocal('变快', navigation, slower).plan;
    expect(quicker.enter.durationMs).toBeLessThan(slower.enter.durationMs);
    expect(quicker.exit.durationMs).toBeLessThan(slower.exit.durationMs);
  });
  it('支持分方向、具体时长和低动态', () => {
    const result = proposeLocal('打开流星 0.8 秒，返回淡出 120 毫秒', navigation).plan;
    expect(result.enter.durationMs).toBe(800);
    expect(result.exit.durationMs).toBe(120);
    const reduced = proposeLocal('低动态', navigation, result).plan;
    expect(reduced.enter).toEqual({ effect:'none', durationMs:0 });
    expect(reduced.exit).toEqual(reduced.enter);
    expect(proposeLocal('只改关闭动画，变慢一点', navigation, current).plan.enter).toEqual(current.enter);
  });
  it.each(['好看一点', '保留打开动画', '', '打开时变快同时变成紫色', '关闭时旋转淡出', '只把特效改快', '打开流星和淡入', '打开不要流星'])('请求不能完整处理时给出说明：%s', text => {
    expect(() => proposeLocal(text, navigation, current)).toThrow();
  });
  it('将需要其他页面对象的效果拒绝', () => {
    expect(() => proposeLocal(buttonPrompt, card)).toThrow(/导航/);
    expect(() => proposeLocal(cardPrompt, navigation)).toThrow(/卡片/);
  });
});

describe('模型补丁的权限和数据边界', () => {
  it('接受单向 JSON，并复制已有方案和补丁值', () => {
    const patched = applyModelPatch(JSON.stringify({ exit: fade }), navigation, current, onlyClose);
    expect(patched).toEqual({ ...current, exit: fade });
    expect(patched.enter).not.toBe(current.enter);
    expect(applyModelPatch({exit:fade},navigation).exit).not.toBe(fade);
  });
  it.each(['关闭时快一些', onlyClose, '打开保持不变，关闭要淡出', '返回时变慢一点', '快速淡出'])('拒绝模型附加的打开动画：%s', text => {
    expect(() => applyModelPatch({exit:fade,enter:fade}, navigation, current, text)).toThrow(/未授权/);
    expect(current.exit.durationMs).toBe(180);
  });
  it('只指定打开时也阻止关闭方向，指令不能修改颜色', () => {
    expect(() => applyModelPatch({exit:fade}, navigation, current, '只改打开')).toThrow(/未授权/);
    expect(() => applyModelPatch({enter:fade}, navigation, current, '改成绿色')).toThrow(/颜色/);
  });
  it.each([{}, [], null, '```json\n{}\n```', {version:1,enter:fade}, {bindingId:'launch',enter:fade},
    {target:'other',exit:fade}, {enter:{durationMs:123}}, {exit:{...fade, css:'a'}}, '{"__proto__":{},"exit":{}}'])('拒绝非白名单补丁 %#', raw => {
    expect(() => applyModelPatch(raw, navigation, current)).toThrow();
  });
  it('拒绝访问器，且不执行 getter', () => {
    let calls = 0;
    const raw = { get exit() { calls++; return fade; } };
    expect(() => applyModelPatch(raw, navigation)).toThrow(/字段/);
    expect(calls).toBe(0);
  });
  it('校验现有方案和选中对象，禁止跨绑定重用', () => {
    expect(() => validatePlan(current, card)).toThrow(/不匹配/);
    expect(() => proposeLocal('加快', card, current)).toThrow(/不匹配/);
    expect(() => applyModelPatch({exit:fade}, card, current)).toThrow(/不匹配/);
    expect(() => validatePlan({...current,destination:'/elsewhere'},navigation)).toThrow();
    expect(() => validatePlan({...current,version:2},navigation)).toThrow();
    expect(() => validatePlan(current,{...navigation,destination:' '})).toThrow(/绑定/);
  });
  it.each([NaN, Infinity, -1, 0, 0.3, 2001, '120'])('拒绝非法时长 %s', durationMs => {
    expect(() => validatePlan({...current,exit:{effect:'fade',durationMs}},navigation)).toThrow(/时长/);
  });
  it('要求受支持的效果和一致的无动画时长', () => {
    expect(() => applyModelPatch({exit:{effect:'shake',durationMs:120}},navigation)).toThrow(/效果/);
    expect(() => applyModelPatch({exit:{effect:'none',durationMs:120}},navigation)).toThrow(/时长/);
  });
});
