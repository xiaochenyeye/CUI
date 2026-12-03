import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import { defineDissolveMotion } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { createDissolveRenderer } from '@gpu-ui/renderer-pixi/dissolve';
import { UINode } from '@gpu-ui/scene';
import { capture, paint } from './capture';

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Build a document-space atlas for a short run of scroll positions. */
function captureStrip(root: HTMLElement, width: number, height: number, top: number) {
  const atlas = document.createElement('canvas');
  atlas.width = width;
  atlas.height = height;
  const ctx = atlas.getContext('2d');
  if (!ctx) throw Error('Page material unavailable');
  ctx.translate(0, -top);
  paint(ctx, capture(root, { x: 0, y: top, w: width, h: height }));
  for (const el of root.querySelectorAll<HTMLElement>('article,.editor,.field,.recipe')) {
    const r = el.getBoundingClientRect();
    if (r.bottom < top || r.top > top + height || r.width < 2 || r.height < 2) continue;
    const style = getComputedStyle(el);
    if (parseFloat(style.borderTopWidth) <= 0) continue;
    ctx.strokeStyle = style.borderTopColor;
    ctx.beginPath();
    ctx.roundRect(r.x + .5, r.y + .5, r.width - 1, r.height - 1, parseFloat(style.borderRadius) || 0);
    ctx.stroke();
  }
  for (const path of root.querySelectorAll<SVGPathElement>('svg.glyph path')) {
    const r = path.ownerSVGElement!.getBoundingClientRect();
    if (r.bottom < top || r.top > top + height) continue;
    const matrix = path.getScreenCTM(), d = path.getAttribute('d');
    if (!matrix || !d) continue;
    const style = getComputedStyle(path), shape = new Path2D(d);
    ctx.save(); ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
    if (style.fill !== 'none') { ctx.fillStyle = style.fill; ctx.fill(shape); }
    if (style.stroke !== 'none') { ctx.strokeStyle = style.stroke; ctx.stroke(shape); }
    ctx.restore();
  }
  return atlas;
}

function makeEdge(edge: 'top' | 'bottom') {
  const canvas = document.createElement('canvas');
  canvas.inert = true;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;left:0;pointer-events:none;z-index:2;image-rendering:pixelated';
  const renderer = createDissolveRenderer(canvas);
  const node = new UINode({ id: `scroll-${edge}`, type: 'container' });
  const runtime = new MotionRuntime(node);
  const motion = defineDissolveMotion(node.id);
  const handle = runtime.play(motion, { autoplay: false });
  document.body.append(canvas);
  return { canvas, node, runtime, handle, renderer, atlasTop: NaN, revision: -1,
    destroy() { renderer.destroy(); runtime.dispose(); node.destroy(); canvas.remove(); } };
}

export function bindParticleScroll(header: HTMLElement | null) {
  const root = document.querySelector('main');
  if (!root) return () => {};
  const pref = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const edges = new Map<'top'|'bottom', ReturnType<typeof makeEdge>>();
  let raf = 0, revision = 0, enabled = false, unavailable = false, previousY = scrollY;
  let background: [number,number,number] = [16,15,22];
  const seed = Math.floor(Math.random() * 0x100000000);
  let lastMove = -Infinity, direction = 0, travel = 0, turnAt = 0;
  let wind = [0, 0], previousWind = [0, 0], nextWind = [0, 0];
  function steer(delta: number, now: number) {
    if (!delta) return;
    const sign = Math.sign(delta);
    if (sign !== direction || now - lastMove > 220) {
      previousWind = wind;
      nextWind = [(Math.random() < .5 ? -1 : 1) * (42 + 65*Math.random()), (Math.random()-.5)*96];
      turnAt = travel;
    }
    travel += Math.abs(delta);
    const mix = clamp((travel-turnAt)/60);
    wind = previousWind.map((v,i)=>v+(nextWind[i]-v)*mix*mix*(3-2*mix));
    direction = sign; lastMove = now;
  }
  const clear = () => { for (const edge of edges.values()) edge.destroy(); edges.clear(); };
  function draw() {
    raf = 0;
    const y = scrollY, down = y >= previousY;
    steer(y - previousY, performance.now());
    previousY = y;
    if (!enabled || unavailable || document.hidden) return;
    if (y <= 0) { for (const edge of edges.values()) edge.canvas.hidden = true; return; }
    const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
    const depth = Math.round(Math.min(105, (innerHeight-top)*.14));
    const width = document.documentElement.clientWidth, dpr = devicePixelRatio || 1;
    if (depth <= 0 || width <= 0 || width*depth*dpr*dpr > 1_300_000) { clear(); return; }
    const remaining = Math.max(0, document.documentElement.scrollHeight-innerHeight-y);
    const atlasHeight = depth*3;
    try {
      for (const edge of ['top','bottom'] as const) {
        const upper = edge === 'top';
        const progress = clamp((upper ? y : remaining)/depth);
        let state = edges.get(edge);
        if (!progress) { if (state) state.canvas.hidden = true; continue; }
        if (!state) { state = makeEdge(edge); edges.set(edge,state); }
        const { canvas, handle, node, renderer } = state;
        const start = upper ? top : innerHeight-depth;
        const worldY = y+start;
        const atlasTop = Math.floor(worldY/(2*depth))*(2*depth);
        const w = Math.round(width*dpr), h = Math.round(depth*dpr);
        if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; state.revision=-1; }
        if (state.revision!==revision || state.atlasTop!==atlasTop) {
          renderer.upload(captureStrip(root!,width,atlasHeight,atlasTop-y));
          state.revision=revision; state.atlasTop=atlasTop;
        }
        handle.seek(progress);
        renderer.draw(node, {edge,seed,wind:[wind[0],wind[1]],originY:worldY,background,dpr,
          sourceRect:[0,(worldY-atlasTop)/atlasHeight,1,depth/atlasHeight]});
        canvas.hidden=false;
        Object.assign(canvas.style,{width:width+'px',height:depth+'px',top:start+'px'});
        canvas.dataset.scrollParticles=upper===down?'scatter':'assemble';
      }
    } catch { unavailable=true; clear(); }
  }
  function schedule() { if (enabled && !unavailable && !raf) raf=requestAnimationFrame(draw); }
  function invalidate() { revision++; schedule(); }
  const observer=new MutationObserver(invalidate);
  function policy(){
    enabled=isCuiEnabled() && !pref.matches && !document.hidden;
    cancelAnimationFrame(raf); raf=0; clear(); observer.disconnect(); unavailable=false;
    if (enabled) {
      const rgb=getComputedStyle(document.documentElement).backgroundColor.match(/\d+/g);
      if(rgb) background=[Number(rgb[0]), Number(rgb[1]), Number(rgb[2])];
      observer.observe(root!,{subtree:true,childList:true,attributes:true,characterData:true}); schedule();
    }
  }
  window.addEventListener('scroll',schedule,{passive:true}); window.addEventListener('resize',invalidate);
  document.addEventListener('visibilitychange',policy); pref.addEventListener('change',policy);
  const off=subscribeCui(policy); policy();
  return ()=>{enabled=false;cancelAnimationFrame(raf);clear();observer.disconnect();off();pref.removeEventListener('change',policy);document.removeEventListener('visibilitychange',policy);window.removeEventListener('scroll',schedule);window.removeEventListener('resize',invalidate);};
}
