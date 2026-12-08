import { createMotionProgress, createSiteMotion, isCuiEnabled, pulse, subscribeCui } from 'cui-motion';
import './book-pages.css';
import { bindCopy, createRuntimeChapter, createAIChapter } from './principles';

const parts = [
  { start: 0, title: '封面' }, { start: 1, title: '卷首' },
  { start: 6, title: '目录' }, { start: 7, title: '第一章 · 四个实验' },
  { start: 17, title: '第二章 · 动效原理' }, { start: 25, title: '第三章 · 项目接入' },
  { start: 27, title: '第四章 · AI 创作' }, { start: 31, title: '后续' },
  { start: 33, title: '封底' },
] as const;
function sectionOf(index: number) {
  return parts.reduce<string>((name, part) => index >= part.start ? part.title : name, parts[0].title);
}

function cover(side: 'front' | 'back') {
  const node = document.createElement('div');
  node.className = `${side}-cover`;
  node.dataset.density = 'hard';
  node.dataset.section = side === 'front' ? '封面' : '封底';
  node.dataset.pageTitle = side === 'front' ? '封面' : '封底';
  return node;
}

function leaf(index: number, running: string, content: string) {
  const node = document.createElement('article');
  node.className = `book-page bp-leaf bp-leaf-${index}`;
  node.dataset.section = sectionOf(index);
  if (index === 6) node.classList.add('bp-toc-page');
  const contents = (index === 6) ? '' : '<button class="bp-index" type="button" data-page="6">目录</button>';
  node.innerHTML = `<div class="bp-paper"><div class="bp-running"><span>${running}</span>${contents}</div>${content}<div class="bp-folio${index % 2 ? ' bp-folio-left' : ''}"><b>${String(index).padStart(2, '0')}</b></div></div>`;
  node.dataset.pageTitle = index === 2 ? '扉页' : node.querySelector('h2')?.textContent ?? running;
  return node;
}

function heading(title: string) {
  return `<div class="bp-heading"><h2>${title}</h2></div>`;
}

function fig(art: string, caption: string) {
  return `<figure class="bp-figure"><svg viewBox="0 0 280 136" aria-hidden="true" fill="none" stroke="currentColor">${art}</svg><figcaption>${caption}</figcaption></figure>`;
}

const layers = Array.from({ length: 9 }, (_, i) => {
  const y = 10 + i * 6;
  return `<path d="M54 ${y + 30} 145 ${y} 229 ${y + 27} 138 ${y + 57}Z" ${i === 0 ? 'fill="var(--bp-red)" stroke="var(--bp-red)"' : ''}/>`;
}).join('');

function particlePlate() {
  const dots: string[] = [];
  for (let col = 0; col < 18; col++) {
    for (let row = 0; row < 10; row++) {
      const spread = Math.sin(col / 17 * Math.PI);
      const x = 35 + col * 12 + Math.sin(row * 19 + col) * spread * 9;
      const y = 46 + row * 5 + Math.cos(row * 7 + col * 4) * spread * 33;
      const side = col < 4 || col > 13 ? 3.3 : 2;
      dots.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${side}" height="${side}"/>`);
    }
  }
  return `<g fill="currentColor" stroke="none">${dots.join('')}</g><path class="bp-rule-red" d="M35 112h204m-5-3 5 3-5 3"/>`;
}

let disposeShapePolicy: (() => void) | undefined;
if (import.meta.hot) import.meta.hot.dispose(() => disposeShapePolicy?.());

