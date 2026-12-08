import { createMotionProgress, isCuiEnabled, subscribeCui } from 'cui-motion';
import { createTearPhysics, type TearPose } from './tear-physics';
import {autoCut, contains, distance, EMPTY_CUT, paperArea, splitAtCrack, nearestEdge, hitAlong, flapAtTip, validPaper, wholeSheet, type CutPieces} from './free-tear-geometry';
import { flapPose } from './tear-flap-pose';
import './tear-demo.css';

export interface PageTearControls {
  readonly progress: number;
  play(): void;

  reset(): void;
  seek(progress: number): void;
  snapshot(): { v:2; remaining?:Point[]; progress:number; crack?:Point[]; seed?:number };
  restoreSnapshot(value:unknown): boolean;
  destroy(): void;
}

type Point = {x: number; y: number};
const detachAt = .73;
const durationMs = 1950;
const clamp = (n:number) => Math.max(0,Math.min(1,n));
const svgNS = 'http://www.w3.org/2000/svg';
const seam: Point[] = Array.from({length:137}, (_,i) => {
  const t=i/136;
  // The scripted pull starts at the top edge, cuts through the heading, then
  // travels diagonally across the illustration towards the printed folio.
  const centre=52.25 + 39*t - 34*Math.sin(Math.PI*Math.min(t/.51,1))**2;
  return {y:100*t, x:centre + 1.4*Math.sin(15*t) + .5*Math.sin(i*2.41) + .27*Math.sin(i*1.19)};
});
function seamTo(tip:number) {
  const n=tip/100*(seam.length-1), i=Math.floor(n), a=seam[i], b=seam[Math.min(i+1,seam.length-1)];
  return [...seam.slice(0,i),{x:a.x+(b.x-a.x)*(n-i),y:tip}];
}
function cssPolygon(points:Point[]) {
  return `polygon(${points.map(({x,y})=>`${x.toFixed(3)}% ${y.toFixed(3)}%`).join(',')})`;
}
function layer(className:string) {
  const el=document.createElement('div'); el.className=className;return el;
}
// Each piece contains the complete impression, at exactly the original leaf size.
// Its CSS clip and transform live in DOM and survive the book renderer's cloneNode().
function impression(source:HTMLElement) {
  const copy=source.cloneNode(true) as HTMLElement;
  copy.inert=true; copy.setAttribute('aria-hidden','true');
  copy.removeAttribute('id');
  copy.querySelectorAll('[id],[name]').forEach(el=>{el.removeAttribute('id');el.removeAttribute('name');});
  const originals=source.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((canvas,i)=>{if(originals[i].width && originals[i].height) canvas.getContext('2d')?.drawImage(originals[i],0,0);});
  copy.querySelectorAll('[data-book-static-only],.bp-mobile-tear-controls,.leaf-tear__composite,.leaf-tear__surface').forEach(node=>node.remove());
  copy.classList.remove('leaf-tear');
  delete copy.dataset.tearState;delete copy.dataset.tearProgress;delete copy.dataset.bookCut;
  const paper=copy.querySelector<HTMLElement>(':scope > .bp-paper');if(paper)paper.inert=false;
  return copy;
}
function fragment(source:HTMLElement, side:'bound'|'loose') {
  const body=layer(`leaf-tear__fragment leaf-tear__fragment--${side}`);
  const print=impression(source);
  const edge=document.createElementNS(svgNS,'svg');
  edge.setAttribute('viewBox','0 0 100 100');edge.setAttribute('preserveAspectRatio','none');
  edge.setAttribute('aria-hidden','true');edge.classList.add('leaf-tear__fibres');
  const line=document.createElementNS(svgNS,'path'), hairs=document.createElementNS(svgNS,'path');
  for(const path of [line,hairs]) {path.setAttribute('vector-effect','non-scaling-stroke');path.setAttribute('fill','none');}
  line.setAttribute('stroke-width','2.4');hairs.setAttribute('stroke-width','.85');
  edge.append(line,hairs);
  const pigment=layer('leaf-tear__pigment');pigment.append(print);
  body.append(pigment,edge);
  return {body,pigment,line,hairs};
}

