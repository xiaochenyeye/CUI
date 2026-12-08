import { boardMm, caliper, viewDrop } from './book-paper';

// A developable sheet wraps around a cylinder whose axis follows the fold line.
// Coordinates are material coordinates on the front face, in CSS pixels.
export interface Point { x: number; y: number }
export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number }
export interface Panel { polygon: Point[]; matrix: Affine; back: boolean; ink: number; shading?: string; shadow: Affine; rim?: Point[][] }
export function projected(polygon: Point[], m: Affine): Point[] {
  return polygon.map(p=>({ x:m.a*p.x+m.c*p.y+m.e, y:m.b*p.x+m.d*p.y+m.f }));
}
/** Nonzero winding fills overlapping footprints without cutting holes at a reflected face. */
export function silhouette(panels: Panel[], shadow=false) {
  return panels.map(panel=>{
    if(panel.polygon.length<3) return '';
    const m=shadow?panel.shadow:panel.matrix, points=projected(panel.polygon,m);
    if(m.a*m.d-m.b*m.c<0) points.reverse();
    return 'M'+points.map(v=>`${v.x.toFixed(3)},${v.y.toFixed(3)}`).join('L')+'Z';
  }).join('');
}
const boardViewTilt = viewDrop;
const boardThickness = (width:number) => caliper(width,boardMm);

// Rotate both skins around a pin through the board's centre plane. The
// vertical projection offset registers the uppermost skin to the live page at rest.
function boardSkin(mid:Affine, direction:number, sine:number, cosine:number, half:number, depth:number):Affine {
  return {...mid, e:mid.e - direction * depth * sine,
    f:mid.f + boardViewTilt * (half - depth * cosine)};
}

export function boardPanels(w:number,h:number,direction:number,p:number):Panel[] {
  const angle=Math.PI*p, sine=Math.sin(angle), cosine=Math.cos(angle);
  const mid=rigidPose(w,direction,p), half=boardThickness(w)/2;
  const heightSlope=direction*sine, hinge=direction===1?0:w;
  return [false,true].map(back=>{
    const depth=back?-half:half;
    const m=boardSkin(mid,direction,sine,cosine,half,depth);
    const z0=depth*cosine-half-heightSlope*hinge;
    const shadow={...m,a:m.a+.22*heightSlope,b:m.b+.48*heightSlope,e:m.e+.22*z0,f:m.f+.48*z0};
    return {matrix:m,shadow,polygon:back===(p>.5)?rect(w,h):[],back,ink:.17*sine};
  });
}

/** The raised fore-edge and the near (tail) edge of a cloth-wrapped board.
 * Each has a core and a narrow turned lip on either skin. Coordinates share
 * the print's material frame, including when its projected width reaches zero. */
export function boardRimFaces(w:number,h:number,direction:number,p:number) {
  const angle=Math.PI*p, sine=Math.sin(angle), cosine=Math.cos(angle);
  const half=boardThickness(w)/2, mid=rigidPose(w,direction,p);
  const fore=direction>0?w:0, hinge=w-fore;
  const depths=[-half,-half*.7,half*.7,half];
  const crossSections=depths.map(depth=>{
    const m=boardSkin(mid,direction,sine,cosine,half,depth);
    return projected([{x:fore,y:0},{x:fore,y:h},{x:hinge,y:h}],m);
  });
  const faces=[];
  for (const edge of ['tail','fore'] as const) {
    const [a,b]=edge==='tail'?[1,2]:[0,1];
    for(let i=0;i<3;i++) {
      const lower=crossSections[i],upper=crossSections[i+1];
      const polygon=[lower[a],lower[b],upper[b],upper[a]];
      // One stationary key light from the upper left, with the fore-edge's
      // rotating normal (direction*cosine, 0, sine) and a darker tail.
      const light=edge==='fore'?Math.max(0,.82*sine-.32*direction*cosine):.04;
      const base=i===1?[30,48,57]:i===2?[49,70,79]:[35,53,65];
      const color=`rgb(${base.map(c=>Math.round(c*(.86+.68*light))).join(' ')})`;
      faces.push({polygon,color});
    }
  }
  return faces;
}

export function createBoardRim() {
  const svgNS='http://www.w3.org/2000/svg';
  const element=document.createElementNS(svgNS,'svg');
  element.setAttribute('aria-hidden','true');
  element.classList.add('bt-board-rim');
  element.style.cssText='position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';
  const polygons=Array.from({length:6},()=>{
    const poly=document.createElementNS(svgNS,'polygon');
    element.append(poly);
    return poly;
  });
  return {element,paint(w:number,h:number,direction:number,phase:number) {
    boardRimFaces(w,h,direction,phase).forEach((face,i)=>{
      polygons[i].setAttribute('points',face.polygon.map(v=>`${v.x.toFixed(3)},${v.y.toFixed(3)}`).join(' '));
      polygons[i].setAttribute('fill',face.color);
    });
  }};
}
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

