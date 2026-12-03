const limit = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const t=limit(x); return t*t*(3-2*t); };

/** One native animation stays at its endpoint while hovered; reversing it needs no snapshot or layers. */
export function popoverGenie(panel: HTMLElement, button: HTMLElement, onEnd: (open: boolean) => void) {
  const box = panel.getBoundingClientRect(), trigger = button.getBoundingClientRect();
  const below = box.top + box.height/2 > trigger.top + trigger.height/2;
  const tip = limit((trigger.left + trigger.width/2 - box.left)/box.width);
  const gap = (below ? trigger.bottom - box.top : trigger.top - box.bottom);
  const duration = 330;
  const frames: Keyframe[] = Array.from({length:15},(_,i)=>{
    const p=i/14, reach=p*(2-p), release=ease((p-.37)/.63);
    const left:string[]=[],right:string[]=[];
    for(let row=0;row<=10;row++){
      const y=row/10, distance=below?y:1-y;
      const w=.025+.975*(release+(1-release)*ease(distance));
      left.push(`${(tip*(1-w)*100).toFixed(2)}% ${y*100}%`);
      right.unshift(`${((tip+(1-tip)*w)*100).toFixed(2)}% ${y*100}%`);
    }
    return {offset:p,transformOrigin:`${tip*100}% ${below?0:100}%`,
      transform:`translateY(${gap*(1-reach)}px) scale(${.075+.925*reach},${.04+.96*reach})`,
      clipPath:`polygon(${left.concat(right).join(',')})`};
  });
  const animation=panel.animate(frames,{duration,fill:'both'});
  panel.dataset.popoverGenie='';
  let opening=true, disposed=false, resting=false;
  let timer: ReturnType<typeof setTimeout>;
  function finish(){
    if(disposed||resting)return;
    resting=true; clearTimeout(timer);
    animation.pause(); animation.currentTime=opening?duration:0;
    onEnd(opening);
  }
  animation.onfinish=()=>{
    const time=Number(animation.currentTime??0);
    if(opening?time>=duration-1:time<=1)finish();
  };
  timer=setTimeout(finish,duration+120);
  return {
    setOpen(next:boolean){
      if(disposed||opening===next)return;
      const time=Number(animation.currentTime??0);
      opening=next;resting=false;panel.setAttribute('data-warp','');
      animation.playbackRate=next?1:-1.35;
      animation.play();
      clearTimeout(timer);timer=setTimeout(finish,120+(next?duration-time:time/1.35));
    },
    destroy(){disposed=true;clearTimeout(timer);animation.onfinish=null;animation.cancel();delete panel.dataset.popoverGenie;},
  };
}
