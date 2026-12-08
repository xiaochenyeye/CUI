// Percent coordinates in the recto's material space. x=0 is the binding.
export type PaperPoint = { x:number; y:number };
export const wholeSheet=():PaperPoint[]=>[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}];
export const EMPTY_CUT='polygon(0% 0%,0% 0%,0% 0%)';
const eps=1e-6;
const sub=(a:PaperPoint,b:PaperPoint)=>({x:a.x-b.x,y:a.y-b.y});
const cross=(a:PaperPoint,b:PaperPoint)=>a.x*b.y-a.y*b.x;
export const distance=(a:PaperPoint,b:PaperPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
export function paperArea(p:PaperPoint[]) {return Math.abs(p.reduce((a,v,i)=>a+cross(v,p[(i+1)%p.length]),0))/2;}
export function contains(p:PaperPoint[],q:PaperPoint) {
  let inside=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const a=p[i],b=p[j];
    if((a.y>q.y)!==(b.y>q.y) && q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}
function tidy(p:PaperPoint[]){
  const kept=p.filter((v,i)=>i===0||distance(v,p[i-1])>.012);
  if(kept.length>1&&distance(kept[0],kept[kept.length-1])<.012)kept.pop();
  return kept;
}
function intersect(a:PaperPoint,b:PaperPoint,c:PaperPoint,d:PaperPoint){
  const r=sub(b,a),s=sub(d,c),den=cross(r,s),v=sub(c,a);
  if(Math.abs(den)<eps)return;
  const t=cross(v,s)/den,u=cross(v,r)/den;
  if(t < -eps || t>1+eps || u < -eps || u>1+eps)return;
  return {t,u,point:{x:c.x+Math.max(0,Math.min(1,u))*s.x,y:c.y+Math.max(0,Math.min(1,u))*s.y}};
}
function simple(points:PaperPoint[],closed:boolean){
  const count=points.length-(closed?0:1);
  for(let i=0;i<count;i++)for(let j=i+2;j<count;j++){
    if(closed&&i===0&&j===count-1)continue;
    if(intersect(points[i],points[(i+1)%points.length],points[j],points[(j+1)%points.length]))return false;
  }
  return true;
}
export function validPaper(value:unknown):value is PaperPoint[]{
  if(!Array.isArray(value)||value.length>1600)return false;
  if(value.length===0)return true;
  if(value.length<3||!value.every(q=>q && Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.x>=0&&q.x<=100&&q.y>=0&&q.y<=100))return false;
  return spine(value)>.02 && paperArea(value)>.01 && simple(value,true);
}
function spine(p:PaperPoint[]) {return p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+(Math.max(a.x,b.x)<.015?Math.abs(a.y-b.y):0);},0);}
function firstHit(p:PaperPoint[],a:PaperPoint,b:PaperPoint){
  let hit: {point:PaperPoint;index:number;t:number}|undefined;
  p.forEach((c,index)=>{const item=intersect(a,b,c,p[(index+1)%p.length]);if(item&&(!hit||item.t<hit.t))hit={...item,index};});
  return hit;
}
function toward(a:PaperPoint,b:PaperPoint) { const d=distance(a,b)||1;return{x:a.x+(b.x-a.x)*400/d,y:a.y+(b.y-a.y)*400/d}; }
export type CutPieces = { keep:PaperPoint[]; scrap:PaperPoint[]; line:PaperPoint[] };
export function splitPaper(sheet:PaperPoint[],gesture:PaperPoint[]):CutPieces|undefined {
  if(sheet.length<3||gesture.length<2||!contains(sheet,gesture[0]))return;
  const points=gesture.filter((q,i)=>i===0||distance(q,gesture[i-1])>.04);
  if(points.length<2)return;
  const start=firstHit(sheet,points[0],toward(points[1],points[0]));if(!start)return;
  const line=[start.point];let end:ReturnType<typeof firstHit>;
  for(let i=0;i<points.length;i++){
    if(i>0){end=firstHit(sheet,points[i-1],points[i]);if(end)break;}
    line.push(points[i]);
  }
  end??=firstHit(sheet,points.at(-1)!,toward(points.at(-2)!,points.at(-1)!));
  if(!end||distance(start.point,end.point)<.7)return;
  line.push(end.point);
  return partition(sheet,tidy(line),start,end);
}

