// A bounded paint list, not an HTML screenshot. Never clone a subtree or load assets.
export interface Box { x: number; y: number; w: number; h: number }
type Surface = { kind: 'surface'; box: Box; radius: number };
type Ink = { kind: 'ink'; box: Box; font: string; text: string; rtl: boolean };
type Art = { kind: 'art'; box: Box; pattern: CanvasPattern; width: number; height: number };
export type Mark = (Surface | Ink | Art) & { clip: Box; color: string; alpha: number };
export type Snapshot = ReturnType<typeof capture>;
const clear = (color: string) => !color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)';
const bounds = (r: DOMRect): Box => ({ x:r.left, y:r.top, w:r.width, h:r.height });
function intersect(a: Box,b: Box): Box {
  const x=Math.max(a.x,b.x), y=Math.max(a.y,b.y);
  return { x,y,w:Math.max(0,Math.min(a.x+a.w,b.x+b.w)-x),h:Math.max(0,Math.min(a.y+a.h,b.y+b.h)-y) };
}
function clipToParent(clip: Box, box: Box, s: CSSStyleDeclaration) {
  const constrained = intersect(clip, box);
  return { x:s.overflowX==='visible'?clip.x:constrained.x, w:s.overflowX==='visible'?clip.w:constrained.w,
    y:s.overflowY==='visible'?clip.y:constrained.y, h:s.overflowY==='visible'?clip.h:constrained.h };
}
export function visible(region: HTMLElement): { box: Box; base: string } | undefined {
  if (!region.isConnected) return;
  const view = region.ownerDocument.defaultView!;
  let box=intersect(bounds(region.getBoundingClientRect()), { x:0,y:0,w:view.innerWidth,h:view.innerHeight });
  let base=''; let depth=0;
  for (let p=region.parentElement;p;p=p.parentElement) {
    if (++depth>48 || !box.w || !box.h) return;
    const s=view.getComputedStyle(p);
    if (+s.opacity===0 || s.visibility==='hidden' || s.display==='none') return;
    if (s.overflowX!=='visible' || s.overflowY!=='visible') box=clipToParent(box,bounds(p.getBoundingClientRect()),s);
    if (!base && !clear(s.backgroundColor)) base=s.backgroundColor;
  }
  return box.w && box.h ? {box,base} : undefined;
}
export function capture(root: HTMLElement, area: Box) {
  const marks: Mark[]=[]; let nodes=0, measures=0, chars=0, artPixels=0;
  const doc=root.ownerDocument, range=doc.createRange(), view=doc.defaultView!;
  function visit(el: Element, clip: Box, opacity: number) {
    if (++nodes>160 || marks.length>=140 || !(el instanceof HTMLElement) || /^(SCRIPT|STYLE|NOSCRIPT|INPUT|TEXTAREA|IFRAME|SELECT|VIDEO)$/.test(el.tagName) || el.hasAttribute('data-site-motion-ignore')) return;
    const style=view.getComputedStyle(el), alpha=opacity*Number(style.opacity);
    if (!alpha || style.display==='none' || style.visibility!=='visible') return;
    const box=bounds(el.getBoundingClientRect()), hit=intersect(clip,box);
    if ((!hit.w || !hit.h) && style.display!=='contents') return;
    if (!clear(style.backgroundColor)) marks.push({kind:'surface',box,clip,color:style.backgroundColor,radius:parseFloat(style.borderTopLeftRadius)||0,alpha});
    if(el instanceof HTMLCanvasElement) {
      const pixels=el.width*el.height;
      if(el.hasAttribute('data-site-motion-art') && pixels>0 && artPixels+pixels<=4_194_304) {
        try {
          const source=el.getContext('2d');
          // Refuse tainted sources before allowing a pattern onto the overlay. CanvasPattern snapshots the source at creation.
          source?.getImageData(0,0,1,1);
          const pattern=source?.createPattern(el,'no-repeat');
          if(pattern){ artPixels+=pixels; marks.push({kind:'art',box,clip,alpha,color:'transparent',pattern,width:el.width,height:el.height}); }
        } catch { /* Cross-origin and non-2D materials stay in the real DOM. */ }
      }
      return;
    }
    const childClip=clipToParent(clip,box,style);
    const font=`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    for (let n=el.firstChild;n && nodes<160 && marks.length<140;n=n.nextSibling) {
      if (n.nodeType===1) {visit(n as Element,childClip,alpha); continue;}
      ++nodes;
      if (n.nodeType!==3 || chars>=1600 || measures>=160) continue;
      const text=n as Text, count=Math.min(text.length,320,1600-chars); chars+=count;
      // Split only wrapped runs. Range positions keep line breaks, kerning and inline offsets.
      function run(lo:number,hi:number) {
        if (lo>=hi || ++measures>160 || marks.length>=140) return;
        range.setStart(text,lo); range.setEnd(text,hi);
        const rs=range.getClientRects();
        if (rs.length>1 && hi-lo>1) { const mid=(lo+hi)>>1; run(lo,mid);run(mid,hi);return; }
        if (!rs.length) return;
        const rect=bounds(rs[0]), visibleInk=intersect(childClip,rect);
        if (!visibleInk.w || !visibleInk.h) return;
        let str=text.substringData(lo,hi-lo);
        if (!str.trim()) return;
        if (!style.whiteSpace.startsWith('pre')) str=str.replace(/\s+/g,' ');
        if (style.textTransform==='uppercase') str=str.toUpperCase();
        if (style.textTransform==='lowercase') str=str.toLowerCase();
        marks.push({kind:'ink',box:rect,clip:childClip,color:style.color,font,text:str,rtl:style.direction==='rtl',alpha});
      }
      run(0,count);
    }
  }
  visit(root,area,1); return marks;
}
export function paint(ctx: CanvasRenderingContext2D, marks: Snapshot, opacity=1) {
  if(opacity<=0)return;
  for (const m of marks) {
    const {x,y,w,h}=m.box, c=m.clip;
    ctx.save(); ctx.beginPath(); ctx.rect(c.x,c.y,c.w,c.h); ctx.clip(); ctx.globalAlpha=m.alpha*opacity; ctx.fillStyle=m.color;
    if (m.kind==='ink') {
      ctx.font=m.font;ctx.direction=m.rtl?'rtl':'ltr';ctx.textAlign=m.rtl?'right':'left'; ctx.textBaseline='middle';
      ctx.fillText(m.text,m.rtl?x+w:x,y+h/2,w);
    } else if(m.kind==='art') {
      ctx.translate(x,y);ctx.scale(w/m.width,h/m.height);ctx.fillStyle=m.pattern;ctx.fillRect(0,0,m.width,m.height);
    } else if (m.radius) { ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(m.radius,w/2,h/2));ctx.fill(); }
    else ctx.fillRect(x,y,w,h);
    ctx.restore();
  }
}
