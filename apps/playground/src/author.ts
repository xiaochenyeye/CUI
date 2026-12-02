import { applyModelPatch, proposeLocal, validatePlan, type Binding, type TransitionPlan } from '../../../packages/motion-author/src/index';
import { playSceneTransition } from './author-play';
import './author.css';

const objects: Binding[] = [
  {id:'guide', label:'打开拍摄指南', kind:'navigation', destination:'guide'},
  {id:'camera', label:'夜色街拍套装', kind:'card', destination:'camera', entity:'street-camera'},
];
const fx = {meteor:'流星坠落', shared:'共享元素形变', fade:'淡入淡出', none:'即时切换'};
const defaults = (b: Binding) => validatePlan({version:1,bindingId:b.id,enter:{effect:'none',durationMs:0},exit:{effect:'none',durationMs:0}},b);
const storeKey='cui.author.plans.v1';
const plans = new Map<string,TransitionPlan>();
try {
  const saved = JSON.parse(localStorage.getItem(storeKey) ?? '{}');
  for (const b of objects) if (saved?.[b.id]) plans.set(b.id,validatePlan(saved[b.id],b));
} catch { /* Invalid saved content leaves the native interaction usable. */ }
const undoStack = new Map<string, (TransitionPlan | undefined)[]>();
let selected = objects[0];
let picking = false;
let generation: AbortController | undefined;
let playback: AbortController | undefined;
let current = '';
const root = document.querySelector<HTMLElement>('#author')!;
root.innerHTML = `<header><b>CUI</b><span>自然语言动效</span></header><div class="workspace"><section class="controls"><h1>用语言设计动效</h1>
  <label for="object">作用对象</label><div class="row"><select id="object"><option value="guide">打开拍摄指南</option><option value="camera">夜色街拍套装</option></select><button id="pick">在页面点选</button></div>
  <p id="binding"></p><label for="prompt">描述或修改动效</label><textarea id="prompt" rows="4">点击这个按钮打开新页面，采用流星坠落的方式。</textarea>
  <div class="row"><label for="mode">生成方式</label><select id="mode"><option value="local">本地指令解析</option><option value="ai">AI 模型</option></select></div>
  <button class="primary" id="generate">生成并应用</button><p role="status" id="status"></p>
  <div id="summary"></div><div class="row"><button id="undo">撤销修改</button><button id="save">保存配方</button></div>
  <details><summary>查看配方 JSON</summary><pre id="json"></pre></details></section>
  <section class="preview"><div class="preview-head"><strong>页面预览</strong><span id="route"></span></div><div id="stage"></div></section></div>`;