type BoundaryPoint = {point:PaperPoint; index:number};
function partition(sheet:PaperPoint[],path:PaperPoint[],start:BoundaryPoint,end:BoundaryPoint):CutPieces|undefined {
  if(path.length<2||!simple(path,false))return;
  const perimeter=(from:BoundaryPoint,to:BoundaryPoint)=>{
    const vertices:PaperPoint[]=[];
    // In the same edge case, travel clockwise past the edge endpoint only if needed.
    const wraps=from.index===to.index && distance(sheet[from.index],to.point)<distance(sheet[from.index],from.point);
    const hops=wraps?sheet.length:(to.index-from.index+sheet.length)%sheet.length;
    for(let k=1;k<=hops;k++)vertices.push(sheet[(from.index+k)%sheet.length]);
    return vertices;
  };
  const a=tidy([...path,...perimeter(end,start)]), b=tidy([...path].reverse().concat(perimeter(start,end)));
  if(!simple(a,true)||!simple(b,true)||Math.min(paperArea(a),paperArea(b))<.9)return;
  if(Math.abs(paperArea(a)+paperArea(b)-paperArea(sheet))>.15)return;
  const sa=spine(a),sb=spine(b);
  const [keep,scrap]=sa>sb+eps||(Math.abs(sa-sb)<eps&&paperArea(a)>paperArea(b))?[a,b]:[b,a];
  return {keep:paperArea(keep)<16||spine(keep)<.02?[]:keep,scrap,line:path};
}
export function nearestEdge(sheet:PaperPoint[],q:PaperPoint,width=100,height=100,allowed?:(a:PaperPoint,b:PaperPoint)=>boolean){
  let best:{point:PaperPoint;index:number;pixels:number}|undefined;
  for(let i=0;i<sheet.length;i++){
    const a=sheet[i],b=sheet[(i+1)%sheet.length]; if(allowed&&!allowed(a,b))continue;
    const dx=(b.x-a.x)*width/100,dy=(b.y-a.y)*height/100,span=dx*dx+dy*dy;
    if(span<eps)continue;
    const t=Math.max(0,Math.min(1,((q.x-a.x)*width/100*dx+(q.y-a.y)*height/100*dy)/span));
    const point={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
    const pixels=Math.hypot((q.x-point.x)*width/100,(q.y-point.y)*height/100);
    if(!best||pixels<best.pixels)best={point,index:i,pixels};
  }
  return best;
}
export function splitAtCrack(sheet:PaperPoint[],path:PaperPoint[]):CutPieces|undefined {
  if(path.length<3)return;
  const start=nearestEdge(sheet,path[0]),end=nearestEdge(sheet,path.at(-1)!);
  if(!start||!end||start.pixels>.015||end.pixels>.015)return;
  return partition(sheet,tidy([start.point,...path.slice(1,-1),end.point]),start,end);
}
export function hitAlong(sheet:PaperPoint[],a:PaperPoint,b:PaperPoint){return firstHit(sheet,a,b);}

/** For rendering a partial tear, the unbroken continuation is a bending axis.
 * This temporary construction never becomes a fracture or a saved cut. */
export function flapAtTip(sheet:PaperPoint[],path:PaperPoint[]){
  if(path.length<2)return;
  const from=nearestEdge(sheet,path[0]),tip=path.at(-1)!;
  if(!from)return;
  // Material beyond the tip is still joined. Choose a bending axis transverse
  // to the detached tongue's length, towards its free side (away from spine).
  const start=path[0], dx=tip.x-start.x, dy=(tip.y-start.y)*4/3;
  const length=Math.hypot(dx,dy)||1;
  const right=dy<0?-1:1, ax=right*dy/length, ay=-right*dx/length;
  for(const offset of [0,.18,-.18,.36,-.36,Math.PI]){
    const c=Math.cos(offset),s=Math.sin(offset);
    const target={x:tip.x+300*(ax*c-ay*s),y:tip.y+225*(ax*s+ay*c)};
    const end=firstHit(sheet,tip,target);if(!end||end.t<.0001)continue;
    const pieces=partition(sheet,tidy([...path,end.point]),from,end);
    if(pieces)return {pieces,hinge:end.point};
  }
}
/** Cut a parcel from the exposed edge; use all line crossings to support concave remainders. */
export function autoCut(sheet:PaperPoint[]):CutPieces|undefined {
  if(!sheet.length)return;
  if(paperArea(sheet)<220 || Math.max(...sheet.map(q=>q.x))<3.2)return {keep:[],scrap:sheet,line:[]};
  const xs=sheet.map(q=>q.x),xmin=Math.min(...xs),xmax=Math.max(...xs);
  for(const f of [.6,.43,.72]){
    const x=xmin+(xmax-xmin)*f;
    const hits=sheet.flatMap((a,i)=>{const h=intersect({x,y:-1},{x,y:101},a,sheet[(i+1)%sheet.length]);return h?[h.point.y]:[];}).sort((a,b)=>a-b);
    let best:CutPieces|undefined;
    for(let i=0;i+1<hits.length;i++){
      const lo=hits[i],hi=hits[i+1];if(hi-lo<1)continue;
      const y=(lo+hi)/2;if(!contains(sheet,{x,y}))continue;
      const cut=splitPaper(sheet,[{x,y:lo+.1},{x,y},{x,y:hi-.1}]);
      if(cut&&(!best||paperArea(cut.scrap)>paperArea(best.scrap)))best=cut;
    }
    if(best)return best;
  }
  return {keep:[],scrap:sheet,line:[]};
}