function clip(points: Point[], normal: Point, limit: number, sign: number) {
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const start = points[i], end = points[(i + 1) % points.length];
    const a = sign * (start.x * normal.x + start.y * normal.y - limit);
    const b = sign * (end.x * normal.x + end.y * normal.y - limit);
    if (a >= 0) result.push(start);
    if ((a < 0) !== (b < 0)) {
      const t = a / (a - b);
      result.push({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
    }
  }
  return result;
}

export const identity: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
export const rect = (w: number, h: number): Point[] => [{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];

export function rigidPose(w: number, direction: number, progress: number): Affine {
  const angle = Math.PI * progress;
  const a = Math.cos(angle), b = -direction * .16 * Math.sin(angle);
  const hinge = direction === 1 ? 0 : w;
  return { a, b, c:0, d:1, e:hinge * (1 - a), f:-b * hinge };
}

export const curlBands = 8;
// bookCut is a CSS percentage polygon in the local (readable) face coordinates.
// Normalize its winding so overlapping cylindrical bands accumulate in SVG nonzero fill.
export function readBookCut(value:string | undefined, w:number, h:number, mirror=false):Point[] | undefined {
  const match=value?.match(/^polygon\((.*)\)$/);
  if(!match) return;
  const points:Point[]=[];
  for(const pair of match[1].split(',')) {
    const xy=pair.trim().match(/^(-?[\d.]+)%\s+(-?[\d.]+)%$/);
    if(!xy) return;
    const x=Number(xy[1]),y=Number(xy[2]);
    if(!Number.isFinite(x)||!Number.isFinite(y)) return;
    points.push({x:(mirror?100-x:x)*w/100,y:y*h/100});
  }
  if(points.length<3) return;
  const area=points.reduce((sum,a,i)=>{const b=points[(i+1)%points.length];return sum+a.x*b.y-a.y*b.x;},0);
  if(area<0) points.reverse();
  return points;
}

/** Hit testing and rendering both consume the same percentage polygon in print coordinates. */
export function hitPaperEdge(x:number, y:number, w:number, h:number, side:number, single:boolean, cut?:Point[], stub=false) {
  if (x<0 || x>w || y<0 || y>h || cut?.length===0) return 0;
  const zone=clamp(w*.10,26,46);
  const outer=x<zone?-1:x>w-zone?1:0;
  const direction=side===0?-1:1;
  if (!cut) return single || outer===direction ? outer : 0;
  let inside=false, boundary=false, nearTear=false;
  for (let i=0;i<cut.length;i++) {
    const a=cut[i], b=cut[(i+1)%cut.length];
    if ((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) inside=!inside;
    const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
    if (!length) continue;
    const t=clamp(((x-a.x)*dx+(y-a.y)*dy)/length,0,1);
    const sq=(x-a.x-t*dx)**2+(y-a.y-t*dy)**2;
    if(sq<1e-6) boundary=true;
    const at=(a:number,b:number,e:number)=>Math.abs(a-e)<.01 && Math.abs(b-e)<.01;
    const frame=at(a.x,b.x,0)||at(a.x,b.x,w)||at(a.y,b.y,0)||at(a.y,b.y,h);
    if (!frame && sq<=(stub?1:64)) nearTear=true;
  }
  if (!inside && !boundary) return 0;
  // A shortened remnant may sit wholly inside the old rectangular hit band.
  // Only its surviving straight fore-edge (if present at this y) can be gripped there.
  if (outer && (single || outer===direction)) {
    const edgeX=outer===1?w:0;
    if (cut.some((a,i)=>{
      const b=cut[(i+1)%cut.length];
      return Math.abs(a.x-edgeX)<.01 && Math.abs(b.x-edgeX)<.01 && y>=Math.min(a.y,b.y) && y<=Math.max(a.y,b.y);
    })) return outer;
  }
  return nearTear?direction:0;
}

export function curlPose(w:number, h:number, direction:number, p:number, grip:number, lift:number, thickness=0, cut?:Point[]): Panel[] {
  const corners = cut ?? rect(w,h);
  const outer = direction === 1 ? w : 0;
  const hinge = w-outer;
  // Scale the path to the outermost material still attached to the hinge.
  const reach = cut?.length ? cut.reduce((d,q)=>Math.max(d,Math.abs(q.x-hinge)),0) : w;
  const travel = Math.max(.001, 2 * reach * p);
  // Near the gutter both bound corners must remain seated. Project the allowed
  // drag tilt into a shrinking cone as the fold approaches the opposite side.
  const vertical = clamp(lift, -h*.48, h*.48) * (1 - p*p);
  const tilt = clamp(vertical / travel, -.68 * (1-p), .68 * (1-p));
  const length = Math.hypot(1, tilt);
  const n = { x: direction / length, y: -tilt / length };
  // A wider curl rises on a fast, broad turn. At both handoffs the radius is zero.
  const radius = Math.max(.001, Math.min(w*.073 * Math.sin(p*Math.PI)**.72, travel*.17));
  const arc = Math.PI * radius;
  const cornerDistance = (hinge+direction*reach)*n.x + grip*n.y;
  const crease = cornerDistance - (travel*length + arc)/2;
  const out: Panel[] = [];
  function emit(lo:number, hi:number, slope:number, intercept:number, zSlope:number, zIntercept:number, back:boolean, ink:number) {
    // Adjacent clip paths rasterize in separate GPU layers; coverage does not
    // sum to one over ink on the layer below. Bleed ACROSS interior strip
    // joints only, never beyond the four paper edges. Tangent planes agree
    // at the joint and differ subpixel in this narrow overlap.
    const bleed=Math.min(1.4/Math.max(.28,Math.abs(slope)),(hi-lo)*.15);
    let polygon = clip(corners, n, crease+lo-bleed, 1);
    polygon = clip(polygon,n,crease+hi+bleed,-1);
    // q = v + n·(projected material distance - original distance) + view·height.
    const ux = n.x*(slope-1), uy = n.y*(slope-1)-.2*zSlope;
    const matrix = { a:1+ux*n.x, b:uy*n.x, c:ux*n.y, d:1+uy*n.y,
      e:n.x*intercept-ux*crease, f:n.y*intercept-.2*zIntercept-uy*crease };
    // Project the actual 3D sheet onto z=0 along the upper-left light rays.
    const lx=.22*zSlope, ly=.48*zSlope, z0=zIntercept-zSlope*crease;
    const shadow={a:matrix.a+lx*n.x,b:matrix.b+ly*n.x,c:matrix.c+lx*n.y,d:matrix.d+ly*n.y,e:matrix.e+.22*z0,f:matrix.f+.48*z0};
    const rim:Point[][]=[];
    if (thickness>0) {
      // The two skins lie half a caliper on either side of the bent neutral
      // surface. Project their common edge through the local cylinder normal.
      const norm=Math.hypot(slope,zSlope)||1;
      const dx=-n.x*zSlope*thickness/norm, dy=(-n.y*zSlope-viewDrop*slope)*thickness/norm;
      for(let i=0;i<polygon.length;i++) {
        const a=polygon[i], b=polygon[(i+1)%polygon.length];
        const outerEdge=Math.abs(a.x-outer)<1e-5 && Math.abs(b.x-outer)<1e-5;
        const tailEdge=Math.abs(a.y-h)<1e-5 && Math.abs(b.y-h)<1e-5;
        // On a damaged leaf, draw the ragged boundary that remains in this
        // band. Intersections introduced by the band itself are internal.
        const atLimit=(limit:number)=>Math.abs(a.x*n.x+a.y*n.y-limit)<1e-5 && Math.abs(b.x*n.x+b.y*n.y-limit)<1e-5;
        const tearEdge=cut && !atLimit(crease+lo-bleed) && !atLimit(crease+hi+bleed)
          && !(Math.abs(a.x-(w-outer))<1e-5 && Math.abs(b.x-(w-outer))<1e-5)
          && !(Math.abs(a.y)<1e-5 && Math.abs(b.y)<1e-5);
        if(!outerEdge && !tailEdge && !tearEdge) continue;
        const [u,v]=projected([a,b],matrix);
        rim.push([{x:u.x-dx/2,y:u.y-dy/2},{x:v.x-dx/2,y:v.y-dy/2},
          {x:v.x+dx/2,y:v.y+dy/2},{x:u.x+dx/2,y:u.y+dy/2}]);
      }
      const sign=back?-1:1;
      matrix.e+=sign*dx/2; matrix.f+=sign*dy/2;
    }
    out.push({polygon, matrix, back, ink, shadow,rim});
  }
  const far = 4*(w+h);
  emit(-far,0,1,0,0,0,false,0);
  for(let i=0;i<curlBands;i++) {
    const t0=Math.PI*i/curlBands, t1=Math.PI*(i+1)/curlBands, mid=(t0+t1)/2;
    const lo=t0*radius, hi=t1*radius;
    const slope=(Math.sin(t1)-Math.sin(t0))/(t1-t0);
    const zSlope=(Math.cos(t0)-Math.cos(t1))/(t1-t0);
    const back=mid>Math.PI/2;
    emit(lo,hi,slope,radius*Math.sin(t0)-slope*lo,zSlope,radius*(1-Math.cos(t0))-zSlope*lo,back,1);
    // Gradient coordinates remain in material space, matching illumination on
    // both sides of every tessellation boundary.
    const origin = Math.min(0,n.x*w) + Math.min(0,n.y*h);
    const angle = Math.atan2(n.x,-n.y);
    // Lambertian key light; reverse the normal when the verso faces up.
    // A soft fill preserves the printed ink at grazing angles.
    const shade = (t:number) => {
      const key=(.36*n.x+.24*n.y)*Math.sin(t)+.90*Math.cos(t);
      const lambert=Math.max(0,(back?-1:1)*key);
      return clamp((1-lambert/.90)*.28 + (back?.035*Math.sin(p*Math.PI):0),0,.34);
    };
    out[out.length-1].shading = `linear-gradient(${angle}rad, rgb(33 24 7 / ${shade(t0)}) ${crease+lo-origin}px, rgb(33 24 7 / ${shade(t1)}) ${crease+hi-origin}px)`;
  }
  emit(arc,far,-1,arc,0,2*radius,true,.035*Math.sin(p*Math.PI));
  return out;
}
