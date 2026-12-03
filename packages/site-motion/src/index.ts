import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import { capture, paint, visible, type Box, type Snapshot } from './capture';

export { pulse } from './pulse';
export { bindInputPulse } from './input-pulse';
export { dissolveElement } from './element-dissolve';
export { bindParticleScroll } from './scroll';

export type SiteEffect = 'assemble' | 'scatter';
export interface SiteMotion {
  change(region: HTMLElement, mutate: () => void, effect: SiteEffect): void;
  destroy(): void;
}
const AREA=1_048_576, EDGE=2048, COUNT=2600;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t);};
type Dot={x:number;y:number;color:string;vx:number;vy:number;delay:number};
// Crop rather than downsample: even at high DPR every moving grain is one physical pixel.
function frame(box:Box,dpr:number) {
  let w=Math.min(EDGE,Math.ceil(box.w*dpr)),h=Math.min(EDGE,Math.ceil(box.h*dpr));
  const scale=Math.min(1,Math.sqrt(AREA/(w*h))); w=Math.max(1,Math.floor(w*scale));h=Math.max(1,Math.floor(h*scale));
  return {x:Math.ceil(box.x*dpr)/dpr,y:Math.ceil(box.y*dpr)/dpr,w:w/dpr,h:h/dpr,width:w,height:h};
}
function samples(ctx:CanvasRenderingContext2D, marks:Snapshot, box:ReturnType<typeof frame>, dpr:number, seed:number) {
  const dots:Dot[]=[];let artCount=0;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const hasArt=marks.some(m=>m.kind==='art');
  for (const kind of ['art','ink','surface'] as const) {
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,box.width,box.height);
    const list=marks.filter(m=>m.kind===kind);
    if (!list.length) continue;
    ctx.setTransform(dpr,0,0,dpr,-box.x*dpr,-box.y*dpr);paint(ctx,list);
    const bytes=ctx.getImageData(0,0,box.width,box.height).data;
    // Importance sample within actual mark bounds (sparse glyphs would disappear in a page-wide uniform grid).
    const budget=kind==='art'?1650:kind==='ink'?(hasArt?650:COUNT-650):(hasArt?300:650);
    for(let i=0,added=0;i<budget*8 && added<budget;i++) {
      const m=list[i%list.length], x0=Math.max(box.x,m.box.x,m.clip.x),y0=Math.max(box.y,m.box.y,m.clip.y);
      const x1=Math.min(box.x+box.w,m.box.x+m.box.w,m.clip.x+m.clip.w),y1=Math.min(box.y+box.h,m.box.y+m.box.h,m.clip.y+m.clip.h);
      if (x1<=x0||y1<=y0) continue;
      const x=Math.floor((x0-box.x+random()*(x1-x0))*dpr),y=Math.floor((y0-box.y+random()*(y1-y0))*dpr);
      const k=(y*box.width+x)*4;if(bytes[k+3]<70)continue;
      const angle=random()*Math.PI*2,r=(12+random()*54)*dpr;
      dots.push({x,y,color:`rgb(${bytes[k]},${bytes[k+1]},${bytes[k+2]})`,vx:Math.cos(angle)*r,vy:Math.sin(angle)*r,delay:random()*.18});++added;if(kind==='art')++artCount;
    }
  }
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,box.width,box.height);return {dots,artCount};
}

