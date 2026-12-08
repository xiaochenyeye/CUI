import { createMotionProgress, createSiteMotion, isCuiEnabled, subscribeCui } from 'cui-motion';
import './principles.css';

type Leaf = (index:number, running:string, content:string) => HTMLElement;
const prompt = '使用 cui-vibe-motion，为标签页切换添加局部粒子交接。先定位旧面板、新面板和更新选中状态的事件。用双端传输配方，以 1 CSS 像素粒径在面板附近迁移，保留标签栏和键盘焦点。校验配方并接入组件，在浏览器检查半途、反向、落定和关闭动效时的直接切换。';
const skillDir = '.agents/skills/cui-vibe-motion';
const checks = [['ir','dissolve'],['transfer','tabs']].map(([mode,file]) => `node --experimental-strip-types ${skillDir}/check.mjs ${mode} ${skillDir}/examples/${file}.json`).join('\n');
const code = (text:string) => `<pre class="bp-excerpt"><code>${text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}</code></pre>`;
let dispose: (()=>void) | undefined;
if (import.meta.hot) import.meta.hot.dispose(() => dispose?.());

export function bindCopy(page:HTMLElement, text:string) {
  const button = page.querySelector<HTMLButtonElement>('[data-guide-copy]')!;
  const status = page.querySelector<HTMLElement>('[role=status]')!;
  button.onclick = async () => {
    try { await navigator.clipboard.writeText(text); status.textContent = '已复制'; }
    catch {
      const field = document.createElement('textarea');
      field.value = text;
      field.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0';
      document.body.append(field);
      try { field.select(); status.textContent = document.execCommand('copy') ? '已复制' : '请允许访问剪贴板后重试'; }
      finally { field.remove(); button.focus({preventScroll:true}); }
    }
  };
}

function chapter(leaf:Leaf, section:string) {
  return (n:number, part:string, title:string, body:string) => {
    const element = leaf(n,`${section} · ${part}`,`<div class="bp-heading"><h2>${title}</h2></div>${body}`);
    element.classList.add('bp-principles');
    element.dataset.pageTitle = title;
    return element;
  };
}

export function createRuntimeChapter(leaf:Leaf):HTMLElement[] {
  dispose?.();
  const page = chapter(leaf,'运行原理');
  const weather = page(17,'区域更新','界面怎样换一帧', `<p>CUI 为网页的状态变化编排运动。点一次下面的按钮，应用把预报从杭州换成大理，CUI 负责把旧文字送走，让新文字显现。</p><div class="pr-weather"><p aria-live="polite" data-forecast>杭州 · 小雨 · 18°C</p><button type="button" class="bp-action" data-city>切换城市</button></div><p class="bp-note">关闭 CUI 后再切换城市，预报仍会更新。业务状态和动效使用同一次点击。</p>`);
  const region = weather.querySelector<HTMLElement>('[data-forecast]')!;
  const controller = createSiteMotion();
  let city = 0;
  weather.querySelector<HTMLButtonElement>('[data-city]')!.onclick = () => {
    city = 1-city;
    controller.change(region, () => {region.textContent=['杭州 · 小雨 · 18°C','大理 · 晴 · 22°C'][city];},'assemble');
  };
  const beforeAfter = page(18,'区域更新','采样与绘制', `<p>先准备新数据。调用 change 时，CUI 读取区域内旧文字、色块的位置与颜色。回调同步写入新预报后，CUI 再取样一次。</p>${code("const motion = createSiteMotion();\nmotion.change(region, () => {\n  region.textContent = nextForecast;\n}, 'assemble');")}<p>临时 Canvas 2D 图层用两次采样绘制旧画面与粒子。此时新文字已经在 DOM 中。动画结束，控制器移除画布；组件卸载时调用 motion.destroy()。</p>`);
  const source = page(19,'跨页转场','点击时留下来源', `<p>读者从作品缩略图进入详情，需要明确粒子从哪张图出发，最终落在哪张图上。</p><dl class="bp-notes"><dt>两端都已就绪</dt><dd>使用 createParticleTransfer(source, target)，传入可见、可测量的两个元素。</dd><dt>目标稍后挂载</dt><dd>在同一浏览器文档内，点击时先创建分段转场并捕获来源。把句柄交给本次导航，再卸载列表。</dd></dl>${code('const trip = createStagedParticleTransfer(\n  thumbnail, { timeoutMs: 2500 }\n);')}`);
  const target = page(20,'跨页转场','绑定目标与交接', `<p>将同源详情图挂载到最终位置，等尺寸稳定并完成解码，再交给本次转场。</p>${code('try {\n  await image.decode();\n  const ok = trip.attachTarget(image);\n  if (!ok) showDetail();\n} catch {\n  trip.cancel();\n}\nconst result = await trip.finished;')}<p>WebGL2 绘制抵达的粒子，真实详情图逐渐显出。等待超时或读者返回时，由页面接管加载状态、取消和焦点。</p>`);
  const ink = page(21,'Canvas 自绘','让进度决定墨线', `<p>墨线最长 280 像素。把进度拉到一半，画布中的线长就是 140 像素。</p><div class="pr-ink"><canvas width="300" height="40" aria-label="取样进度对应的墨线长度"></canvas><label class="bp-range">墨线进度<input type="range" min="0" max="100" value="50"></label><output aria-label="墨线长度"></output><div class="bp-endpoints" role="group" aria-label="墨线端点"><button type="button" data-ink-end="0">清空</button><button type="button" data-ink-end="1">画满</button></div></div>`);
  const canvas = ink.querySelector('canvas')!;
  const ctx = canvas.getContext('2d');
  const slider = ink.querySelector('input')!;
  const output = ink.querySelector('output')!;
  const endpoints = [...ink.querySelectorAll<HTMLButtonElement>('[data-ink-end]')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const enabled=() => isCuiEnabled() && !reduced.matches;
  const render=(value:number) => {
    ctx?.clearRect(0,0,300,40);
    if(ctx){ctx.fillStyle='#9d402e';ctx.fillRect(10,18,280*value,4);}
    slider.value=String(Math.round(value*100));
    output.value=`${slider.value}% · ${Math.round(280*value)} px`;
    endpoints.forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.inkEnd)===value)));
  };
  const track=createMotionProgress({durationMs:1000,frame:render});
  function syncInk(){
    const active=enabled(); const hadFocus=document.activeElement===slider;
    slider.disabled=!active; slider.parentElement!.hidden=!active;
    if(!active){const end=Number(slider.value)<50?0:1;render(end);if(hadFocus)endpoints[end].focus({preventScroll:true});}
  }
  slider.oninput=()=>{if(enabled())track.seek(Number(slider.value)/100);else syncInk();};
  endpoints.forEach(button=>button.onclick=()=>render(Number(button.dataset.inkEnd)));
  render(.5);syncInk();
  const unsubscribe=subscribeCui(syncInk);
  reduced.addEventListener('change',syncInk);
  dispose=()=>{controller.destroy();track.destroy();unsubscribe();reduced.removeEventListener('change',syncInk);};
  const drawing=page(22,'Canvas 自绘','写自己的中间帧', `<p>进度轨道把 0 到 1 的数值传给绘图函数。每次先清空画布，再按当前进度重画。</p>${code("const track = createMotionProgress({\n  durationMs: 1000, frame(p) {\n    ctx.clearRect(0, 0, 300, 40);\n    ctx.fillRect(10, 18, 280 * p, 4);\n  }\n});\ntrack.seek(0.5);")}<p>卸载时调用 track.destroy()。若要让这幅图参与区域聚合，给可读的 2D 画布加上 <code>data-site-motion-art</code>，在 change 回调中重绘。</p>`);
  const painter = page(23,'自定义效果','让墨线留下笔锋', `<p>同一条进度可以产生不同笔触。若要墨线起笔细、收笔粗，可以把线拆成短段，让靠近末端的线宽随进度增加。</p><p>把这个规则交给编码助手，明确画布大小、颜色与落笔方向。让它在 <code>frame(p)</code> 中根据进度重新绘制，拖回旧位置就能看到相同笔形。</p><blockquote class="pr-prompt">在 300 × 40 的画布上，从左向右画一条朱红墨线。用滑杆控制长度，末端稍粗。向左拖动时，笔画沿原路缩回。</blockquote>`);
  const endpoint = page(24,'自定义效果','决定最后一帧', `<p>墨线在画布内结束。详情转场则要把最后一帧交给真实图片。写效果前先决定终点放在哪里，完成时就知道应当保留什么。</p><dl class="bp-notes"><dt>画布内结束</dt><dd>滑杆和按钮保留在 DOM 中，画布绘出当前取样。移除组件时销毁进度轨道，取消监听。</dd><dt>真实界面接手</dt><dd>让最终组件先完成布局，再撤走临时图层。用键盘试一次，确认焦点落到预期位置。</dd></dl><p class="bp-note">生成新笔触或转场配方的完整任务，见第 27 页。</p>`);
  return [weather,beforeAfter,source,target,ink,drawing,painter,endpoint];
}