// Integrate a developable strip from the last bonded fibre toward the free edge.
// The row at the crack tip has zero displacement. Consecutive rows share both
// endpoints and material length, including the point where the blank back turns up.
const stripCount = 6;
function curledFragment(page:HTMLElement, reverse:boolean) {
  const body = layer('leaf-tear__flap');
  const shadow = document.createElementNS(svgNS,'svg');
  shadow.setAttribute('viewBox','0 0 100 100'); shadow.setAttribute('preserveAspectRatio','none');
  shadow.classList.add('leaf-tear__cast');
  const cast = document.createElementNS(svgNS,'path'); shadow.append(cast); body.append(shadow);
  const bands = Array.from({length:stripCount},()=>{
    const band = fragment(page,'loose'); body.append(band.body); return band;
  });
  const sign = reverse ? -1 : 1;
  const mapX = (x:number)=>reverse?100-x:x;
  const ratio = 4/3; // Book height / width, the same material frame as the solver.
  function paint(tip:number, points:Point[], pose:TearPose) {
    const crack = tip/100;
    const angle = Math.max(-.18,Math.min(2.45, pose.bend*1.98 + .22*crack));
    const sweep = sign*(.18+.32*Math.min(1,pose.strain));
    const forward = Math.sqrt(1-sweep*sweep);
    const silhouette:string[] = [];
    let x=0, y=tip, z=0;
    const lamp = .23;
    for(let i=0;i<bands.length;i++) {
      const band=bands[i];
      const lower=tip*(1-i/stripCount),upper=tip*(1-(i+1)/stripCount), length=lower-upper;
      const a0=angle*i/stripCount,a1=angle*(i+1)/stripCount;
      // Mean sine/cosine of the arc gives the secant of each material interval.
      const da=a1-a0;
      const sin=Math.abs(da)<.00001?Math.sin(a0):(Math.cos(a0)-Math.cos(a1))/da;
      const cos=Math.abs(da)<.00001?Math.cos(a0):(Math.sin(a1)-Math.sin(a0))/da;
      const dx=sweep*sin, dz=forward*sin;
      const projectedY=cos+dz*.20;
      // Overlap internal ink clips by half a CSS pixel to cover independently
      // antialiased strip boundaries. Leave the actual crack and silhouette exact.
      const clipLo = Math.max(0,upper-.085), clipHi=Math.min(tip,lower+.085);
      const interval = [seamTo(clipLo).at(-1)!, ...points.filter(q=>q.y>clipLo && q.y<clipHi), seamTo(clipHi).at(-1)!];
      const outline = [...interval,{x:100,y:clipHi},{x:100,y:clipLo}];
      band.pigment.style.clipPath=cssPolygon(outline.map(q=>({x:mapX(q.x),y:q.y})));
      band.body.style.transformOrigin=`0 ${lower}%`;
      band.body.style.transform=`translate(${x*ratio}%,${y-lower-.20*z}%) matrix(1,0,${-dx},${projectedY},0,0)`;
      const rear=projectedY<0;
      band.pigment.classList.toggle('leaf-tear__reverse',rear && !reverse);
      const light=(a:number)=>clamp(.04*(1-Math.cos(a))+.25*Math.sin(a)**2 - .09*Math.sin(2*a));
      band.pigment.style.setProperty('--tear-tone',`linear-gradient(to bottom, rgb(53 40 24 / ${light(a1)}) ${upper}%, rgb(53 40 24 / ${light(a0)}) ${lower}%)`);
      const fibrePath=interval.map((q,j)=>`${j?'L':'M'}${mapX(q.x)},${q.y}`).join('');
      band.line.setAttribute('d',fibrePath);
      band.hairs.setAttribute('d',interval.filter((_,j)=>j%2===1).map(q=>`M${mapX(q.x)},${q.y}l${-sign*.34},.2`).join(''));
      // Project onto the actual underlying page using the sheet normal's height.
      const poly=outline.map(q=>{
        const s=lower-q.y, elevation=z+s*dz;
        return `${(mapX(q.x)+(x+s*dx+lamp*elevation)*ratio).toFixed(3)},${(y-s*cos+elevation*.32).toFixed(3)}`;
      });
      if(cos-.32*dz<0)poly.reverse();
      silhouette.push('M'+poly.join('L')+'Z');
      x+=length*dx;y-=length*cos;z+=length*dz;
      band.body.style.zIndex=String(2+i);
    }
    cast.setAttribute('d',silhouette.join(''));
    shadow.style.filter=`blur(${1+Math.min(1,Math.abs(z)/24)*3.6}px)`;
    shadow.style.opacity=String(.13+.17*clamp(Math.abs(z)/26));
    body.style.transformOrigin=`${mapX(72)}% 50%`;
    body.style.transform=`translate(${sign*pose.dx*100}%,${(pose.dy-(pose.detached?.2*pose.lift:0))*100/ratio}%) rotate(${sign*pose.angle}rad)`;
    body.style.opacity=String(pose.opacity??1);
    if (pose.detached) shadow.style.transform=`translate(${.23*pose.lift*100}%,${.52*pose.lift*100/ratio}%)`; else shadow.style.removeProperty('transform');
  }
  return {body,paint};
}

