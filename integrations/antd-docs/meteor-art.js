// The bitmap is painted once in flight coordinates, nose pointing right.
function paintMeteor(canvas) {
  canvas.width = 520;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let seed = 947;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const glow = (x, y, r, core, edge) => {
    const ink = ctx.createRadialGradient(x, y, 0, x, y, r);
    ink.addColorStop(0, core);
    ink.addColorStop(1, edge);
    ctx.fillStyle = ink;
    ctx.fillRect(x-r, y-r, 2*r, 2*r);
  };
  for (let i = 0; i < 60; i++) {
    const t = i / 60;
    const x = 40 + 403*t;
    const y = 73 + Math.sin(t*12)*8 + (random()-.5)*(44-32*t);
    glow(x, y, (15+random()*21)*(1.25-.45*t), `rgba(70,58,60,${.08+.44*t})`, 'rgba(60,43,47,0)');
  }
  glow(452, 73, 70, '#ffd488', 'rgba(255,82,0,0)');
  // Interleave dark gaps, long amber streamers and the short molten sheath.
  for (let i = 0; i < 33; i++) {
    const y = 72+(random()-.5)*48;
    const x = 52+random()*293;
    const sway = (random()-.5)*36;
    const ink = ctx.createLinearGradient(x, 0, 465, 0);
    ink.addColorStop(0, 'rgba(190,60,19,0)');
    ink.addColorStop(.5, i%3 ? '#eb6023a6' : '#9a3823a0');
    ink.addColorStop(1, i%3 ? '#ffe29d' : '#ff9633');
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(463,y-3-random()*8);
    ctx.bezierCurveTo(383,y-12, x+64,y+sway, x,y+sway*.6);
    ctx.bezierCurveTo(x+100,y+sway+6, 389,y+9, 463,y+6);
    ctx.fill();
  }
  ctx.translate(454,72);
  const rim = [[-33,-8],[-27,-21],[-15,-27],[-4,-25],[8,-29],[21,-20],[30,-16],[35,-5],[32,9],[22,19],[12,23],[2,26],[-11,22],[-23,20],[-31,9]];
  ctx.beginPath();
  rim.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath();
  ctx.fillStyle='#52382e'; ctx.fill();
  ctx.strokeStyle='#ffba59'; ctx.lineWidth=4; ctx.stroke();
  ctx.clip();
  const shades=['#332e31','#51413c','#986449','#695045','#47393b','#aa7754','#6b4c42'];
  rim.forEach(([x,y],i) => {
    const [nx,ny]=rim[(i+1)%rim.length];
    ctx.fillStyle=shades[i%shades.length];
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(nx,ny); ctx.lineTo(-6,3); ctx.fill();
  });
  for(let i=0;i<105;i++) {
    const x=random()*68-33, y=random()*56-28, r=.4+random()**3*4;
    ctx.beginPath(); ctx.ellipse(x,y,r*1.4,r,.45,0,Math.PI*2);
    ctx.fillStyle=i%4 ? '#291f2296' : '#edbb8c85'; ctx.fill();
  }
  ctx.beginPath(); ctx.moveTo(17,-26); ctx.lineTo(13,-13); ctx.lineTo(18,-8); ctx.lineTo(13,0); ctx.lineTo(15,6);
  ctx.lineWidth=1.3; ctx.strokeStyle='#ffad50'; ctx.stroke();
}

