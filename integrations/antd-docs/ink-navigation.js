import { createMeteorArt } from './meteor-art.js';
import { snapshot } from './glass-surface.js';

const switchKey = 'cui.enabled.v1';
export function isCuiEnabled() {
  const store = globalThis[Symbol.for(switchKey)];
  if (store) return store.get();
  try { return localStorage.getItem(switchKey) !== 'off'; } catch { return true; }
}

// The module can load before the shared store. Always read its current value on notification.
export function onCuiDisabled(stop) {
  const sync = () => { if (!isCuiEnabled()) stop(); };
  window.addEventListener('cui:enabled-change', sync);
  window.addEventListener('storage', event => { if (!event.key || event.key === switchKey) sync(); });
  sync();
}

const key = 'cui.docs.meteor.v1';
const normalize = path => path.replace(/\/$/, '');
const media = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
let pending, layer, timer, frame, generation = 0;
function clear() {
  generation++;
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  for (const animation of layer?.getAnimations?.({subtree:true}) || []) animation.cancel();
  layer?.remove();
  layer = pending = null;
}
function take() {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return raw && JSON.parse(raw);
  } catch { return null; }
}
function scene() {
  const main = document.querySelector('main');
  if (!main) return null;
  const top = Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom || 0);
  const box = new DOMRect(0, top, document.documentElement.clientWidth, innerHeight - top);
  if (box.height < 32) return null;
  const scale = Math.min(1, Math.sqrt(420000 / (box.width * box.height)));
  return { box, canvas: snapshot(main, box, scale) };
}
function impact(image, anchor) {
  const top = Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom || 0);
  const width = document.documentElement.clientWidth, height = innerHeight - top;
  if (width < 1 || height < 1) return;
  const launchX = anchor * width, launchY = -12;
  const hitX = width * (.28 + .22 * anchor), hitY = height * .68;
  const radius = Math.hypot(Math.max(hitX, width-hitX), Math.max(hitY, height-hitY));
  const flightMs = 300, waveMs = 510;
  const ns = 'http://www.w3.org/2000/svg';
  function svg(tag, attributes, parent) {
    const element = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
    parent.append(element);
    return element;
  }
  layer = document.createElement('div');
  layer.dataset.cuiMeteor = ''; layer.inert = true; layer.setAttribute('aria-hidden','true');
  layer.style.cssText = 'position:fixed;overflow:hidden;pointer-events:none;contain:strict;z-index:20;inset:'+top+'px 0 0';
  const art = svg('svg', {width:'100%',height:'100%',viewBox:'0 0 '+width+' '+height}, layer);
  const defs = svg('defs', {}, art);
  const mask = svg('mask', {id:'cui-impact-cut',maskUnits:'userSpaceOnUse',x:0,y:0,width,height}, defs);
  svg('rect', {width,height,fill:'white'}, mask);
  const cut = svg('circle', {cx:hitX,cy:hitY,r:0,fill:'black'}, mask);
  svg('image', {width,height,href:image.src,preserveAspectRatio:'none',mask:'url(#cui-impact-cut)'}, art);
  const ring = svg('circle', {cx:hitX,cy:hitY,r:0,fill:'none',stroke:'#ffb45e','stroke-width':2,opacity:0}, art);
  const effects = createMeteorArt(layer,{launchX,launchY,hitX,hitY,width,height});
  document.body.append(layer);
  // Keep the guard beneath the effect, until the SVG snapshot has had a flight to paint.
  layer.style.zIndex = '22';
  const flight = effects.flight(flightMs);
  const token = generation;
  flight.onfinish = () => {
    if (token !== generation) return;
    effects.explode(waveMs);
    window.cuiMeteorGuard?.release();
    // The hole and the rim share one radius. The live destination shows through the hole.
    const start = performance.now();
    function expand(now) {
      if (token !== generation) return;
      const progress = Math.min(1, Math.max(0, (now - start) / waveMs));
      const distance = String((radius + 3) * (1 - (1 - progress) ** 2));
      cut.setAttribute('r', distance);
      ring.setAttribute('r', distance);
      ring.setAttribute('opacity', String(1 - progress));
      if (progress < 1) frame = requestAnimationFrame(expand);
      else clear();
    }
    frame = requestAnimationFrame(expand);
  };
  timer=setTimeout(clear,flightMs+waveMs+160);
}
async function play(intent) {
  clear(); const token=generation;
  if(!isCuiEnabled() || !document.documentElement.hasAttribute('data-meteor-handoff')) return;
  if(!intent || media.matches || document.hidden || normalize(location.pathname)!==intent.path || Date.now()-intent.at>7000)return;
  try {
    const old=new Image();old.src=intent.image;await old.decode();
    if(token!==generation || !isCuiEnabled() || normalize(location.pathname)!==intent.path)return;
    if(document.documentElement.hasAttribute('data-meteor-handoff')) impact(old,intent.x);
  } catch { if(token===generation)clear(); }
}
export function topMenuDestination(path){return pending?.path===normalize(path);}
document.addEventListener('click',event=>{
  if(!isCuiEnabled() || event.button||event.ctrlKey||event.shiftKey||event.altKey||event.metaKey)return;
  const link=event.target.closest?.('header ul a[href]');
  if(!link||link.target&&link.target!=='_self')return;
  const url=new URL(link.href),path=normalize(url.pathname);
  if(url.origin!==location.origin||path===normalize(location.pathname))return;
  clear();take();if(media.matches)return;
  try {
    const previous=scene();if(!previous)return;
    const rect=link.getBoundingClientRect();
    const intent={path,x:(rect.left+rect.width/2)/innerWidth,at:Date.now(),image:previous.canvas.toDataURL('image/webp',.82)};
    pending=intent;
    intent.top=previous.box.top;
    window.cuiMeteorGuard?.cover(intent);
    if(intent.image.length<400000)sessionStorage.setItem(key,JSON.stringify(intent));
    const heading=document.querySelector('main h1')?.textContent;
    const token = generation;
    function ready(){
      if (token !== generation || !isCuiEnabled()) return;
      if(normalize(location.pathname)===path && document.querySelector('main h1')?.textContent!==heading){take();void play(intent);}
      else if(Date.now()-intent.at<3500)frame=requestAnimationFrame(ready);
      else {take();clear();}
    }
    frame=requestAnimationFrame(ready);
  }catch{clear();}
},true);
window.addEventListener('pagehide',()=>{clear();window.cuiMeteorGuard?.release();});
window.addEventListener('resize',clear);
window.addEventListener('pageshow',event=>{if(event.persisted)void play(take());});
media.addEventListener('change',()=>{if(media.matches){take();clear();}});
onCuiDisabled(() => {
  clear();
  try { sessionStorage.removeItem(key); } catch { /* Storage unavailable. */ }
  window.cuiMeteorGuard?.release();
});
if (isCuiEnabled()) void play(take());