function shapePage() {
  disposeShapePolicy?.();
  const ridges = Array.from({ length: 10 }, (_, i) => `<path d="M-5 ${71+i*2} Q20 ${68+i*1.8} 43 ${46+i*1.6} T82 ${53+i*2} T130 ${38+i*2.4}"/>`).join('');
  const root = leaf(8, '实验一 · 版画', `${heading('展开一幅版画')}<p>拖动滑杆，展开或收起版画。</p><div class="bp-lab"><div class="bp-lab-head"><output aria-label="形变进度值">0%</output></div><div class="bp-shape-stage"><div class="bp-art-card"><svg viewBox="0 0 120 88" preserveAspectRatio="xMidYMid slice" aria-label="朱日映山脊的套色版画" role="img"><rect width="120" height="88" fill="#e8d6b3"/><circle cx="82" cy="26" r="13" fill="#aa412c"/><path d="M0 67 36 28 63 49 82 37 120 61V88H0Z" fill="#acafa2"/><g fill="none" stroke="#26394a" stroke-width="1.65">${ridges}</g></svg><div class="bp-art-caption"><strong>远岫</strong><small>双色木刻习作</small></div></div></div></div><label class="bp-range">形变进度<input type="range" min="0" max="100" value="0" aria-label="形变进度" aria-valuetext="缩略图，0%"></label><div class="bp-endpoints" role="group" aria-label="版画显示状态"><button type="button" data-shape-endpoint="0">缩略图</button><button type="button" data-shape-endpoint="1">作品详情</button></div>`);
  const range = root.querySelector('input')!;
  const card = root.querySelector<HTMLElement>('.bp-art-card')!;
  const value = root.querySelector('output')!;
  const choices = [...root.querySelectorAll<HTMLButtonElement>('[data-shape-endpoint]')];
  const hint = root.querySelector('p')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canScrub = () => isCuiEnabled() && !reduced.matches;
  let current = 0;
  function render(progress: number) {
    current = progress;
    range.value = String(Math.round(progress * 100));
    card.style.setProperty('--progress', String(progress));
    card.style.setProperty('--caption-opacity', String(Math.max(0, (progress - .45) / .55)));
    value.value = `${range.value}%`;
    range.setAttribute('aria-valuetext', `${progress === 1 ? '作品详情' : progress === 0 ? '缩略图' : '展开进度'}，${value.value}`);
    for (const choice of choices) choice.setAttribute('aria-pressed', String(Number(choice.dataset.shapeEndpoint) === progress));
  }
  const motion = createMotionProgress({durationMs: 1000, frame: render});
  const renderEndpoint = () => render(current < .5 ? 0 : 1);
  function syncPolicy() {
    const enabled = canScrub();
    const hadFocus = document.activeElement === range;
    range.disabled = !enabled;
    range.parentElement!.hidden = !enabled;
    hint.textContent = enabled ? '拖动滑杆，展开或收起版画。' : '选择缩略图或作品详情，直接切换版画。';
    if (!enabled) {
      renderEndpoint();
      if (hadFocus) choices[current].focus({preventScroll:true});
    }
  }
  range.oninput = () => canScrub() ? motion.seek(Number(range.value) / 100) : renderEndpoint();
  for (const choice of choices) choice.onclick = () => render(Number(choice.dataset.shapeEndpoint));
  render(0);
  syncPolicy();
  const unsubscribe = subscribeCui(syncPolicy);
  reduced.addEventListener('change', syncPolicy);
  disposeShapePolicy = () => {
    unsubscribe();
    reduced.removeEventListener('change', syncPolicy);
    motion.destroy();
  };
  return root;
}

function particlesPage() {
  const root = leaf(10, '实验二 · 印记', `${heading('拆开一枚印记')}<div class="bp-lab"><div class="bp-particle-stage"><div class="bp-specimen"><span>印</span></div></div></div><button type="button" class="bp-action">消散印记 <span aria-hidden="true">↗</span></button><p class="bp-state" role="status">聚合</p>`);
  const region = root.querySelector<HTMLElement>('.bp-particle-stage')!;
  const stamp = region.querySelector<HTMLElement>('.bp-specimen')!;
  const button = root.querySelector<HTMLButtonElement>('.bp-action')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  const motion = createSiteMotion();
  button.onclick = () => {
    const gather = stamp.hidden;
    const update = () => { stamp.hidden = !gather; };
    motion.change(region, update, gather ? 'assemble' : 'scatter');
    button.innerHTML = `${gather ? '消散印记' : '聚合印记'} <span aria-hidden="true">${gather ? '↗' : '↙'}</span>`;
    status.textContent = `${gather ? '聚合' : '消散'}`;
  };
  return root;
}