export function createMeteorArt(layer, {launchX, launchY, hitX, hitY, width, height}) {
  const doc = layer.ownerDocument;
  const reduced = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const root = doc.createElement('div');
  root.setAttribute('aria-hidden','true'); root.inert=true;
  root.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict';
  layer.append(root);
  const size = Math.min(1.55, Math.max(.65, Math.min(width/650, height/470)));
  const trajectory = Math.atan2(hitY-launchY,hitX-launchX);
  const body = doc.createElement('canvas');
  if (!reduced) paintMeteor(body);
  body.style.cssText=`position:absolute;width:${520*size}px;height:${144*size}px;left:${-454*size}px;top:${-72*size}px;transform-origin:${454*size}px ${72*size}px;opacity:0`;
  root.append(body);
  const pose = (x,y,s) => `translate3d(${x}px,${y}px,0) rotate(${trajectory}rad) scale(${s})`;
  let impacted = false;
  function burst(w,h,css,frames,duration) {
    const el=doc.createElement('div');
    el.style.cssText=`position:absolute;left:${hitX-w/2}px;top:${hitY-h/2}px;width:${w}px;height:${h}px;${css}`;
    root.append(el);
    el.animate(frames,{duration,fill:'both'}).onfinish=()=>el.remove();
  }
  return {
    flight(duration) {
      return body.animate([
        {transform:pose(launchX,launchY,.32), opacity:reduced ? 0 : 1},
        {transform:pose(hitX,hitY,1), opacity:reduced ? 0 : 1},
      ], {duration:reduced ? 0 : duration,easing:'cubic-bezier(.44,.11,.82,.65)',fill:'both'});
    },
    explode(duration) {
      body.remove();
      if (impacted || reduced || duration <= 0) return;
      impacted=true;
      const radius=Math.min(255, Math.min(width*.38,height*.34));
      burst(radius*1.8,radius*1.1,'background:radial-gradient(ellipse,#ffedb8 0%,#ffb04ae6 18%,#e7541970 42%,transparent 70%)',[
        {transform:'scale(.14)',opacity:1},{transform:'scale(1)',opacity:.85,offset:.28},{transform:'scale(1.2)',opacity:0}
      ],duration*.48);
      burst(radius*2,radius*.76,'border-radius:50%;border:3px solid #e5ac7999;box-shadow:0 3px 8px #68504065,inset 0 3px 6px #ffcf9d88',[
        {transform:'scale(.04)',opacity:.9},{transform:'scale(.94)',opacity:.42,offset:.51},{transform:'scale(1.32)',opacity:0}
      ],duration*.85);
      for(let i=0;i<7;i++) {
        const angle = (i+.4)*Math.PI*2/7;
        const x=Math.cos(angle)*radius*.8, y=Math.sin(angle)*radius*.31-radius*.12;
        const dust=`radial-gradient(ellipse at 39% 46%,#b78b68ae,transparent 49%),radial-gradient(ellipse at 60% 53%,#73625eaa,transparent 50%),radial-gradient(ellipse at 50% 61%,#cc9c75b0,transparent 62%)`;
        burst(radius*.92,radius*.65,`background:${dust}`, [
          {transform:'scale(.12)',opacity:.1},{transform:`translate(${x*.45}px,${y*.46}px) scale(.72)`,opacity:.9,offset:.26},
          {transform:`translate(${x}px,${y-radius*.16}px) scale(1.36)`,opacity:0}
        ],duration);
      }
      for(let i=0;i<15;i++) {
        const a=i*2.39996;
        const vx=Math.cos(a)*radius*(.64+(i%4)*.22), vy=-(.35+(Math.sin(a)+1)*.48)*radius;
        const gravity=radius*(.64+i%3*.12), stone=(i%3===0), w=(stone ? 12+i%5 : 4+i%4)*size;
        const frames=[0,.25,.5,.75,1].map(t=>({
          transform:`translate(${vx*t}px,${vy*t+gravity*t*t}px) rotate(${a+t*5}rad) scale(${1-.48*t})`,opacity:t<=.5 ? 1 : 2*(1-t)
        }));
        burst(w,w*(stone ? .73 : .49),stone ? 'clip-path:polygon(7% 27%,51% 0,100% 34%,79% 83%,33% 100%,0 64%);background:linear-gradient(160deg,#f4aa64 9%,#70504a 38%,#30282b 72%)' : 'border-radius:60%;background:#ffd087;box-shadow:0 0 5px #ff771c',frames,duration*(.79+i%5*.05));
      }
    },
  };
}