/** No listeners, sampling or canvas allocation until an eligible change. Mutations always run synchronously. */
export function createSiteMotion(): SiteMotion {
  let disposed=false, generation=0, stop:(()=>void)|undefined;
  function cancel() { ++generation;stop?.();stop=undefined; }
  return {
    change(region,mutate,effect) {
      cancel();const token=generation;
      const doc=region.ownerDocument,win=doc.defaultView;
      if(disposed||!win||!isCuiEnabled()||doc.hidden) {mutate();return;}
      const media=win.matchMedia('(prefers-reduced-motion: reduce)');
      if(media.matches){mutate();return;}
      const dpr=win.devicePixelRatio||1;
      let box:ReturnType<typeof frame>|undefined, before:Snapshot=[], base='';
      try {
        const area=visible(region);
        if(area){box=frame(area.box,dpr);base=area.base;before=capture(region,box);}
      } catch { /* Optional decoration must never suppress the requested update. */ }
      mutate(); // A throwing or reentrant mutation never leaves a stale animation behind.
      if(token!==generation||disposed||!isCuiEnabled()||media.matches||doc.hidden||!box)return;
      try {
        const area=visible(region); if(!area)return;
        const after=capture(region,box); if(!before.length&&!after.length)return;
        const b=box,canvas=doc.createElement('canvas');canvas.width=b.width;canvas.height=b.height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
        canvas.setAttribute('aria-hidden','true');canvas.inert=true;canvas.dataset.siteMotion=effect;canvas.dataset.dpr=String(dpr);
        canvas.style.cssText=`all:initial;position:fixed;display:block;pointer-events:none!important;user-select:none;contain:strict;image-rendering:pixelated;z-index:var(--site-motion-z,999);left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;`;
        const from=samples(ctx,before,b,dpr,1061),to=samples(ctx,after,b,dpr,2047);
        canvas.dataset.particles=String(from.dots.length+to.dots.length);canvas.dataset.artParticles=String(from.artCount+to.artCount);canvas.dataset.pixelSize='1';
        let raf=0;const events=new AbortController();const unsubscribe=subscribeCui(()=>{if(!isCuiEnabled())cancel();});
        stop=()=>{events.abort();unsubscribe();win.cancelAnimationFrame(raf);canvas.remove();canvas.width=canvas.height=1;};
        const opts={signal:events.signal,passive:true,capture:true};
        for(const event of ['resize','scroll','pagehide'])win.addEventListener(event,cancel,opts);
        media.addEventListener('change',cancel,opts);doc.addEventListener('visibilitychange',cancel,opts);
        doc.body.append(canvas);
        const scatter=effect==='scatter', duration=scatter?390:350;
        const start=win.performance.now();
        const draw=(now:number)=>{
          if(token!==generation)return;
          const p=clamp((now-start)/duration);
          if(p===1||!region.isConnected||win.devicePixelRatio!==dpr){cancel();return;}
          const c=ctx!;c.clearRect(0,0,b.width,b.height);
          // The old surface/ink veil releases the already-live target; nothing in the real DOM is hidden or cloned.
          c.save();c.setTransform(dpr,0,0,dpr,-b.x*dpr,-b.y*dpr);
          const veil=1-smooth((p-(scatter?.18:.04))/.74);
          c.globalAlpha=veil;if(base){c.fillStyle=base;c.fillRect(b.x,b.y,b.w,b.h);}
          paint(c,before,veil);
          c.restore();
          const grain=(dots:Dot[],incoming:boolean)=>{
            for(const a of dots){
              const t=clamp((p-a.delay)/(1-a.delay)), k=incoming?1-t:t;
              const alpha=incoming?smooth(t/.2)*(1-smooth((t-.76)/.24)):1-smooth((t-.12)/.64);
              if(alpha<.01)continue;
              const x=scatter?a.x+a.vx*k:incoming?a.x+(b.width*.22-a.x+a.vx)*k:a.x+a.vx*k*.35;
              const y=scatter?a.y+a.vy*k+28*dpr*k*k:incoming?a.y+(b.height*.56-a.y+a.vy)*k:a.y+a.vy*k*.4;
              c.globalAlpha=alpha;c.fillStyle=a.color;c.fillRect(Math.round(x),Math.round(y),1,1);
            }
          };
          grain(from.dots,false);grain(to.dots,true);c.globalAlpha=1;raf=win.requestAnimationFrame(draw);
        }
        draw(start);
      } catch {if(token===generation)cancel();}
    },
    destroy(){disposed=true;cancel();},
  };
}