const examples = {
  Vanilla: `import { pulse } from 'cui-motion';\n\nconst button = document\n  .createElement('button');\nbutton.textContent = '聚合';\nbutton.onclick = () =>\n  pulse(button, 'gather');\ndocument.body.append(button);`,
  Vue: `<script setup>\nimport { pulse } from 'cui-motion';\nconst play = (event) =>\n  pulse(event.currentTarget, 'gather');\n</script>\n\n<template>\n  <button @click="play">聚合</button>\n</template>`,
  React: `import { pulse } from 'cui-motion';\n\nexport default function Gather() {\n  const play = (event) =>\n    pulse(event.currentTarget, 'gather');\n  return (\n    <button onClick={play}>聚合</button>\n  );\n}`,
};

function integrationsPage() {
  const names = Object.keys(examples) as (keyof typeof examples)[];
  const root = leaf(12, '实验三 · 接口', `${heading('让按钮回应点击')}<div class="bp-tabs" role="group" aria-label="选择框架">${names.map((name, i) => `<button type="button" aria-pressed="${i === 0}">${name}</button>`).join('')}</div><pre class="bp-code" tabindex="0" aria-label="示例代码"><code></code></pre><button type="button" class="bp-action bp-copy">复制代码 <span aria-hidden="true">⧉</span></button><span class="bp-state" role="status"></span>`);
  const code = root.querySelector('code')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  const choices = Array.from(root.querySelectorAll<HTMLButtonElement>('.bp-tabs button'));
  choices.forEach((choice, index) => {
    choice.onclick = () => {
      choices.forEach(item => item.setAttribute('aria-pressed', String(item === choice)));
      code.textContent = examples[names[index]!];
      status.textContent = '';
    };
  });
  code.textContent = examples.Vanilla;
  root.querySelector<HTMLButtonElement>('.bp-copy')!.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      status.textContent = '已复制到剪贴板';
    } catch {
      // Legacy clipboard fallback: select only the temporary input, never book text.
      const field = document.createElement('textarea');
      const focused = document.activeElement;
      field.value = code.textContent ?? '';
      field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.append(field);
      try {
        field.select();
        status.textContent = document.execCommand('copy') ? '已复制到剪贴板' : '复制失败，请允许访问剪贴板后重试';
      } finally {
        field.remove();
        if (focused instanceof HTMLElement) focused.focus({preventScroll:true});
      }
    }
  };
  return root;
}

type Entry = readonly [page: number, title: string];
function contents(entries: readonly Entry[], compact = false) {
  return `<div class="bp-contents${compact ? ' bp-short-contents' : ''}">${entries.map(([index, title]) => `<button type="button" data-page="${index}"><strong>${title}</strong><b>${String(index).padStart(2, '0')}</b></button>`).join('')}</div>`;
}


function details(items: readonly (readonly [string,string])[]) {
  return `<dl class="bp-notes">${items.map(([term, body]) => `<dt>${term}</dt><dd>${body}</dd>`).join('')}</dl>`;
}
function excerpt(source: string) {
  const text = source.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return `<pre class="bp-excerpt"><code>${text}</code></pre>`;
}

function blankVerso() {
  const page = leaf(15, '', '');
  page.querySelector('.bp-paper')!.replaceChildren();
  page.dataset.bookBlank = '';
  page.dataset.pageTitle = '潮汐 · 空白背面';
  page.dataset.section = sectionOf(15);
  page.setAttribute('aria-label', '潮汐的空白背面');
  return page;
}

function pulsePage() {
  const page = leaf(11, '实验三 · 按钮', heading('按出一道轮廓') +
    '<p>按一下按钮，留意它四周的细线。粒子沿轮廓向内聚拢，按钮始终可以再次点击。</p>' +
    '<button class="bp-action bp-pulse-trigger" type="button" data-pulse-demo>试试轮廓反馈 <span aria-hidden="true">◎</span></button><p class="bp-state" role="status" aria-live="polite">等待点击</p>' +
    '<pre class="bp-install"><code>npm install cui-motion</code></pre><p>点击时把按钮传给 <code>pulse(button, \'gather\')</code>。对页列出原生 DOM、Vue 和 React 三种写法。</p>');
  const trigger = page.querySelector<HTMLButtonElement>('[data-pulse-demo]')!;
  const status = page.querySelector<HTMLElement>('[role=status]')!;
  let count = 0;
  trigger.onclick = () => { pulse(trigger, 'gather'); status.textContent = `已触发 ${++count} 次`; };
  return page;
}

