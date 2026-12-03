import './site.css';
import './library.css';
import { bindParticleScroll, createSiteMotion, type SiteEffect } from '@gpu-ui/site-motion';
import { isCuiEnabled, setCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';

const motion = createSiteMotion();
const unbindScroll = bindParticleScroll(document.querySelector('header'));
if (import.meta.hot) import.meta.hot.dispose(() => { unbindScroll(); motion.destroy(); });
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
const nav = el('nav'), menu = el('menu'), toggle = el('motion-toggle');
const compact = matchMedia('(max-width: 740px)');
function menuState(open: boolean) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}
function closeMenu() {
  if (menu.getAttribute('aria-expanded') === 'true') motion.change(nav, () => menuState(false), 'scatter');
}
menu.onclick = () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  motion.change(open ? menu : nav, () => menuState(open), open ? 'assemble' : 'scatter');
};
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { closeMenu(); menu.focus(); }
});
document.addEventListener('pointerdown', event => {
  if (event.target instanceof Element && !event.target.closest('header')) closeMenu();
});
compact.addEventListener('change', closeMenu);
function switchState() { toggle.setAttribute('aria-checked', String(isCuiEnabled())); }
switchState();
subscribeCui(() => motion.change(toggle, switchState, 'assemble'));
toggle.onclick = () => setCuiEnabled(!isCuiEnabled());

// Real fragment destinations are kept in the address bar; modifier clicks retain browser behavior.
const destinations = new Set(['overview','library','architecture','integration','faq']);
const current = () => location.hash.slice(1) || 'overview';
function setLocation(id: string) {
  for (const link of nav.querySelectorAll('a')) {
    if (link.hash === `#${id}`) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  menuState(false);
}
function navigate(id: string, push: boolean) {
  if (!destinations.has(id)) return;
  const target = el(id);
  motion.change(nav, () => {
    if (push && location.hash !== `#${id}`) history.pushState(null, '', `#${id}`);
    setLocation(id);
    target.scrollIntoView({ behavior: 'instant', block: 'start' });
  }, 'assemble');
  // Sample after the native jump so the destination is on screen. Keep the overlay on the heading.
  motion.change(target.querySelector<HTMLElement>('h1,h2')!, () => target.focus({ preventScroll: true }), 'assemble');
}
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
  if (!link || !destinations.has(link.hash.slice(1))) return;
  event.preventDefault(); navigate(link.hash.slice(1), true);
});
window.addEventListener('hashchange', () => navigate(current(), false));
setLocation(current());

// A deterministic knot of sampled orbital strands. No timer, assets, random startup or scroll loop.
const art = el<HTMLCanvasElement>('particles');
function drawField(mode: SiteEffect) {
  const ctx = art.getContext('2d'); if (!ctx) return;
  ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,560,360);
  ctx.strokeStyle='#85709a80';ctx.lineWidth=.8;ctx.beginPath();
  for (const [cx,cy] of [[42,33],[516,33],[42,322],[516,322]]) {ctx.moveTo(cx-5,cy);ctx.lineTo(cx+5,cy);ctx.moveTo(cx,cy-5);ctx.lineTo(cx,cy+5);}
  ctx.stroke();ctx.beginPath();ctx.setLineDash([3,8]);ctx.ellipse(277,190,210,98,-.35,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  const points: { x:number;y:number;z:number;r:number;color:string;opacity:number }[]=[];
  let seed = 91671;
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  // A twisted toroidal ribbon with a bright lip, shadowed inner face and loose peripheral grains.
  for (let j=0;j<24;j++) for (let i=0;i<126;i++) {
    const t=(i+j*0.08)*Math.PI*2/126, s=j/23, phi=t*1.5+0.42;
    const a=142+43*(2*s-1)*Math.cos(phi), h=47*(2*s-1)*Math.sin(phi)+21*Math.sin(2*t+.45);
    const x=a*Math.cos(t), y=a*Math.sin(t), u=x*1.17, v=y*.64+h*.96;
    const jitter=random(), off=mode==='scatter' ? 24+random()*76 : (j<2||j>21) && jitter>.63 ? random()*14 : .6;
    const px=278+u*.93+v*.37+(random()-.5)*off, py=178-u*.37+v*.93+(random()-.5)*off;
    const front=((Math.sin(t)+1)/2), hot=(j>=20 || j<=2) && Math.cos(t-.15)>.28;
    const color=hot ? `hsl(${76+Math.round(s*7)} 86% ${60+Math.round(17*jitter)}%)` : `hsl(${251+Math.round(13*s+6*front)} ${54+Math.round(18*s)}% ${39+Math.round(26*front+16*s+7*jitter)}%)`;
    points.push({x:px,y:py,z:y,r:(.78+front*.48+jitter*.5)*(mode==='scatter'?.88:1),color,opacity:.72+jitter*.28});
  }
  for (const p of points.sort((a,b)=>a.z-b.z)) {ctx.fillStyle=p.color;ctx.globalAlpha=p.opacity;ctx.fillRect(p.x,p.y,p.r,p.r);}
  ctx.globalAlpha=1;ctx.strokeStyle='#bfb0d4';ctx.beginPath();ctx.moveTo(378,109);ctx.lineTo(409,71);ctx.lineTo(454,71);ctx.stroke();ctx.beginPath();ctx.arc(378,109,3,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='#c6b9d8';ctx.font='9px monospace';ctx.fillText(mode==='assemble'?'F·001':'F·002',412,65);
}
drawField('assemble');
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-shape]')) button.onclick = () => {
  if (button.getAttribute('aria-pressed') === 'true') return;
  const mode = button.dataset.shape as SiteEffect;
  motion.change(el('field'), () => {
    drawField(mode); el('field-name').innerHTML = mode==='assemble'?'聚合态 <b>/ 01</b>':'离散态 <b>/ 02</b>';
    for (const b of document.querySelectorAll('[data-shape]')) b.setAttribute('aria-pressed',String(b===button));
  }, mode);
};