function face(page:HTMLElement, underlying:HTMLElement, reverse:boolean) {
  const original=page.querySelector<HTMLElement>(':scope > .bp-paper')!;
  if(!original||page.hasAttribute('data-tear-state')) throw new Error('attachPageTear requires an unused printed leaf');
  page.querySelectorAll<HTMLElement>('.bp-mobile-tear-controls').forEach(el=>el.dataset.bookStaticOnly='');
  const bound=fragment(page,'bound'),loose=curledFragment(page,reverse);
  bound.line.ownerSVGElement!.setAttribute('data-book-cut-edge','');
  const parcel=fragment(page,'loose'); parcel.body.classList.add('leaf-tear__parcel');parcel.body.hidden=true;
  const bed=layer('leaf-tear__underlay');bed.append(impression(underlying));
  const composite=layer('leaf-tear__composite');composite.dataset.bookStaticOnly='';composite.inert=true;composite.setAttribute('aria-hidden','true');
  composite.append(bed,bound.body,loose.body,parcel.body);
  // A partial crack changes the printing surface on both faces even though
  // the sheet's outer polygon is still whole. Keep its material-space path
  // separate from the stationary preview and the completed cut boundary.
  const crease = bound.line.ownerSVGElement!.cloneNode(false) as SVGSVGElement;
  crease.removeAttribute('data-book-cut-edge');
  crease.classList.add('leaf-tear__turn-crack');
  const fibre = bound.line.cloneNode(false) as SVGPathElement;
  crease.append(fibre);
  page.classList.add('leaf-tear');page.append(composite,crease);
  const mirror=(poly:Point[])=>poly.map(q=>({x:reverse?100-q.x:q.x,y:q.y}));
  const stroke=(points:Point[])=>points.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(3)},${p.y.toFixed(3)}`).join('');
  // Trace exposed fibres from the surviving material, including earlier tears.
  // The segment from the active tip to the hinge is still joined paper.
  function exposedEdge(poly:Point[], hinge?:[Point,Point]) {
    const onHinge=(p:Point)=>{
      if (!hinge) return false;
      const [a,b]=hinge, dx=b.x-a.x, dy=b.y-a.y;
      return Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x)) < .001*Math.max(1,Math.hypot(dx,dy));
    };
    const parts:string[]=[];
    for(let i=0;i<poly.length;i++) {
      const a=poly[i],b=poly[(i+1)%poly.length];
      const frame=[0,100].some(n=>(Math.abs(a.x-n)<.001&&Math.abs(b.x-n)<.001)||(Math.abs(a.y-n)<.001&&Math.abs(b.y-n)<.001));
      if (!frame && !(onHinge(a)&&onHinge(b))) parts.push(stroke(mirror([a,b])));
    }
    return parts.join('');
  }
  // Printed strips use the same material coordinates as the fixed remainder.
  const manualMesh=layer('leaf-tear__flap');
  manualMesh.hidden=true; manualMesh.style.pointerEvents='none';
  const strips=Array.from({length:7},()=>{const band=fragment(page,'loose');manualMesh.append(band.body);return band;});
  const manualCast=document.createElementNS(svgNS,'svg');manualCast.classList.add('leaf-tear__cast');manualCast.setAttribute('viewBox','0 0 100 100');manualCast.setAttribute('preserveAspectRatio','none');
  const castPath=document.createElementNS(svgNS,'path');manualCast.append(castPath);manualMesh.prepend(manualCast);
  composite.append(manualMesh);
  // The unbroken segment from crack tip to rim is the axis of the lifted flap.
  function manual(flap:NonNullable<ReturnType<typeof flapAtTip>>, path:Point[], tension:number) {
    const tip=path.at(-1)!,h=flap.hinge;
    const widthFactor=Math.min(1,distance(path[0],tip)/20);
    const angle=(.08+.44*Math.min(1,tension)+1.65*tension*tension)*widthFactor;
    const v=mirror([tip])[0];
    composite.hidden=false;original.inert=true;loose.body.hidden=true;parcel.body.hidden=true;
    bound.body.hidden=false;bound.body.style.filter='none';bound.line.ownerSVGElement!.style.filter='var(--bt-cut-contact-shadow)';bound.pigment.style.clipPath=cssPolygon(mirror(flap.pieces.keep));
    const joint:[Point,Point]=[tip,h];
    bound.line.setAttribute('d',exposedEdge(flap.pieces.keep,joint));bound.hairs.setAttribute('d','');
    const line=exposedEdge(flap.pieces.scrap,joint);
    manualMesh.hidden=false;
    const pose=flapPose(flap.pieces.scrap,tip,h,path[0],angle,reverse,strips.length);
    castPath.setAttribute('d',pose.filter(b=>b.shadow.length>2).map(b=>stroke(b.shadow)+'Z').join(''));
    manualCast.style.opacity=String(Math.min(.24,angle*.25));
    manualCast.style.filter=`blur(${.5+2*widthFactor}px)`;
    pose.forEach(({shape,matrix,offset,back,light},i)=>{
      const band=strips[i];band.body.hidden=shape.length<3;if(band.body.hidden)return;
      // Clip the whole material patch, including its frayed edge; only the
      // true broken contour receives a contact shadow, never the virtual axis.
      band.body.style.clipPath=cssPolygon(mirror(shape));
      band.body.style.transformOrigin=`${v.x}% ${v.y}%`;
      band.body.style.transform=`perspective(160cqw) translate3d(${offset.x}%,${offset.y}%,${offset.z}cqw) matrix3d(${matrix.join(',')})`;
      band.pigment.classList.toggle('leaf-tear__reverse',back && !reverse);
      band.pigment.style.setProperty('--tear-tone',`linear-gradient(transparent,rgba(65,47,25,${light.toFixed(3)}))`);
      band.line.setAttribute('d',line);band.hairs.setAttribute('d','');
    });
    page.dataset.tearState='tearing';
  }
  function markCrack(path:Point[]) {
    fibre.setAttribute('d',stroke(mirror(path)));
  }
  function freePaint(remaining:Point[],cut:CutPieces|undefined,phase:number){
    manualMesh.hidden=true;bound.body.style.removeProperty('filter');bound.line.ownerSVGElement!.style.removeProperty('filter');
    const area=paperArea(remaining), progress=1-area/10000;
    page.dataset.tearProgress=progress.toFixed(3);page.dataset.tearState=remaining.length?'torn':'empty';
    const polygon=remaining.length?cssPolygon(mirror(remaining)):EMPTY_CUT;
    page.dataset.bookCut=polygon;
    if(!remaining.length)page.dataset.bookEmpty='true';else delete page.dataset.bookEmpty;
    composite.hidden=false;original.inert=true;loose.body.hidden=true;bound.body.hidden=!remaining.length;
    bound.pigment.style.clipPath=polygon;bound.line.setAttribute('d',exposedEdge(remaining));bound.hairs.setAttribute('d','');
    parcel.body.hidden=!cut || phase>=1;
    if(cut && phase<1){
      parcel.pigment.style.clipPath=cssPolygon(mirror(cut.scrap));
      parcel.line.setAttribute('d',stroke(mirror(cut.line)));parcel.hairs.setAttribute('d','');
      const start=cut.line[0]??cut.scrap[0],finish=cut.line.at(-1)??cut.scrap.at(-1)!;
      parcel.body.style.transformOrigin=`${reverse?100-finish.x:finish.x}% ${finish.y}%`;
      const side=(reverse?-1:1)*(start.x>finish.x?-1:1);
      parcel.body.style.transform=`perspective(640px) translate(${side*phase*14}%,${phase*phase*30}%) rotate(${side*phase*16}deg) rotateX(${phase*49}deg)`;
      parcel.body.style.opacity=String(1-clamp((phase-.45)/.55));
      parcel.body.style.filter=`drop-shadow(${phase*side*5}px ${2+phase*15}px ${1+phase*7}px #33271262)`;
    }
  }
  function paint(p:number,state:string,pose:TearPose) {
    parcel.body.hidden=true;bound.body.hidden=false;delete page.dataset.bookEmpty;
    manualMesh.hidden=true;bound.body.style.removeProperty('filter');bound.line.ownerSVGElement!.style.removeProperty('filter');
    const open=p>0;
    // Repaired fibres tent under the tabs before the first bond releases.
    page.style.setProperty('--tear-tent', String(clamp(Math.abs(pose.bend)*3)*(1-clamp(pose.crack/.18))));
    page.dataset.tearProgress=p.toFixed(3);page.dataset.tearState=state;

    composite.hidden=!open; original.inert=open;
    if(!open) {delete page.dataset.bookCut;return;}
    const crack=clamp(pose.crack);
    const tip=crack*100;
    const map=(x:number)=>reverse?100-x:x;
    const points=seamTo(tip).map(pt=>({x:map(pt.x),y:pt.y}));
    const stationary=[{x:map(0),y:0},...points,{x:map(100),y:tip},{x:map(100),y:100},{x:map(0),y:100}];
    page.dataset.bookCut=cssPolygon(stationary);
    bound.pigment.style.clipPath=page.dataset.bookCut;
    bound.line.setAttribute('d',points.map(({x,y},i)=>`${i?'L':'M'}${x.toFixed(3)},${y.toFixed(3)}`).join(''));
    bound.hairs.setAttribute('d',points.filter((_,i)=>i%2===1).map(({x,y},i)=>`M${x},${y}l${(reverse?-1:1)*(.25+(i%4)*.14)},${.18+(i%3)*.12}`).join(''));
    loose.body.hidden=p===1;
    if (p<1) loose.paint(tip,seamTo(tip),pose);
  }
  return {paint,freePaint,manual,markCrack,destroy(){ original.inert=false;crease.remove();composite.remove();page.classList.remove('leaf-tear');delete page.dataset.bookEmpty;delete page.dataset.bookStub;delete page.dataset.bookCut;delete page.dataset.tearState;delete page.dataset.tearProgress; }};
}