const tearControls = '<button type="button" data-tear-play>撕开页面</button><button type="button" data-tear-reset>复原</button>';

function tearSpread(): HTMLElement[] {
  const notes = leaf(13, '实验四 · 纸边', heading('亲手撕下《潮汐》') +
    '<p>把鼠标移到纸边，等小圆点出现，按住它往纸内拉。试着在拉紧之后慢慢改变方向。</p>' +
    details([['接着撕', '中途松手会留下裂口。抓住裂尖继续拉，直到撕下一片。'], ['翻页与复原', '小手表示这段纸边可以翻页。点「复原」取回完整书页。']]) +
    `<div class="bp-tear-controls" data-no-turn>${tearControls}</div>` +
    '<button type="button" class="bp-mobile-tear-link" data-page="14">进入第 14 页 ↗</button>');
  const waves = Array.from({ length: 20 }, (_, i) => {
    const y = 38 + i * 3.8;
    return `<path d="M-16 ${y} Q26 ${y-31} 71 ${y-7} T155 ${y-6} T238 ${y-16} T334 ${y-14}"/>`;
  }).join('');
  const print = leaf(14, '实验四 · 图版', '<div class="bp-tide-title"><span>双色木刻习作</span><h2>潮 汐</h2></div>' +
    '<p class="bp-tide-verses">潮头越过堤岸，墨线退回纸间。</p>' +
    `<svg class="bp-tide-waves" viewBox="0 0 310 128" role="img" aria-label="朱色落日下的二十道潮线"><circle cx="190" cy="41" r="35" fill="#b54830"/><g fill="none" stroke="#24384c" stroke-width="1.25">${waves}</g></svg>` +
    '<p class="bp-tide-pull">在纸边找到圆点，按住向内拉。</p>');
  print.dataset.pageTitle = '撕开整张书页';
  print.insertAdjacentHTML('beforeend', `<div class="bp-tear-controls bp-mobile-tear-controls" data-no-turn>${tearControls}</div>`);
  return [notes, print];
}

const prose = (...paragraphs:string[]) => `<div class="bp-prose">${paragraphs.map(p=>`<p>${p}</p>`).join('')}</div>`;

function pastedown(side: 'front' | 'back') {
  const paper = document.createElement('div');
  paper.className = 'book-page bp-leaf bp-pastedown';
  paper.dataset.pageTitle = side === 'front' ? '前封内衬' : '后封内衬';
  paper.dataset.section = side === 'front' ? '封面' : '封底';
  paper.setAttribute('aria-label', paper.dataset.pageTitle);
  return paper;
}

function frontMatter(): HTMLElement[] {
  const title = leaf(2,'书名页',`<div class="bp-title"><h1>CUI<br>动效手册</h1><p>交互式网页的动效原理与实践</p><p class="bp-author">chiny 著</p></div>${fig(layers,'图版一　薄片在连续的位置上留下轨迹。')}`);
  const abstract = leaf(3,'卷首',heading('内容摘要') + prose('一次界面切换完成后，新的内容已经出现。读者却可能还在寻找刚才点过的那件作品。这本书讨论如何用运动保留两种状态之间的关系。','从版画、印记、按钮和纸张出发，我们先观察手势怎样改变画面，再拆开旧状态采样、新状态提交与中间帧绘制，最后把这些方法带到自己的项目中。') + '<p class="bp-note">关键词　组件状态、进度取样、粒子转场、交互语义</p>');
  const preface = leaf(4,'卷首',heading('自序') + prose('我想从一个很小的动作开始这本书：捏住一页纸，翻到一半，停下来。指尖感到的阻力，页角下方露出的字，都告诉我们这张纸从哪里来，又将落到哪里。','我希望网页上的动效也能给人这样的线索。读这本手册时，不妨在一个变化还没结束的时候往回走，看看那个按钮、那张图、那道裂口是否还认得出来。') + '<p class="bp-signature">chiny</p>');
  const introduction = leaf(5,'卷首',heading('前言') + prose('这本手册有两种读法。先动手的读者可以翻到第一章。每个实验占一个跨页，说明和可操作的图版放在一起。','想在自己的项目里用 CUI，可以直接翻到第 25 页。安装后，把想做的效果告诉编码助手。想了解画面怎样生成，再读第二章。') + '<p class="bp-note">可拖动页角、滚动或用方向键翻页。书外的全书目录支持搜索和跳页。</p>');
  const toc = leaf(6,'目录',heading('目录') + contents([[7,'第一章　四个实验'],[17,'第二章　动效原理'],[25,'第三章　项目接入'],[27,'第四章　AI 创作'],[31,'后续']],true) + '<div class="bp-contents bp-front-links bp-demo-links">'+[[9,'印记'],[11,'按钮'],[13,'撕纸']].map(([n,t])=>`<button type="button" data-page="${n}">${t} ${n}</button>`).join('')+'</div>');
  return [pastedown('front'), title, abstract, preface, introduction, toc];
}