const snippets = {
  vue: `<script setup>\nimport { GPURegion } from '@gpu-ui/vue'\nimport '@gpu-ui/vue/region.css'\n</script>\n\n<template>\n  <GPURegion id="card" first-paint="dom">\n    <p data-motion-id="title">界面已就绪</p>\n  </GPURegion>\n</template>`,
  react: `import { GPURegion } from '@gpu-ui/react'\nimport '@gpu-ui/react/region.css'\n\nexport function MotionCard() {\n  return (\n    <GPURegion id="card" firstPaint="dom">\n      <p data-motion-id="title">界面已就绪</p>\n    </GPURegion>\n  )\n}`,
};
function codeSample(key: keyof typeof snippets) {
  const tokens=snippets[key].split(/('[^']*'|"[^"]*"|\b(?:import|from|export|function|return|GPURegion)\b)/g);
  el('snippet').replaceChildren(...tokens.map((t,i) => { if (i%2===0) return document.createTextNode(t); const s=document.createElement('span'); s.className=/^['"]/.test(t)?'str':'kw';s.textContent=t;return s; }));
  el('filename').textContent=key==='vue'?'MotionCard.vue':'MotionCard.tsx'; el('language').textContent=key==='vue'?'VUE SFC':'REACT TSX';
  el('example').setAttribute('aria-labelledby',key);
}
codeSample('vue');
const tabs=[el<HTMLButtonElement>('vue'),el<HTMLButtonElement>('react')];
function selectTab(button: HTMLButtonElement) {
  if (button.getAttribute('aria-selected')==='true') return;
  motion.change(el('example'), () => {
    for (const tab of tabs) { tab.setAttribute('aria-selected',String(tab===button));tab.tabIndex=tab===button?0:-1; }
    codeSample(button.id as keyof typeof snippets);
  }, 'assemble');
}
for (const [index,button] of tabs.entries()) {
  button.onclick=()=>selectTab(button);
  button.onkeydown=event=>{
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault(); const next=tabs[event.key==='Home'?0:event.key==='End'?1:1-index]; next.focus();selectTab(next);
  };
}
for (const button of document.querySelectorAll<HTMLButtonElement>('.questions button')) button.onclick=()=>{
  const open=button.getAttribute('aria-expanded')!=='true';
  motion.change(button.closest('article')!,()=>{
    button.setAttribute('aria-expanded',String(open));el(button.getAttribute('aria-controls')!).hidden=!open;
    button.querySelector('span')!.textContent=open?'−':'+';
  },open?'assemble':'scatter');
};

const libraryHost = el('library-widgets');
let unmountLibrary: (() => void) | undefined;
let libraryDisposed = false;
async function loadLibrary() {
  try {
    const { mountWidgets } = await import('./library/widgets');
    if (libraryDisposed) return;
    libraryHost.replaceChildren();
    unmountLibrary = mountWidgets(libraryHost);
  } catch {
    if (!libraryDisposed) libraryHost.textContent = '组件加载失败，请刷新后重试。';
  } finally { libraryHost.setAttribute('aria-busy','false'); }
}
const libraryObserver = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.isIntersecting)) { libraryObserver.disconnect(); void loadLibrary(); }
}, { rootMargin: '200px' });
libraryObserver.observe(libraryHost);
if (import.meta.hot) import.meta.hot.dispose(() => { libraryDisposed = true; libraryObserver.disconnect(); unmountLibrary?.(); });
