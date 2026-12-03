import { createInputBursts } from './input-bursts';
import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import { defineDissolveMotion } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { createDissolveRenderer } from '@gpu-ui/renderer-pixi/dissolve';
import { UINode } from '@gpu-ui/scene';

/** Gather inserted glyphs or scatter deleted glyphs in a single-line text field. */
export function bindInputPulse(input: HTMLInputElement | HTMLTextAreaElement): () => void {
  const view = input.ownerDocument.defaultView!;
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  let composing = false, before = input.value, stop: (() => void) | undefined;
  let bursts: ReturnType<typeof createInputBursts> | undefined;
  let preEdit: { rect: DOMRect; scroll: number; border: number } | undefined;
  function committed() {
    if (composing || input.value === before) return;
    const value = input.value, old = before;
    before = value; stop?.();
    if (!isCuiEnabled() || reduced.matches || !(input instanceof HTMLInputElement) || !['text','search'].includes(input.type)) return;
    const end = input.selectionEnd ?? value.length;
    const suffix = value.slice(end);
    if (!old.endsWith(suffix)) return;
    let start = 0;
    while (start < Math.min(end,old.length-suffix.length) && old[start] === value[start]) start++;
    const inserted = value.slice(start,end);
    const deleted = old.slice(start,old.length-suffix.length);
    const bursting = !inserted && !!deleted;
    const run = bursting ? deleted : inserted;
    if (!run.trim()) return;
    const css = getComputedStyle(input), box = (bursting && preEdit ? preEdit.rect : input.getBoundingClientRect());
    if (css.direction !== 'ltr' || !['start','left'].includes(css.textAlign)) return;
    const glyph = document.createElement('canvas'), ctx = glyph.getContext('2d');
    if (!ctx) return;
    const font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    ctx.font = font;
    ctx.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
    const prefix = ctx.measureText(old.slice(0,start)).width;
    const innerX = box.x + (bursting && preEdit ? preEdit.border : parseFloat(css.borderLeftWidth)) + parseFloat(css.paddingLeft);
    const x = innerX + prefix - (bursting ? preEdit?.scroll ?? input.scrollLeft : input.scrollLeft), mid = box.y + box.height/2;
    const glyphW = ctx.measureText(run).width, fontSize = parseFloat(css.fontSize);
    const right = box.right - parseFloat(css.paddingRight) - parseFloat(css.borderRightWidth);
    if (x+glyphW <= innerX || x >= right || glyphW<1) return;
    const visibleX = Math.max(innerX,x);
    const visibleW = Math.min(right,x+glyphW)-visibleX;
    const dpr = Math.min(view.devicePixelRatio||1,2), pad=bursting ? 55 : 28;
    const width=visibleW+2*pad+(bursting ? 0 : 30), height=fontSize+2*pad;
    glyph.width=Math.ceil(width*dpr); glyph.height=Math.ceil(height*dpr);
    // Align the backing bitmap with the native glyphs' fractional viewport origin.
    const left = Math.floor((visibleX-pad)*dpr)/dpr, top = Math.floor((mid-height/2)*dpr)/dpr;
    ctx.scale(dpr,dpr); ctx.font=font; ctx.fillStyle=css.color;
    ctx.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
    const metrics=ctx.measureText('Mg');
    ctx.save(); ctx.beginPath(); ctx.rect(visibleX-left,0,visibleW,height); ctx.clip();
    ctx.fillText(bursting ? old : run,(bursting ? innerX-(preEdit?.scroll ?? input.scrollLeft) : x)-left,mid-top+(metrics.fontBoundingBoxAscent-metrics.fontBoundingBoxDescent)/2); ctx.restore();
    if (bursting) {
      try {
        bursts ??= createInputBursts(input, box, dpr, () => { bursts = undefined; });
        bursts.add(glyph, left, top, (visibleX+visibleW/2-left)*dpr, (mid-top)*dpr);
      } catch { bursts?.stop(); }
      return;
    }
    bursts?.stop();
    const canvas=document.createElement('canvas');canvas.width=glyph.width;canvas.height=glyph.height;
    canvas.dataset.siteMotion='input-glyph'; canvas.inert=true;canvas.setAttribute('aria-hidden','true');
    canvas.style.cssText=`position:fixed;left:${left}px;top:${top}px;width:${canvas.width/dpr}px;height:${canvas.height/dpr}px;pointer-events:none;z-index:9999`;
    let gpu:ReturnType<typeof createDissolveRenderer>;
    try { gpu=createDissolveRenderer(canvas); } catch { return; }
    const node=new UINode({id:'input-glyph',type:'rect'}), runtime=new MotionRuntime(node);
    let raf=0;
    const savedMask=input.style.maskImage;
    const caret=input.style.getPropertyValue('caret-color');
    const priority=input.style.getPropertyPriority('caret-color');
    stop=()=>{stop=undefined;view.cancelAnimationFrame(raf);input.style.maskImage=savedMask;
      if(caret) input.style.setProperty('caret-color',caret,priority); else input.style.removeProperty('caret-color');
      canvas.remove();runtime.dispose();node.destroy();gpu.destroy();};
    try {
      gpu.upload(glyph);
      const duration=320, clock=runtime.play(defineDissolveMotion(node.id,duration),{autoplay:false});
      const seed=crypto.getRandomValues(new Uint32Array(1))[0];
      const opts={edge:'element' as const,fromRight:true,seed,dpr,originY:mid,background:[0,0,0] as const};
      // Mask just the ink rectangle; the caret is at its right-hand boundary.
      const l=x-box.x, r=l+glyphW, t=(box.height-fontSize)/2;
      const mask=(alpha:number)=>`linear-gradient(to right,#000 ${l}px,rgba(0,0,0,${alpha}) ${l}px,rgba(0,0,0,${alpha}) ${r}px,#000 ${r}px),linear-gradient(to bottom,#000 ${t}px,transparent ${t}px,transparent ${t+fontSize}px,#000 ${t+fontSize}px)`;
      input.style.setProperty('caret-color','transparent','important');
      document.body.append(canvas);const began=performance.now();
      function draw(now:number){
        if(!stop)return;
        const p=Math.min(1,Math.max(0,(now-began)/duration));
        if(p===1||!input.isConnected){stop();return;}
        try{clock.seek(.87*(1-p));gpu.draw(node,opts);
          const native=Math.max(0,(p-.76)/.24);input.style.maskImage=mask(native);
           canvas.style.opacity=String(1-native);
          raf=view.requestAnimationFrame(draw);
        }catch{stop?.();}
      }
      draw(began);
    }catch{stop?.();}
  }
  const begin=()=>{stop?.();bursts?.stop();composing=true;};
  const end=()=>{composing=false;committed();};
  const edit=(e:Event)=>{if(!(e as InputEvent).isComposing)committed();};
  const events=new AbortController(), opts={signal:events.signal};
  input.addEventListener('beforeinput', event=>{
    preEdit = (event as InputEvent).inputType.startsWith('delete')
      ? { rect: input.getBoundingClientRect(), scroll: input.scrollLeft, border: parseFloat(getComputedStyle(input).borderLeftWidth) } : undefined;
    if (!composing) before=input.value;
  },opts);
  input.addEventListener('compositionstart',begin,opts);input.addEventListener('compositionend',end,opts);input.addEventListener('input',edit,opts);
  const cancel=()=>{stop?.();bursts?.stop();};input.addEventListener('blur',cancel,opts);view.addEventListener('scroll',event=>{if(event.target!==input)cancel();},{...opts,capture:true,passive:true});view.addEventListener('resize',cancel,opts);reduced.addEventListener('change',cancel,opts);
  const unsubscribe=subscribeCui(()=>{if(!isCuiEnabled())cancel();});
  return ()=>{cancel();events.abort();unsubscribe();};
}