export function createAIChapter(leaf:Leaf):HTMLElement[] {
  const page = chapter(leaf,'AI 创作');
  const setup = page(27,'项目技能','让助手读懂项目', `<p>在支持项目技能的编码助手中打开 CUI 源码工作区，加载随仓库提供的技能说明。</p>${code(`${skillDir}/SKILL.md`)}<p>先指向真实组件和触发动作，再给出起点、终点。助手会据此选择已有能力，生成 Motion IR 或双端粒子配方，并把它绑定到组件。</p><p class="bp-note">自定义 Canvas 图形还需要绘图函数。第 23 页的墨线提供了一个可以交给助手实现的描述。</p>`);
  const assistant = page(28,'AI 创作','把意图交给助手', `<p>假设标签栏下有两个内容面板。让助手先找出它们怎样切换，再为这次切换添加粒子效果。</p><blockquote class="pr-prompt">${prompt}</blockquote><button type="button" class="bp-action" data-guide-copy>复制创作指令</button><span class="bp-state" role="status"></span>`);
  bindCopy(assistant,prompt);
  const procedure = page(29,'组件接入','从配方到组件', `<p>从标签的点击事件取得旧面板，等新面板完成布局后测量目标。</p><dl class="bp-notes"><dt>建立双端绑定</dt><dd>把旧、新面板交给 createParticleTransfer，并传入验证过的配方。标签栏继续使用原组件。</dd><dt>调整画面</dt><dd>若要粒子移动得近一些，先缩短轨迹，在相同布局下复看中段；保留原有点击和焦点逻辑。</dd><dt>收起临时图层</dt><dd>在完成回调中交还面板可见性，释放播放器。快速切换时取消旧任务。</dd></dl>`);
  const validator = page(30,'AI 创作','验证生成的配方', `<p>在仓库根目录使用 Node.js 22.6+。以下命令分别验证 Motion IR 与双端传输样本。</p>${code(checks)}<button type="button" class="bp-action" data-guide-copy>复制两条命令</button><span class="bp-state" role="status"></span><p class="bp-note">将最后的样本路径换成 AI 生成的文件，再在浏览器检查半途、取消和落定时的真实组件。</p>`);
  bindCopy(validator,checks);
  return [setup,assistant,procedure,validator];
}
