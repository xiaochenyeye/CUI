/** Positions and translations are measured in page widths; time in seconds, angles in radians. */
export interface TearPose {
  crack: number; strain: number; bend: number; lift: number;
  dx: number; dy: number; angle: number; detached: boolean; opacity?: number;
}
const bound = (v:number, low:number, high:number) => Math.min(high,Math.max(low,v));
const still = ():TearPose => ({crack:0,strain:0,bend:0,lift:0,dx:0,dy:0,angle:0,detached:false,opacity:1});
const sites = [.14,.47,.81];

/** A cohesive-zone approximation. A pull spring stores elastic work. Once the
 * current bond exceeds its resistance, unzipping adds free material length,
 * relieving tension until the next bonds take up the load. */
export function createTearPhysics(seam:readonly {x:number;y:number}[]) {
  const pose = still();
  const paths = [0];
  for(let i=1;i<seam.length;i++) paths.push(paths[i-1]+Math.hypot((seam[i].x-seam[i-1].x)/100, (seam[i].y-seam[i-1].y)/75));
  const arcLength = (f:number) => {
    const n=bound(f,0,1)*(paths.length-1), i=Math.floor(n);
    return paths[i]+(n-i)*((paths[i+1]??paths[i])-paths[i]);
  };
  const feed = (f:number) => .39*arcLength(f);
  const resistance = (f:number) => {
    const adhesive=sites.reduce((sum,site)=>sum+Math.exp(-((f-site)**2)/.00027),0);
    return .040 + .014*(.5+.5*Math.sin(117*f+Math.sin(29*f))) + .089*adhesive;
  };
  let held=false, done=false, offset=0, gx=0, gy=0, anchorX=0, anchorY=0;
  let previousX=0, previousY=0, vx=0, vy=0, va=0, vb=0;
  let vz=0, settledTime=0, flightTime=0;
  // Pose and velocities are transferred to free flight without an extra frame of motion.
  function begin() {
    if(pose.detached) return;
    held=true; offset=feed(pose.crack);gx=gy=previousX=previousY=vx=vy=0;
  }
  function pull(x:number,y:number) { gx=bound(x,-2,3);gy=bound(y,-2,3); }
  function end() {held=false;if(!pose.detached){gx=gy=0;} }
  function step(dt:number) {
    if (done || dt<=0) return;
    if(held) {
      const blend=1-Math.exp(-dt*16);
      vx += (bound((gx-previousX)/dt,-5,5)-vx)*blend;
      vy += (bound((gy-previousY)/dt,-5,5)-vy)*blend;
      previousX=gx;previousY=gy;
    }
    if(!pose.detached){
      const extension=held?Math.max(0,offset+.70*gx+.76*gy-feed(pose.crack)):0;
      const threshold=resistance(pose.crack);
      const ratio=extension/threshold;
      pose.strain=bound(ratio,0,1);
      // Rate-limited fracture with local softening. Tape sites consume more work.
      const advance=bound((ratio-1)*1.65,0,3.7)*dt;
      pose.crack=Math.min(1,pose.crack+advance);
      const target=bound(extension*6.7,0,1.14);
      vb+=(142*(target-pose.bend)-17*vb)*dt;
      pose.bend=bound(pose.bend+vb*dt,-.09,1.25);
      pose.lift=.075*Math.sin(pose.bend)*(1+.65*pose.crack);
      if(pose.crack===1){pose.detached=true;anchorX=gx;anchorY=gy;va=bound(.65*vx+.15*vy+.5*vb,-2.8,2.8);}
    }else{
      pose.strain=0;
      if(held){
        pose.dx=gx-anchorX;pose.dy=gy-anchorY;
        va=bound(.64*vx+.17*vy,-3,3);
        pose.lift=Math.max(.015,pose.lift + (.095-pose.lift)*(1-Math.exp(-4*dt)));
      } else {
        flightTime+=dt;
        // Gravity acts normal to the horizontal page. Bounce and sliding friction
        // take over at contact, then the loose scrap clears after settling.
        const grounded=pose.lift===0 && vz===0;
        if(!grounded){
          vz+=(-6.6-1.6*vz)*dt;pose.lift+=vz*dt;
          if(pose.lift<0){pose.lift=0;vz=Math.abs(vz)>.45?-vz*.12:0;}
        }
        const damping=Math.exp(-(grounded?13:1.55)*dt);
        vx*=damping;vy*=damping;va*=Math.exp(-(grounded?15:1.2)*dt);
        pose.dx+=vx*dt;pose.dy+=vy*dt;
        if(grounded && Math.hypot(vx,vy)<.11){settledTime+=dt;}
        pose.opacity=bound(1-(settledTime-.14)/.24,0,1);
        if(pose.opacity===0)done=true;
      }
      pose.angle+=va*dt;
      vb+=(105*((held?.16:0)-pose.bend)-13*vb)*dt;pose.bend+=vb*dt;
    }
  }
  function advance(seconds:number){
    const n=Math.max(1,Math.ceil(Math.min(seconds,.08)*160));
    for(let i=0;i<n;i++)step(Math.min(seconds,.08)/n);
  }
  function restore(p:number, split:number){
    Object.assign(pose,still());held=false;gx=gy=vx=vy=va=vb=vz=settledTime=flightTime=0;
    pose.crack=bound(p/split,0,1);pose.detached=p>=split;
    done=p>=1;
    if(pose.detached){
      const t=bound((p-split)/(1-split),0,1);
      flightTime=t*.9;pose.dx=.09*t;pose.dy=.13*t;pose.angle=.24*t;
      pose.lift=.07*(1-t);pose.opacity=done?0:1;
    }
  }
  return {pose,begin,pull,end,advance,restore,feed,
    get held(){return held;},get done(){return done;},
    get fallProgress(){return done?1:Math.min(.99,flightTime/.9);},
    get moving(){return held || (!done && (pose.detached || Math.abs(pose.bend)+Math.abs(vb)>.0003));},
  };
}