const byId = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
const stage = byId('stage');
const prompt = byId<HTMLTextAreaElement>('prompt');
const status = (message:string) => { byId('status').textContent = message; };
function describe() {
  const plan = plans.get(selected.id) ?? defaults(selected);
  byId('binding').textContent = selected.kind==='card' ? '这张卡片关联器材详情，封面和标题可配对。' : '这个按钮关联拍摄指南页面。';
  byId('summary').textContent = `打开 · ${fx[plan.enter.effect]} ${plan.enter.durationMs} ms　返回 · ${fx[plan.exit.effect]} ${plan.exit.durationMs} ms`;
  byId('json').textContent = JSON.stringify(plan,null,2);
  byId<HTMLButtonElement>('undo').disabled = !undoStack.get(selected.id)?.length;
  byId<HTMLButtonElement>('save').disabled = !plans.size && !undoStack.size;
  byId<HTMLSelectElement>('object').value = selected.id;
  byId('pick').setAttribute('aria-pressed', String(picking));
  stage.classList.toggle('picking', picking);
}
function choose(b:Binding) {
  generation?.abort(); byId<HTMLButtonElement>('generate').disabled=false;
  selected=b; picking=false;
  prompt.value=b.kind==='card'?'点击这张卡片，平滑过渡到详情。':'点击这个按钮打开新页面，采用流星坠落的方式。';
  status(`已选择「${b.label}」`); describe();
}
function scene(route:string) {
  const el=document.createElement('div'); el.className='scene'; el.dataset.scene=route||'home';
  const cover='<div data-author-role="cover" class="cover"></div>';
  if (!route) el.innerHTML=`<p class="section-label">摄影手记</p><h2>街头摄影</h2><p>拍摄指南与随身器材</p><button data-object="guide" class="guide">打开拍摄指南 →</button><button data-object="camera" class="camera">${cover}<span data-author-role="title">夜色街拍套装</span><small>查看器材详情 →</small></button>`;
  else if (route==='guide') el.innerHTML='<button data-back>← 返回首页</button><h2>拍摄指南</h2><h3>蓝调时刻</h3><p>在天色刚暗、街灯初亮时，选择一个固定机位。先观察行人经过的位置，再等待他们走入取景范围。</p>';
  else el.innerHTML=`<button data-back>← 返回首页</button><div class="detail">${cover}<h2 data-author-role="title">夜色街拍套装</h2><p>35 mm 定焦镜头 · 随身相机</p><p>适合步行拍摄，轻装记录路灯下的街道和人像。</p></div>`;
  return el;
}
function render(next:string,animate=true) {
  playback?.abort();
  const outgoing=stage.querySelector<HTMLElement>('.scene:last-child');
  stage.replaceChildren(...(outgoing ? [outgoing] : []));
  const to=scene(next); stage.append(to);
  const opening=!!next, binding=objects.find(b=>b.destination===(next||current));
  const was=current; current=next;byId('route').textContent=next==='camera'?'器材详情':next==='guide'?'拍摄指南':'首页';
  if(!outgoing||!animate||!binding||was===next){outgoing?.remove();return;}
  const controller=new AbortController(); playback=controller;
  const plan=plans.get(binding.id)??defaults(binding);
  const source=opening?outgoing.querySelector<HTMLElement>(`[data-object="${binding.id}"]`)??outgoing:outgoing.querySelector<HTMLElement>('.detail')??outgoing;
  const target=opening?to.querySelector<HTMLElement>('.detail')??to:to.querySelector<HTMLElement>(`[data-object="${binding.id}"]`)??to;
  outgoing.inert=true;outgoing.setAttribute('aria-hidden','true');
  playSceneTransition({clip:opening?plan.enter:plan.exit,source,target,outgoing,opening,signal:controller.signal}).catch(()=>{}).finally(()=>{
    outgoing.remove();if(playback===controller){playback=undefined;to.querySelector<HTMLElement>('button')?.focus({preventScroll:true});}
  });
}
function navigate(route:string) {
  const url=new URL(location.href);
  if(route)url.searchParams.set('scene',route);else url.searchParams.delete('scene');
  history.pushState(null,'',url);render(route);
}
function readRoute(){const r=new URL(location.href).searchParams.get('scene');return objects.find(b=>b.destination===r)?.destination??'';}
window.addEventListener('popstate',()=>render(readRoute()));
stage.addEventListener('click',event=>{
  const b=(event.target as HTMLElement).closest<HTMLElement>('button');if(!b)return;
  if(b.hasAttribute('data-back')){navigate('');return;}
  const binding=objects.find(obj=>obj.id===b.dataset.object);if(!binding)return;
  if(picking)choose(binding);else navigate(binding.destination);
});
byId('object').onchange=()=>choose(objects.find(b=>b.id===byId<HTMLSelectElement>('object').value)!);
byId('pick').onclick=()=>{picking=!picking;if(picking&&current)navigate('');status(picking?'点击预览里的按钮或卡片以绑定对象。':'已退出点选。');describe();};
byId('generate').onclick=async()=>{
  const binding=selected, text=prompt.value.trim(), before=plans.get(binding.id);
  const currentPlan=before ?? defaults(binding);
  if(!text){status('请写下你想要的动效。');return;}
  generation?.abort();const controller=new AbortController();generation=controller;
  byId<HTMLButtonElement>('generate').disabled=true;
  try{
    let plan:TransitionPlan, message:string;
    if(byId<HTMLSelectElement>('mode').value==='ai'){
      status('正在请求模型…');
      const response=await fetch('/api/motion-author',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,binding,current:currentPlan}),signal:controller.signal});
      const data=await response.json();
      if(!response.ok||!data.patch)throw Error(data.code==='NOT_CONFIGURED'?'尚未配置模型。可以选择本地指令解析体验，或在服务端配置模型。':data.message||data.clarification||'模型未能生成配方。');
      plan=applyModelPatch(data.patch,binding,currentPlan,text);message='AI 配方已应用';
    }else{const result=proposeLocal(text,binding,currentPlan);plan=result.plan;message=result.summary;}
    if(controller.signal.aborted)return;
    const history=undoStack.get(binding.id)??[];history.push(before);if(history.length>30)history.shift();undoStack.set(binding.id,history);
    plans.set(binding.id,plan);status(`${message}。点击预览中的「${binding.label}」体验。`);describe();
  }catch(error){if(!controller.signal.aborted)status(error instanceof Error?error.message:'生成失败');}
  finally{if(generation===controller)byId<HTMLButtonElement>('generate').disabled=false;}
};
byId('undo').onclick=()=>{generation?.abort();const previous=undoStack.get(selected.id)?.pop();if(previous)plans.set(selected.id,previous);else plans.delete(selected.id);describe();status('已撤销本次修改。');};
byId('save').onclick=()=>{try{localStorage.setItem(storeKey,JSON.stringify(Object.fromEntries(plans)));status('配方已保存到此浏览器。');}catch{status('浏览器存储不可用，本次预览仍可使用。');}};
render(readRoute(),false);describe();
// Prefer the configured model on first load; an explicit selection always wins.
const mode = byId<HTMLSelectElement>('mode');
let modeChosen = false;
mode.addEventListener('change', () => { modeChosen = true; generation?.abort(); });
void fetch('/api/motion-author/status').then(r => r.ok ? r.json() : null).then(config => {
  if (!modeChosen && config?.available) mode.value = 'ai';
}).catch(() => {});
