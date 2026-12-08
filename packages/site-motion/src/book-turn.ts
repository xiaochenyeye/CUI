import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import { boardMm, caliper, freeLeaves, jointMm, leavesRead, openContact, paperBudget, stockMm, viewDrop } from './book-paper';
import { boardPanels, createBoardRim, curlBands, curlPose, hitPaperEdge, readBookCut, silhouette, type Point } from './book-turn-geometry';

export interface BookControls { seek(index: number): void; go(index: number): void; next(): void; prev(): void; destroy(): void }
const clamp = (v:number, min=0, max=1) => Math.min(max,Math.max(min,v));
const controls = 'button,a,input,textarea,select,summary,label,video,audio,[contenteditable],[data-no-turn]';
function div(name:string, style:string) {
  const element = document.createElement('div');
  element.className = name;
  element.style.cssText = style;
  return element;
}
const fill = 'position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;';

/** Mount a bidirectional book. Resting leaves are the caller's original DOM nodes.
 * Page zero and the final page are boards. Interior spreads start at odd indices.
 * The host supplies a definite width and height. */
export function mountMotionBook(host:HTMLElement, pages:HTMLElement[], onChange:(page:number)=>void = ()=>{}): BookControls {
  if (!pages.length) throw new RangeError('A book needs at least one page.');
  const last = pages.length-1;
  const leafCount = freeLeaves(pages.length);
  const anchors = pages.map(page => {
    const marker = document.createComment('cui book page');
    page.before(marker);
    return marker;
  });
  const stage = div('bt-stage','width:100%;height:100%;position:relative;display:grid;place-items:center;isolation:isolate;');
  stage.dataset.cuiMotion = 'book';
  const block = div('bt-book','position:relative;touch-action:pan-y;');
  stage.append(block);
  host.append(stage);
  // Both halves outlive the printed leaves. The lower board and the cut paper
  // remain on the table when the printed top leaf is carried by the renderer.
  const stacks = ['left','right'].map(side => {
    const stack = div('bt-stack','position:absolute;top:0;height:100%;pointer-events:none;');
    stack.dataset.side = side;
    stack.setAttribute('aria-hidden','true');
    const board = div('bt-case','');
    const cut = div('bt-cut','');
    stack.append(board,cut);
    block.append(stack);
    return { stack, board, cut };
  });
  const leaves = pages.map((page,i) => {
    const leaf = div('bt-leaf', 'position:absolute;top:0;box-sizing:border-box;height:100%;background:#f7f1e4;');
    leaf.dataset.density = i === 0 || i === last ? 'hard' : 'soft';
    // Size the caller's page without mutating its own styles.
    const surface = div('bt-surface',fill+'overflow:hidden;');
    surface.append(page);
    leaf.append(surface);
    block.append(leaf);
    return leaf;
  });
  const sizingStyle = document.createElement('style');
  sizingStyle.textContent = '.bt-surface>:first-child,.bt-impression>:first-child{box-sizing:border-box;position:relative;width:100%;height:100%}';
  stage.prepend(sizingStyle);
  // Keep the cast silhouette clipped to real supporting sheets. An absent
  // left/right leaf (opening a cover) must never darken the bare desk.
  const receivers = leaves.map(leaf=>{
    const box=div('bt-shadow-receiver',fill+'overflow:hidden;pointer-events:none;');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('style','position:absolute;width:100%;height:100%;overflow:visible;');
    const path=document.createElementNS(svg.namespaceURI!,'path');
    path.setAttribute('fill','#332415'); svg.append(path);box.append(svg);leaf.append(box);box.hidden=true;
    return {box,svg,path};
  });
  const backing=document.createElementNS('http://www.w3.org/2000/svg','svg');
  backing.setAttribute('style','position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none');
  const paper=document.createElementNS(backing.namespaceURI!,'path');
  paper.setAttribute('fill','#f7f1e4');backing.append(paper);
  const motion = div('bt-motion','position:absolute;top:0;height:100%;pointer-events:none;z-index:3;');
  motion.inert = true;
  motion.setAttribute('aria-hidden','true');
  // Clip only the flying print on narrow screens. The fore-edge, lower board
  // and their shadows extend outside the paper rectangle in both modes.
  // Cast onto the tabletop as the cover rises off it. Resting cases blend in
  // their contact shadows through the same closed/open contact fraction.
  const deskCast=document.createElementNS('http://www.w3.org/2000/svg','svg');
  deskCast.setAttribute('class','bt-board-cast'); deskCast.setAttribute('aria-hidden','true');
  deskCast.style.cssText=fill+'overflow:visible;pointer-events:none;z-index:-2;display:none';
  const deskPath=document.createElementNS('http://www.w3.org/2000/svg','path');
  deskPath.setAttribute('fill','#352f26'); deskCast.append(deskPath); block.prepend(deskCast);
  const flight = div('bt-flight',fill+'pointer-events:none;z-index:3;');
  const rim = createBoardRim();
  const paperRim=document.createElementNS('http://www.w3.org/2000/svg','svg');
  paperRim.setAttribute('class','bt-paper-rim');
  paperRim.style.cssText=fill+'overflow:visible;pointer-events:none';
  const edge=document.createElementNS('http://www.w3.org/2000/svg','path');
  edge.setAttribute('fill','#ae9e83'); paperRim.append(edge);
  const joint=paperRim.cloneNode(false) as SVGSVGElement;
  joint.setAttribute('class','bt-joint'); joint.style.display='none';
  const bridge=document.createElementNS('http://www.w3.org/2000/svg','path');
  bridge.setAttribute('fill','#314653'); joint.append(bridge);
  flight.append(joint,motion);
  block.append(flight);
  const media = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const canMove = () => isCuiEnabled() && !media.matches;
  const events = new AbortController();
  let width=1, height=1, single=false, current=0, frame=0, dead=false;
  let turn: {target:number; direction:number; hard:boolean; progress:number; grip:number; lift:number; sheets: HTMLElement[]; back:number; front:number; cut?:Point[]; portraitCut:boolean} | undefined;
  let grip: {id:number; direction:number; x:number; y:number; lastTime:number; speed:number; moved:boolean} | undefined;
  // Temporarily retain the live, already-composited leaf at either end of a
  // damaged turn. Only the region which is still in contact with the stack is
  // used; lifted material and the newly uncovered corner remain fully live.
  let contact: {layer:HTMLElement; face:number; end:0|1} | undefined;
  function clearContact() { contact?.layer.remove(); contact=undefined; }
  let pending = 0, queuedTarget: number | undefined;
  const isAperturePan=(from:number,to:number)=>single && from>0 && to>0 && from<last && to<last && leavesRead(from,leafCount)===leavesRead(to,leafCount);
  const normalize = (n:number) => single || n===0 || n===last ? n : n%2 ? n : n-1;
  function sides(n:number): [number,number] {
    if(n===0) return [-1,0];
    if(n===last) return [last,-1];
    return [n,n+1<last?n+1:-1];
  }
  function neighbor(direction: number, from = current) {
    if (single) return clamp(from + direction, 0, last);
    if (direction < 0 && from === last) return normalize(Math.max(0, last - 1));
    const step = from === 0 || (from === 1 && direction < 0) ? 1 : 2;
    return normalize(clamp(from + direction * step, 0, last));
  }
  const offset = (n:number) => single ? 0 : n===0 ? -width/2 : n===last ? width/2 : 0;
  // The first and last interior openings are the pastedowns. Opening a
  // hardcover transfers its board, but leaves the whole text block in place.
  function leafDepth() { return caliper(width,stockMm); }
  function surfaceHeight(n:number,side:number) {
    const left=leavesRead(n,leafCount);
    return (side===0?left:leafCount-left)*leafDepth() + (n===0||n===last?caliper(width,boardMm):0);
  }
  const readingSide = (n:number) => n===0 ? 1 : n===last ? 0 : n%2 ? 0 : 1;
  function chassis(from:number, to:number, p:number, hard:boolean) {
    const budget=paperBudget(leafCount,from,to,p,leafDepth());
    const total=leafCount*leafDepth();
    const share=total?(budget.left+budget.flight*p)/total:0;
    block.style.setProperty('--bt-flight-depth',`${budget.flight}px`);
    const fromOpen=Number(from>0 && from<last);
    const toOpen=Number(to>0 && to<last);
    const openness=fromOpen+(toOpen-fromOpen)*p;
    block.style.setProperty('--bt-gutter-opacity',String(single?0:openness));
    if(single) block.style.setProperty('--bt-allocation',`${share*100}%`);
    for(const [side,{stack,board,cut}] of stacks.entries()) {
      const left=side===0;
      // In portrait the viewport crops the spread to one print surface. The
      // two visible cut edges still show where its pages have accumulated.
      const depth=left?budget.left:budget.right;
      const outer=left?0:last;
      const movingBoard=hard && (from===outer || to===outer);
      const contact=movingBoard ? openContact(openness) : Number((p===1?to:from)!==outer);
      stack.style.setProperty('--bt-depth',`${depth}px`);
      stack.style.setProperty('--bt-cut-drop',`${depth*viewDrop}px`);
      stack.style.setProperty('--bt-cut-run',`${depth*.12}px`);
      stack.style.setProperty('--bt-case-contact',String(contact));
      stack.style.setProperty('--bt-shadow-contact',String(contact));
      // The printed plane is registered to the binding. Project the paper
      // thickness below it, so changing the allocation never moves the text.
      stack.style.top='0px';
      cut.hidden=depth<.0001;
      board.hidden=contact===0;
      board.style.opacity=String(contact);
      leaves.forEach((leaf,i)=>{
        if (leaf.hidden || (single?readingSide(i):Number(leaf.classList.contains('--right')))!==side) return;
        leaf.style.top='0px';
      });
    }
  }
  function place(ids:number[]) {
    leaves.forEach((leaf,i)=> {
      leaf.style.clipPath=''; leaf.style.clip=''; leaf.style.zIndex='';
      if (leaf.hasAttribute('data-cut-support')) {
        delete leaf.dataset.cutSupport;
        leaf.style.background = '#f7f1e4';
        leaf.style.removeProperty('filter');
        for (const child of leaf.children) (child as HTMLElement).style.removeProperty('clip-path');
      }
      const side=ids.indexOf(i);
      leaf.hidden=side<0;
      leaf.inert=side<0;
      if(side<0) return;
      leaf.className=`bt-leaf --simple ${side===0?'--left':'--right'}`;
      leaf.style.width=`${width}px`;
      leaf.style.left=`${single?0:side*width}px`;
    });
  }
  function rest(n:number, notify=true) {
    cursor();
    cancelAnimationFrame(frame); frame=0;
    clearContact();
    turn=undefined; motion.replaceChildren(); receivers.forEach(r=>r.box.hidden=true);
    delete stage.dataset.direction;delete stage.dataset.front;delete stage.dataset.back;
    current=normalize(n); pending=current;
    place(single?[current]:sides(current));
    block.style.transform=`translateX(${offset(current)}px)`;
    chassis(current,current,1,false);
    joint.style.display='none'; deskCast.style.display='none';
    stage.dataset.state='read'; delete stage.dataset.progress;
    if(notify) onChange(current);
  }
  function size() {
    if(dead) return;
    const style=getComputedStyle(host);
    const ratio=parseFloat(style.getPropertyValue('--book-page-ratio'))||.75;
    const max=parseFloat(style.getPropertyValue('--book-page-max-width'))||600;
    const forceSpread=style.getPropertyValue('--book-layout').trim()==='spread';
    const portrait=!last || (!forceSpread && stage.clientWidth<680);
    const w=Math.max(1,Math.floor(Math.min(max,stage.clientHeight*ratio,stage.clientWidth/(portrait?1:2))));
    const h=Math.round(w/ratio);
    if(w===width && h===height && portrait===single) return;
    single=portrait; width=w; height=h;
    for(const [key,value] of Object.entries({'leaf-depth':leafDepth(),'board-depth':caliper(w,boardMm),'board-thickness':caliper(w,boardMm),'joint-width':caliper(w,jointMm),'total-paper-depth':leafCount*leafDepth()})) block.style.setProperty(`--bt-${key}`,`${value}px`);
    block.style.width=`${single?w:w*2}px`; block.style.height=`${h}px`;
    stage.dataset.mode=single?'single':'spread';
    flight.style.overflow=single?'clip':'visible';
    for(const [i,{stack}] of stacks.entries()) {
      stack.style.left=`${single?0:i*w}px`;
      stack.style.width=`${w}px`;
    }
    grip=undefined; rest(current);
  }
  function impression(page:number, mirrored:boolean) {
    const print=div('bt-impression',fill+`transform:${mirrored?'scaleX(-1)':'none'};background:#f7f1e4;overflow:hidden;`);
    if(page<0) return print;
    if (page > 0 && page < last) print.dataset.bindingEdge = page % 2 ? 'right' : 'left';
    const clone=pages[page].cloneNode(true) as HTMLElement;
    // Only physical paper travels. Interaction overlays and the backing leaf
    // belong to the resting composition. The surviving print and repair tape
    // are projected together by the moving material silhouette below.
    if (clone.hasAttribute('data-tear-state') || clone.hasAttribute('data-book-cut') || clone.hasAttribute('data-book-blank')) {
      const tornEdge = clone.querySelector('[data-book-cut-edge]');
      if (tornEdge && clone.hasAttribute('data-book-cut')) clone.append(tornEdge);
      clone.querySelectorAll('[data-book-static-only]').forEach(el=>el.remove());
      clone.removeAttribute('data-tear-state');
      clone.classList.remove('leaf-tear');
      const ink = clone.querySelector<HTMLElement>(':scope > .bp-paper');
      if (ink) { ink.inert = false; ink.hidden = clone.hasAttribute('data-book-blank'); }
    }
    // Reading clones must never enter form submissions or acquire keyboard focus.
    clone.removeAttribute('id'); clone.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
    clone.querySelectorAll('[name]').forEach(el=>el.removeAttribute('name'));
    const canvases=pages[page].querySelectorAll('canvas');
    clone.querySelectorAll('canvas').forEach((canvas,i)=>canvas.getContext('2d')?.drawImage(canvases[i],0,0));
    print.append(clone);
    return print;
  }
  function begin(target:number, gripY:number) {
    const direction=target>current?1:-1;
    const from=sides(current), to=sides(target);
    // In portrait only the recto slot is in view. Going back brings the
    // preceding leaf IN from the left; it is not the current recto curling
    // off around an imaginary right-side binding.
    const crossOneSheet = Math.abs(leavesRead(current,leafCount)-leavesRead(target,leafCount))===1;
    const damaged=(id:number)=>pages[id]?.hasAttribute('data-book-empty') || !!pages[id]?.dataset.bookCut;
    const portraitCut=single && crossOneSheet && (damaged(current) || damaged(target));
    const incoming=single && !portraitCut && direction<0;
    const front=single?(incoming?target:current):from[direction>0?1:0];
    const back=single?(incoming?current:target):to[direction>0?0:1];
    const hard=front===0||front===last||back===0||back===last;
    const empty=pages[front]?.hasAttribute('data-book-empty') || pages[back]?.hasAttribute('data-book-empty');
    const cut=!hard && crossOneSheet ? empty ? [] : readBookCut(pages[front]?.dataset.bookCut,width,height)
      ?? readBookCut(pages[back]?.dataset.bookCut,width,height,true) : undefined;
    // Portrait crosses a damaged sheet through a window onto the same two
    // physical stacks as desktop. Page i's verso cannot support itself.
    const support=portraitCut ? (direction>0?[front-1,back+1]:[back-1,front+1]) :
      single?[incoming?current:target]:direction>0?[from[0],to[1]]:[to[0],from[1]];
    place(support);
    // A supporting sheet may itself be damaged. Clip the resting paper and
    // its shadow receiver together, exposing the actual next print beneath it.
    support.forEach((id,side)=>{
      const cutCss=pages[id]?.hasAttribute('data-book-empty')?'inset(50%)':pages[id]?.dataset.bookCut;
      if (!cutCss) return;
      const top=leaves[id];
      top.dataset.cutSupport = '';
      top.style.background = 'transparent';
      for (const child of top.children) (child as HTMLElement).style.clipPath = cutCss;
      top.style.filter = getComputedStyle(pages[id]).getPropertyValue('--bt-cut-contact-shadow').trim() || 'none';
      top.style.zIndex='1';
      const underId=id+(readingSide(id)===1?2:-2);
      const lower=leaves[underId];
      if(!lower || support.includes(underId)) return;
      lower.hidden=false; lower.inert=true;
      lower.className=`bt-leaf --simple ${side===0?'--left':'--right'}`;
      lower.style.width=top.style.width;lower.style.left=top.style.left;
    });
    if(portraitCut) support.forEach((id,side)=>{if(leaves[id]) leaves[id].style.left=`${(side-(direction>0?1:0))*width}px`;});
    leaves.forEach(leaf=>leaf.inert=true);
    motion.style.left=`${single||direction<0?0:width}px`;
    motion.style.width=`${width}px`;
    const sheets=Array.from({length:hard?2:curlBands+2},(_,i)=>{
      const sheet=div('bt-panel',fill+'transform-origin:0 0;will-change:transform;');
      const reverse=hard?i===1:i>curlBands/2;
      sheet.dataset.face=reverse?'back':'front';
      sheet.append(impression(reverse?back:front,reverse));
      sheet.append(div('bt-tint',fill+'background:#211807;'));
      return sheet;
    });
    // The resting tear casts a contact shadow even at zero lift. Carry that
    // component onto the projected silhouette; receivers add the lift shadow.
    motion.style.filter = cut ? getComputedStyle(pages[front]).getPropertyValue('--bt-cut-contact-shadow').trim() : '';
    motion.replaceChildren(backing,...sheets);
    if(hard) motion.append(rim.element);
    else if(!isAperturePan(current,target)) motion.append(paperRim);
    if(isAperturePan(current,target)) {
      motion.replaceChildren(sheets[0]); sheets[0].style.transform='none';
      (sheets[0].lastElementChild as HTMLElement).style.opacity='0';
    }
    if(isAperturePan(current,target) && pages[front]?.dataset.bookCut) sheets[0].style.clipPath=pages[front].dataset.bookCut!;
    turn={target,direction,hard,progress:0,grip:gripY,lift:0,sheets,back,front,cut,portraitCut};
    stage.dataset.direction=direction>0?'forward':'backward';stage.dataset.front=String(front);stage.dataset.back=String(back);
    receivers.forEach((r,i)=>{
      r.box.hidden=leaves[i].hidden;
      r.svg.style.left=`${parseFloat(motion.style.left)-parseFloat(leaves[i].style.left||'0')}px`;
    });
    stage.dataset.state='turn';
    pending=target;
  }
  function paint(p:number, lift:number) {
    if(!turn) return;
    turn.progress=p; turn.lift=lift;
    stage.dataset.progress=p.toFixed(4);
    const {direction,hard,grip:gripY,sheets,target}=turn;
    // At the handoff the original leaf contains both the clipped ragged edge
    // and its filtered shadow; the bent renderer has a projected silhouette.
    // Register the actual resting composition to the book and release it only
    // in the early/late contact interval so separate filter rasters can't pop.
    const end:0|1 = p<.5 ? 0 : 1;
    const near = end===0 ? p : 1-p;
    const at = end===0 ? current : target;
    const visible = single ? [at] : sides(at);
    const damaged = visible.find(i=>i>=0 && pages[i].dataset.bookCut);
    // At landing the reverse print is still translating onto the target slot.
    // Its moving ink must remain the sole visible print until rest() swaps it.
    if (end===0 && near<.12 && damaged!==undefined) {
      if (!contact || contact.face!==damaged || contact.end!==end) {
        clearContact();
        const layer = div('bt-contact-print', 'position:absolute;pointer-events:none;z-index:4;overflow:hidden;');
        layer.inert=true; layer.setAttribute('aria-hidden','true');
        const copy = leaves[damaged].firstElementChild!.cloneNode(true) as HTMLElement;
        copy.style.removeProperty('clip-path');
        copy.querySelectorAll('[id],[name]').forEach(node=>{node.removeAttribute('id');node.removeAttribute('name');});
        layer.dataset.bindingEdge = readingSide(damaged) === 1 ? 'left' : 'right';
        layer.append(copy); block.append(layer); contact={layer,face:damaged,end};
      }
      const side = single ? readingSide(damaged) : visible.indexOf(damaged);
      const layer=contact.layer;
      layer.style.left=`${single?0:side*width}px`; layer.style.top='0px';
      layer.style.width=`${width}px`; layer.style.height=`${height}px`;
      const t=clamp((near-.015)/.105);
      layer.style.opacity=String(1-t*t*(3-2*t));
      // Derive the flat contact region from the same crease line as the
      // airborne surface; the bent part must never acquire a second print.
      const dir = end===0 ? direction : -direction;
      const stationary = curlPose(width,height,dir,near,gripY,lift)[0].polygon;
      layer.style.clipPath = near===0 ? 'none' : `polygon(${stationary.map(q=>`${q.x}px ${q.y}px`).join(',')})`;
    } else clearContact();
    const physicalWindow=turn.portraitCut;
    const incoming=single && !physicalWindow && direction<0;
    const phase=incoming?1-p:p, winding=incoming?1:direction;
    const camera=physicalWindow ? direction*width*p : 0;
    if(physicalWindow) {
      for(const leaf of leaves) if(!leaf.hidden) {
        const pageX=(Number(leaf.classList.contains('--right'))-(direction>0?1:0))*width+camera;
        leaf.style.left=`${pageX}px`;
        leaf.style.clip=`rect(0px,${Math.min(width,width-pageX)}px,${height}px,${Math.max(0,-pageX)}px)`;
      }
      motion.style.left=`${camera}px`;
    }
    chassis(current,target,p,hard);
    const leftStart=single?readingSide(current):direction>0?1:0;
    const leftEnd=single?readingSide(target):1-leftStart;
    const startZ=surfaceHeight(current,leftStart), endZ=surfaceHeight(target,leftEnd);
    const swing=(1-Math.cos(Math.PI*p))/2;
    const elevation=startZ+(endZ-startZ)*swing;
    motion.style.top='0px';
    if(isAperturePan(current,target)) {
      motion.style.transform=`translateX(${incoming?(p-1)*width:-p*width}px)`;
      return;
    }
    motion.style.transform='none';
    const packet=Math.abs(leavesRead(current,leafCount)-leavesRead(target,leafCount))*leafDepth();
    const panels=hard?boardPanels(width,height,winding,phase):curlPose(width,height,winding,phase,gripY,lift,packet,turn.cut);
    if(hard) {
      rim.paint(width,height,winding,phase);
      // A cloth joint spans the cover groove and bends over the gathered text
      // block. Its moving end tracks the hinge rising over the complete stack.
      const pin=(winding===1?0:width)+parseFloat(motion.style.left);
      const angle=Math.PI*phase;
      const jointWidth=caliper(width,jointMm);
      const fixed=pin-winding*jointWidth*.5;
      const free=pin+winding*(jointWidth*.5*Math.cos(angle));
      const top=parseFloat(motion.style.top);
      joint.style.display='block';
      joint.style.opacity=String(Math.sin(angle));
      bridge.setAttribute('d',`M${fixed},0 Q${pin},${top-1} ${free},${top} v${height} Q${pin},${height+top-1} ${fixed},${height} Z`);
    } else edge.setAttribute('d',panels.flatMap(panel=>panel.rim||[]).map(poly=>'M'+poly.map(q=>`${q.x},${q.y}`).join('L')+'Z').join(''));
    // One opaque vector silhouette lies under every print strip. Independent
    // antialiasing cannot expose the chapter beneath through a shared joint.
    paper.setAttribute('d',silhouette(panels));
    const cast=silhouette(panels,true), depth=Math.sin(Math.PI*phase);
    if(hard) {
      const opening=(current===0||current===last)?p:1-p;
      const free=1-openContact(opening);
      deskCast.style.display='block';
      deskCast.style.left=motion.style.left;
      deskCast.style.top=`${elevation*.32}px`;
      deskCast.style.opacity=String(free*Math.min(1,depth*9)*(.22-.08*depth));
      deskCast.style.filter=`blur(${1.5+depth*width*.023}px)`;
      deskPath.setAttribute('d',cast);
    }
    for(const receiver of receivers) if(!receiver.box.hidden) {
      receiver.path.setAttribute('d',cast);
      receiver.svg.style.top=`${parseFloat(motion.style.top)-parseFloat(receiver.box.parentElement!.style.top||'0')}px`;
      receiver.svg.style.opacity=String((hard?.30:.25)*depth);
      receiver.svg.style.filter=`blur(${1+depth*(hard?8:4)}px)`;
    }
    panels.forEach(({polygon,matrix:m,ink,shading},i)=>{
      const panel=sheets[i];
      panel.hidden=polygon.length<3;
      if(panel.hidden) return;
      panel.style.clipPath=`polygon(${polygon.map(q=>`${q.x.toFixed(2)}px ${q.y.toFixed(2)}px`).join(',')})`;
      panel.style.transform=`matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`;
      const tint = (panel.lastElementChild as HTMLElement).style;
      tint.opacity = String(ink);
      tint.background = shading ?? '#211807';
    });
    const shift=offset(current)+(offset(target)-offset(current))*p;
    block.style.transform=`translateX(${shift}px)`;

  }
  function settle(goal:0|1, speed=0) {
    if(!turn) return;
    cancelAnimationFrame(frame);
    const start=turn.progress, distance=goal-start, t0=performance.now(), previousLift=turn.lift;
    const duration=clamp(720*Math.sqrt(Math.abs(distance))/(1+Math.abs(speed)*140),130,720);
    const initial=clamp(speed*duration/(distance||1),0,2.7);
    const sample=(time:number)=>{
      if(!turn||dead) return;
      const t=clamp((time-t0)/duration);
      const eased=(initial-2)*t*t*t+(3-2*initial)*t*t+initial*t;
      const p=start+distance*eased;
      const programmedLift=Math.sin(Math.PI*p)*height*.15*(turn.grip>height/2?-1:1);
      paint(p,previousLift*(1-eased)+programmedLift*eased);
      if(t<1) frame=requestAnimationFrame(sample);
      else {
        const arrived=goal?turn.target:current;
        const nextTarget=queuedTarget; queuedTarget=undefined;
        rest(arrived);
        if(goal && nextTarget!==undefined && nextTarget!==arrived) go(nextTarget);
      }
    };
    frame=requestAnimationFrame(sample);
  }
  function go(n:number, gripY=height*.97) {
    if(dead||!Number.isFinite(n)) return;
    const requested=normalize(clamp(Math.trunc(n),0,last));
    let target=requested;
    grip=undefined; queuedTarget=undefined; cursor();
    if(!canMove()) { rest(target); return; }
    if (leafCount && leavesRead(current,leafCount)!==leavesRead(target,leafCount)) {
      if(current===0 || current===last) target=neighbor(current===0?1:-1);
      else if(requested===0 || requested===last) target=neighbor(requested===0?1:-1,requested);
      if(target!==requested) queuedTarget=requested;
    }
    if(turn && (target===current||target===turn.target)) { pending=target; settle(target===current?0:1);return; }
    if(turn) rest(turn.progress>.5?turn.target:current,false);
    if(target===current) return;
    begin(target,gripY); paint(0,0); settle(1);
  }
  function edgeAt(event:PointerEvent) {
    const el=event.target as Element;
    const {clientX,clientY,pointerType,altKey}=event;
    const wrapper=el.closest<HTMLDivElement>('.bt-leaf');
    const control=el.closest(controls);
    if (!wrapper || wrapper.inert || (control && !control.hasAttribute('data-book-tear-surface'))) return 0;
    const index=leaves.indexOf(wrapper);
    if(index<0 || pages[index].hasAttribute('data-book-empty')) return 0;
    const r=wrapper.getBoundingClientRect();
    const x=(clientX-r.left)*width/r.width,y=(clientY-r.top)*height/r.height;
    const cut=readBookCut(pages[index].dataset.bookCut,width,height);
    const dir=hitPaperEdge(x,y,width,height,readingSide(index),single,cut,pages[index].hasAttribute('data-book-stub'));
    if (!dir || neighbor(dir)===current) return 0;
    // An interactive paper surface can reserve an overlapping grip. Query
    // the current coordinates on press as well as hover (touch has no hover).
    if (control && !control.dispatchEvent(new CustomEvent('cui:request-page-turn', {
      cancelable:true, detail:{clientX,clientY,pointerType,altKey},
    }))) return 0;
    return dir;
  }
  function cursor(state?:'grab'|'grabbing') {
    if(stage.dataset.bookEdge===state) return;
    if(state) stage.dataset.bookEdge=state; else delete stage.dataset.bookEdge;
  }
  stage.addEventListener('pointerout',event=>{if(!grip && !stage.contains(event.relatedTarget as Node))cursor();},{signal:events.signal});
  stage.addEventListener('pointerdown',event=>{
    if(dead||!event.isPrimary||event.button!==0||grip||turn) return;
    const dir=edgeAt(event);
    if(!dir) return;
    event.preventDefault(); event.stopPropagation(); stage.setPointerCapture(event.pointerId);
    grip={id:event.pointerId,direction:dir,x:event.clientX,y:event.clientY,lastTime:performance.now(),speed:0,moved:false};
    cursor('grabbing');
  },{capture:true,signal:events.signal});
  stage.addEventListener('pointermove',event=>{
    if(!grip || grip.id!==event.pointerId) {
      cursor(!turn && !event.buttons && event.pointerType!=='touch' && edgeAt(event) ? 'grab' : undefined);
      return;
    }
    const dx=event.clientX-grip.x, dy=event.clientY-grip.y;
    if(!grip.moved && Math.abs(dx)<4) return;
    grip.moved=true;
    if(!canMove()) return;
    if(!turn) begin(neighbor(grip.direction),grip.y-block.getBoundingClientRect().top);
    const now=performance.now(), p=clamp(-dx*grip.direction/(width*(single?1:2)));
    const speed=(p-turn!.progress)/Math.max(1,now-grip.lastTime);
    grip.speed=grip.speed*.4+speed*.6; grip.lastTime=now;
    paint(p,dy);
  },{signal:events.signal});
  function release(event:PointerEvent) {
    if(!grip || grip.id!==event.pointerId) return;
    const drag=grip; grip=undefined; cursor();
    if(stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    if(!turn) {
      if(event.type==='pointerup') go(neighbor(drag.direction),drag.y-block.getBoundingClientRect().top);
      return;
    }
    const speed=performance.now()-drag.lastTime>100?0:drag.speed;
    const goal=event.type==='pointerup' && turn.progress+speed*125>.44?1:0;
    pending=goal?turn.target:current; settle(goal,speed);
  }
  for(const e of ['pointerup','lostpointercapture','pointercancel'] as const) stage.addEventListener(e,release,{signal:events.signal});
  function policy(){ if(!canMove() && turn){grip=undefined;const destination=queuedTarget??pending;queuedTarget=undefined;rest(destination);} }
  media.addEventListener('change',policy,{signal:events.signal});
  const off=subscribeCui(policy);
  size(); stage.dataset.ready='true';
  const observer=new ResizeObserver(size);observer.observe(stage);
  function seek(n:number) {
    if (dead || !Number.isFinite(n)) return;
    if (grip && stage.hasPointerCapture(grip.id)) stage.releasePointerCapture(grip.id);
    grip = undefined;
    queuedTarget = undefined;
    rest(normalize(clamp(Math.trunc(n), 0, last)));
  }
  return {seek,go,next:()=>go(neighbor(1,pending)),prev:()=>go(neighbor(-1,pending)),destroy(){
    if(dead) return;
    dead=true; cancelAnimationFrame(frame); observer.disconnect(); off(); events.abort();
    pages.forEach((page,i)=>anchors[i].parentNode?anchors[i].replaceWith(page):page.remove());
    stage.remove();
  }};
}