function projectChapter(): HTMLElement[] {
  const run = '第三章 · 项目接入';
  const command = 'npm install cui-motion';
  const request = '我已经安装了 cui-motion。请给项目里的保存按钮加一个动效：点击时，一圈细小的粒子向按钮聚拢。保留原来的保存功能，关闭动效时也能正常保存。请直接修改项目，并运行验证。';
  const copy = (label:string) => `<button type="button" class="bp-action" data-guide-copy>${label}</button><span class="bp-state" role="status"></span>`;
  const install = leaf(25,run,heading('安装 cui-motion') + prose('在你的网页项目里打开终端，运行下面的命令。') + excerpt(command) + copy('复制安装命令'));
  const handoff = leaf(26,run,heading('把需求交给 AI') + prose('用编码助手打开同一个项目。把下面这段话发给它，也可以换成你自己的按钮和效果。') + `<blockquote class="pr-prompt">${request}</blockquote>` + copy('复制给 AI'));
  bindCopy(install,command);
  bindCopy(handoff,request);
  return [install,handoff];
}
function endMatter(): HTMLElement[] {
  return [
    leaf(31,'后续',heading('后续') + prose('下一次设计动效时，可以先挑一个正在使用的组件，写下它的两个稳定状态。把触发它的动作也记下来，留意用户会在哪里改变主意。','接下来只做这一处变化。把起点、半途、终点各留一帧，观察原本想表达的关系还在不在，再决定速度、材质和细节。') + '<p class="bp-note">返回第 7 页重做实验，或从第 25 页开始接入自己的项目。</p><p>当画面落定，下一次操作已经准备妥当，这段动效就完成了它的工作。</p><p class="bp-signature">chiny</p>'),
    pastedown('back')
  ];
}

export function createPages(): HTMLElement[] {
  return [cover('front'), ...frontMatter(),
    leaf(7, '第一章 · 四个实验', heading('形态与进度') + prose('把《远岫》从缩略图展开。山脊和朱日属于同一幅画，它们的位置和画幅由同一个进度值决定。把滑杆停在中间，观察题签何时出现。') + fig('<path d="M17 103h245" stroke-dasharray="3 4"/><g fill="var(--bp-paper)"><rect x="17" y="72" width="33" height="30"/><rect x="72" y="60" width="64" height="42"/><rect x="158" y="48" width="102" height="54"/></g><path class="bp-rule-red" d="m20 94 10-9 10 6m39 1 12-14 18 9m56 2 22-21 23 16"/>','图版二　取样同一幅版画的三个展开位置。')),
    shapePage(), leaf(9,'实验二 · 印记',heading('粒子的离合') + prose('纸上的印记先被采样，位置和颜色成为墨点的起点。点一下让它消散，再点一次聚拢，对照两次变化结束后的真实印记。') + fig(particlePlate(),'图版三　从规则的采样点到散开的墨色。')), particlesPage(), pulsePage(), integrationsPage(), ...tearSpread(), blankVerso(),
    leaf(16,'第一章 · 实验札记',heading('从纸面到程序') + prose('撕开的《潮汐》露出这一页。即使翻到纸背，缺口也停在同一处。让物体有连续性，需要记住哪些地方已经改变。','下一章从更简单的天气栏说起。只替换一次文字，就可以观察来源、目标、临时画面和最终交接。') + contents([[17,'阅读动效原理']],true)),
    ...createRuntimeChapter(leaf), ...projectChapter(), ...createAIChapter(leaf), ...endMatter(), cover('back')];
}

