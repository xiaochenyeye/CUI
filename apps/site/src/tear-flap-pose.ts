import type { PaperPoint as Point } from './free-tear-geometry';

// Material lengths use page-width units. CSS percentages use page height on Y.
const ratio = 4 / 3;
function clip(points:Point[], n:Point, tip:Point, limit:number, sign:number) {
  const result:Point[]=[];
  const depth=(q:Point)=>sign*((q.x-tip.x)*n.x+(q.y-tip.y)*ratio*n.y-limit);
  for(let i=0;i<points.length;i++) {
    const a=points[i], b=points[(i+1)%points.length], da=depth(a), db=depth(b);
    if(da>=0)result.push(a);
    if((da<0)!==(db<0)) {const t=da/(da-db);result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});}
  }
  return result;
}

/** Cylindrical flexure. At the joined edge both position and slope match the
 * resting sheet. The sheet shortens only in projection as the free lip rises. */
export function flapPose(poly:Point[], tip:Point, hinge:Point, start:Point, angle:number, reverse:boolean, count:number) {
  const ax=hinge.x-tip.x, ay=(hinge.y-tip.y)*ratio, length=Math.hypot(ax,ay)||1;
  const direction=Math.sign(ax*(start.y-tip.y)*ratio-ay*(start.x-tip.x))||1;
  const n={x:-direction*ay/length,y:direction*ax/length};
  const span=Math.max(.01,...poly.map(q=>(q.x-tip.x)*n.x+(q.y-tip.y)*ratio*n.y));
  const mirror=reverse?-1:1;
  const distanceStep=span/count;
  let u=0,z=0;
  return Array.from({length:count},(_,i)=>{
    const lo=i*distanceStep, hi=lo+distanceStep;
    const a=angle*i/count,b=angle*(i+1)/count, delta=b-a;
    const cs=delta?(Math.sin(b)-Math.sin(a))/delta:1;
    const sn=delta?(Math.cos(a)-Math.cos(b))/delta:0;
    // Each 3D secant meets the previous one exactly. Translation is relative
    // to the crack tip, which is also the perspective centre.
    const ux=n.x*(cs-1),uy=n.y*(cs-1), off=u-lo*cs,alt=z-lo*sn;
    const k=mirror*n.x;
    const matrix=[1+ux*n.x,uy*k,sn*k,0,mirror*ux*n.y,1+uy*n.y,sn*n.y,0,-mirror*n.x*sn,-n.y*sn,cs,0,0,0,0,1];
    let shape=clip(poly,n,tip,i===0?-1000:lo-.08,1);
    shape=clip(shape,n,tip,i===count-1?1000:hi+.08,-1);
    const shadow = shape.map(q=>{
      const depth=(q.x-tip.x)*n.x+(q.y-tip.y)*ratio*n.y;
      const raised=Math.max(0,z+(depth-lo)*sn);
      const delta=u+(depth-lo)*cs-depth;
      const x=q.x+n.x*delta;
      return {x:(reverse?100-x:x)+raised*.19,y:q.y+(n.y*delta+raised*.29)/ratio};
    });
    u+=distanceStep*cs; z+=distanceStep*sn;
    return {shape,matrix,shadow,offset:{x:mirror*n.x*off,y:n.y*off/ratio,z:alt},back:cs<0,light:.13*(1-cs)+.06*Math.sin(a),z};
  });
}