export function attachPageTear(page:HTMLElement,underlying:HTMLElement,verso:HTMLElement,versoUnderlay:HTMLElement):PageTearControls {
  verso.dataset.bookBlank='';
  const faces=[face(page,underlying,false),face(verso,versoUnderlay,true)];
  const surface=layer('leaf-tear__surface');surface.dataset.noTurn='';surface.dataset.bookStaticOnly='';surface.tabIndex=0;
  surface.setAttribute('role','slider');surface.setAttribute('aria-label','撕开这张书页');
  surface.setAttribute('aria-valuemin','0');surface.setAttribute('aria-valuemax','100');
  surface.dataset.bookTearSurface='';
  surface.setAttribute('aria-description','从页边圆点向内拉，松手保留裂口，从裂尖继续。按回车执行一次撕纸。用复原按钮恢复整页。');
  page.append(surface);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const staticOnly=()=>reduced.matches || !isCuiEnabled();
  const model=createTearPhysics(seam);
  let progress=0, raf=0, dead=false, previousTime=0;
  let drive:{age:number;distance:number}|undefined;

  let remaining:Point[]|undefined, parcel:CutPieces|undefined;
  const dot=layer('leaf-tear__dot');dot.dataset.bookTearMarker='';dot.dataset.noTurn='';dot.dataset.bookStaticOnly='';dot.hidden=true;surface.append(dot);
  let fracture:Point[]=[];
  let stroke:{id:number;rect:DOMRect;goal:Point;force:number}|undefined;
  let fiberSeed=1, fiberBias=0, lastFlap:ReturnType<typeof flapAtTip>, sampledVertices=0, appliedForce=-1;
  function randomFiber(){fiberSeed=(Math.imul(fiberSeed,1664525)+1013904223)>>>0;return fiberSeed/4294967296-.5;}
  function mark(pt?:Point){
    dot.hidden=!pt;if(!pt)return;
    dot.style.left=`${pt.x}%`;dot.style.top=`${pt.y}%`;
  }
  function gripPoint(pt:Point,r:DOMRect,alt=false,touch=false){
    if(staticOnly() || !shape().length)return;
    const radius=touch?17:10;
    if(fracture.length){const tip=fracture.at(-1)!;return Math.hypot((pt.x-tip.x)*r.width/100,(pt.y-tip.y)*r.height/100)<=radius?tip:undefined;}
    const stub=page.hasAttribute('data-book-stub');
    const hit=nearestEdge(shape(),pt,r.width,r.height,(a,b)=>{
      if(stub)return Math.max(a.x,b.x)>.015;
      const horizontal=(Math.abs(a.y)<.02&&Math.abs(b.y)<.02)||(Math.abs(a.y-100)<.02&&Math.abs(b.y-100)<.02);
      return horizontal||alt && Math.max(a.x,b.x)>.025 && Math.min(a.x,b.x)<99.975;
    });
    if(!hit||hit.pixels>radius||(!stub && (hit.point.x*r.width/100<8||(100-hit.point.x)*r.width/100<18)))return;
    return hit.point;
  }
  function manualState(){
    page.dataset.manualState=stroke?'pulling':fracture.length>1?'paused':'idle';
    page.dataset.manualVertices=String(fracture.length);
    const t=fracture.at(-1);if(t){page.dataset.manualTipX=t.x.toFixed(4);page.dataset.manualTipY=t.y.toFixed(4);}else{delete page.dataset.manualTipX;delete page.dataset.manualTipY;}
  }
  function showFracture(force=0){
    for(const side of faces) side.markCrack(fracture);
    if(!staticOnly() && fracture.length>1){
      if(sampledVertices!==fracture.length){lastFlap=flapAtTip(shape(),fracture);sampledVertices=fracture.length;appliedForce=-1;}
      if(lastFlap && Math.abs(force-appliedForce)>.005){for(const side of faces)side.manual(lastFlap,fracture,force);appliedForce=force;}
    }
    manualState();
  }
  function shape(){
    if(remaining)return remaining;
    if(progress===0)return wholeSheet();
    const state=page.dataset.bookCut?.match(/(-?[\d.]+)%\s+(-?[\d.]+)%/g);
    const poly=state?.map(pair=>{const [x,y]=pair.split(/%\s+/);return {x:parseFloat(x),y:parseFloat(y)};})??wholeSheet();
    // At complete scripted separation tip==100: the old partial-sheet mask
    // walks the bottom edge out and back. Keep just its physical cut boundary.
    if(model.pose.crack>=1 && poly.length>3) return [{x:0,y:0},...seam,{x:0,y:100}];
    return poly;
  }
  function drawFree(phase:number) {
    if(!remaining)return;
    for(const side of faces) side.freePaint(remaining,parcel,phase);
    progress=1-paperArea(remaining)/10000;
    const small=paperArea(remaining)<220||Math.max(0,...remaining.map(p=>p.x))<3.2;
    for(const node of [page,verso])node.toggleAttribute('data-book-stub',remaining.length>0&&small);
    surface.tabIndex=remaining.length?0:-1;
    surface.style.pointerEvents=remaining.length?'':'none';
    surface.setAttribute('aria-valuenow',String(Math.round(progress*100)));
    surface.setAttribute('aria-valuetext',remaining.length?'仍有纸张，可继续撕开':'纸张已撕完');
    page.dispatchEvent(new CustomEvent('tearchange',{bubbles:true,detail:{progress,state:remaining.length?'torn':'empty'}}));
  }
  const peel=createMotionProgress({durationMs:470,frame:drawFree});
  function clearStroke(){
    const id=stroke?.id;stroke=undefined;fracture=[];for(const side of faces) side.markCrack(fracture);lastFlap=undefined;sampledVertices=0;appliedForce=-1;mark();manualState();
    if(id!==undefined&&surface.hasPointerCapture(id))surface.releasePointerCapture(id);
  }
  function commit(cut:CutPieces){
    stop();release();drive=undefined;parcel=cut;remaining=cut.keep;
    const start=performance.now();
    function frame(now:number){const t=staticOnly()?1:clamp((now-start)/470);peel.seek(t);if(t<1)raf=requestAnimationFrame(frame);else{parcel=undefined;raf=0;}}
    frame(start);
  }
  function reset(){
    stop();clearStroke();release();drive=undefined;remaining=undefined;parcel=undefined;
    for(const node of [page,verso]){delete node.dataset.bookEmpty;delete node.dataset.bookStub;}
    surface.tabIndex=0;surface.style.removeProperty('pointer-events');
    model.restore(0,detachAt);track.seek(0);
  }
  function restoreSnapshot(value:unknown){
    if(!value||typeof value!=='object'||!('v' in value)||value.v!==2||!('progress' in value)||typeof value.progress!=='number'||!Number.isFinite(value.progress)||value.progress<0||value.progress>1)return false;
    if('remaining' in value && value.remaining!==undefined){
      if(!validPaper(value.remaining))return false;reset();remaining=value.remaining.map(q=>({...q}));peel.seek(1);
    }else {reset();seek(value.progress);}
    if('crack' in value && Array.isArray(value.crack) && value.crack.length>1 && value.crack.length<=700 && value.crack.every(q=>q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.x>=0&&q.x<=100&&q.y>=0&&q.y<=100)){
      fracture=value.crack.map(v=>({x:v.x,y:v.y}));fiberSeed='seed' in value?Number(value.seed)>>>0:1;showFracture(0);mark(fracture.at(-1));
    }
    return true;
  }
  function paint(p:number){
    progress=p;
    const pose=model.pose;
    const state=p===1?'torn':pose.detached?'falling':p>0||pose.strain>.001||Math.abs(pose.bend)>.002?'tearing':'intact';
    for(const side of faces) side.paint(p,state,pose);
    surface.setAttribute('aria-valuenow',String(Math.round(100*p)));
    surface.setAttribute('aria-valuetext',state==='intact'?'完整书页':state==='torn'?'页面已撕开':`撕开 ${Math.round(100*p)}%`);
    page.dispatchEvent(new CustomEvent('tearchange',{bubbles:true,detail:{progress:p,state}}));
  }
  const track=createMotionProgress({durationMs,frame:paint});
  const stop=()=>{cancelAnimationFrame(raf);raf=0;};
  function release(){model.end();}
  function sample(){
    const pose=model.pose;
    
    const dropFraction=model.fallProgress;
    const value=model.done?1:pose.detached?detachAt+(1-detachAt)*Math.min(.999,dropFraction):detachAt*pose.crack;
    track.seek(value);
  }
  function tick(time:number){
    raf=0;
    if(dead)return;
    const dt=Math.min(.06,Math.max(0,(time-previousTime)/1000)); previousTime=time;
    if(staticOnly()){
      const endpoint=model.pose.detached||drive?1:progress;
      release();drive=undefined;model.restore(endpoint,detachAt);track.seek(endpoint);return;
    }
    if(drive){
      drive.age+=dt;
      const t=clamp(drive.age/1.35), ease=t*t*(3-2*t);
      const distance=drive.distance*ease;
      model.pull(distance*.57,distance*.84);
    }
    model.advance(dt);
    if(drive && model.pose.detached){drive=undefined;model.end();}
    sample();
    if(model.moving)raf=requestAnimationFrame(tick);
  }
  function wake(){if(!raf&&!dead){previousTime=performance.now();raf=requestAnimationFrame(tick);}}
  function seek(value:number){
    if(dead||!Number.isFinite(value)||value<progress)return;
    stop();release();drive=undefined;
    model.restore(clamp(value),detachAt);sample();if(model.moving)wake();
  }
  function play(){
    if(dead||drive)return;
    clearStroke();
    if(remaining || model.done){const cut=autoCut(shape());if(cut)commit(cut);return;}

    stop();release();drive=undefined;
    if(staticOnly()){model.restore(1,detachAt);sample();return;}
    if(!model.pose.detached){
      model.begin();drive={age:0,distance:(model.feed(1)-model.feed(model.pose.crack)+.26)/1.0374};
    }
    wake();
  }
  function localPoint(e:PointerEvent,r:DOMRect){return {x:(e.clientX-r.left)*100/r.width,y:(e.clientY-r.top)*100/r.height};}
  function advanceCrack(budget:number){
    if(!stroke)return;
    const poly=shape(), goal=stroke.goal;
    if(page.hasAttribute('data-book-stub') && distance(fracture[0],goal)>3){clearStroke();commit({keep:[],scrap:poly,line:[]});return;}
    for(let i=0;i<budget;i++){
      const tip=fracture.at(-1)!, dx=goal.x-tip.x,dy=goal.y-tip.y,d=Math.hypot(dx,dy);
      const resistance=1.45+.25*Math.sin(fracture.length*.83);
      stroke.force=clamp((d-.35)/6);
      if(d<=resistance || fracture.length>=700)break;
      const travel=Math.min(.85,d-resistance+.05);
      const nx=-dy/d,ny=dx/d;
      fiberBias=Math.max(-.40,Math.min(.40,.50*fiberBias+randomFiber()*.58));
      const next={x:tip.x+travel*(dx/d+nx*fiberBias),y:tip.y+travel*(dy/d+ny*fiberBias)};
      if(fracture.length===1 && !contains(poly,next))break;
      const hit=fracture.length>1?hitAlong(poly,tip,next):undefined;
      if(hit){
        const complete=splitAtCrack(poly,[...fracture,hit.point]);
        if(complete){clearStroke();commit(complete);return;}
        break;
      }
      if(!contains(poly,next)||distance(tip,next)<.05)break;
      // A crack cannot cross its own earlier wake or turn back along a severed fibre.
      if(fracture.slice(0,-4).some(v=>distance(v,next)<.48))break;
      fracture.push(next);
    }
    if(stroke){showFracture(stroke.force);mark(fracture.at(-1));}
  }
  function frameCrack(){raf=0;if(stroke){advanceCrack(4);if(stroke)raf=requestAnimationFrame(frameCrack);}}
  function hover(e:PointerEvent){
    if(stroke||drive)return;
    const rect=page.getBoundingClientRect();mark(gripPoint(localPoint(e,rect),rect,e.altKey,e.pointerType==='touch'));
  }
  surface.addEventListener('cui:request-page-turn',e=>{
    const detail=(e as CustomEvent<{clientX:number;clientY:number;pointerType:string;altKey:boolean}>).detail;
    const rect=page.getBoundingClientRect();const pt={x:(detail.clientX-rect.left)*100/rect.width,y:(detail.clientY-rect.top)*100/rect.height};
    if(gripPoint(pt,rect,detail.altKey,detail.pointerType==='touch'))e.preventDefault();
  });
  surface.onpointerleave=()=>{if(!stroke)mark(fracture.at(-1));};
  surface.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||stroke||drive||remaining?.length===0)return;
    const rect=page.getBoundingClientRect(),pt=localPoint(e,rect),start=gripPoint(pt,rect,e.altKey,e.pointerType==='touch');
    if(!start)return;
    stop();surface.focus({preventScroll:true});e.preventDefault();
    if(!fracture.length){fracture=[start];const seed=new Uint32Array(1);crypto.getRandomValues(seed);fiberSeed=seed[0];fiberBias=0;}
    stroke={id:e.pointerId,goal:pt,rect,force:0};surface.setPointerCapture(e.pointerId);manualState();mark(start);
    raf=requestAnimationFrame(frameCrack);
  };
  surface.onpointermove=e=>{
    if(!stroke||e.pointerId!==stroke.id){hover(e);return;}
    stroke.goal=localPoint(e,stroke.rect);advanceCrack(4);
  };
  function pauseStroke(){
    if(!stroke)return;
    const id=stroke.id;stroke=undefined;stop();
    if(surface.hasPointerCapture(id))surface.releasePointerCapture(id);
    if(fracture.length<=1)fracture=[];
    showFracture(0);mark(fracture.at(-1));
  }
  surface.onpointerup=e=>{
    if(!stroke||stroke.id!==e.pointerId)return;
    stroke.goal=localPoint(e,stroke.rect);advanceCrack(4);pauseStroke();
  };
  surface.onpointercancel=surface.onlostpointercapture=e=>{if(stroke?.id===e.pointerId)pauseStroke();};
  surface.onkeydown=e=>{
    if(remaining?.length===0)return;
    if(staticOnly() || !['Enter',' ','Home','End','ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(e.key))return;
    e.stopPropagation();e.preventDefault();
    if(e.key==='Enter'||e.key===' '||e.key==='End'){play();return;}
    if(e.key==='ArrowRight'||e.key==='ArrowDown'){if(remaining)play();else seek(staticOnly()?1:progress+.065);}
  };
  function syncTearPolicy(){
    const disabled=staticOnly();
    surface.setAttribute('aria-disabled',String(disabled));
    if(disabled){
      stop();pauseStroke();mark();release();
      if(parcel){parcel=undefined;peel.seek(1);}
      else if(remaining) peel.seek(1);
      else {
        const endpoint=drive || model.pose.detached ? 1 : progress;
        drive=undefined;model.restore(endpoint,detachAt);track.seek(endpoint);
      }
    }else if(fracture.length>1){appliedForce=-1;showFracture(0);mark(fracture.at(-1));}
    surface.tabIndex=disabled || remaining?.length===0 ? -1 : 0;
  }
  manualState();track.seek(0);syncTearPolicy();
  const unsubscribe=subscribeCui(syncTearPolicy);
  reduced.addEventListener('change',syncTearPolicy);
  return {play,reset,seek,snapshot:()=>({v:2,progress,remaining:remaining?.map(p=>({...p})),crack:fracture.length>1?fracture.map(p=>({...p})):undefined,seed:fiberSeed}),restoreSnapshot,get progress(){return progress;},destroy(){
    if(dead)return;dead=true;unsubscribe();reduced.removeEventListener('change',syncTearPolicy);stop();clearStroke();release();peel.destroy();track.destroy();faces.forEach(f=>f.destroy());surface.remove();
  }};
}
