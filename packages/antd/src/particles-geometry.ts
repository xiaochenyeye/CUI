import { timed } from './particle-timing';
import type { ResolvedRecipe } from './transition-recipe';

const limit = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
function radius(style: CSSStyleDeclaration, rect: DOMRect) {
  const value = style.borderTopLeftRadius;
  const side = Math.min(rect.width, rect.height);
  return limit(parseFloat(value) * (value.endsWith('%') ? side / 100 : 1) || 0, 0, side / 2);
}

function paintBox(ctx: CanvasRenderingContext2D, rect: DOMRect, style: CSSStyleDeclaration, bounds: DOMRect) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(rect.x - bounds.x, rect.y - bounds.y, rect.width, rect.height, radius(style, rect));
  ctx.clip(); ctx.fillStyle = style.backgroundColor; ctx.fill();
  const border = parseFloat(style.borderTopWidth);
  if (border > 0) { ctx.lineWidth = border * 2; ctx.strokeStyle = style.borderTopColor; ctx.stroke(); }
  ctx.restore();
}

function paintText(ctx: CanvasRenderingContext2D, node: Text, bounds: DOMRect, source: boolean) {
  const text = node.data;
  if (!text.trim()) return;
  if (source && text.length > 256) throw Error('Button text exceeds sampling budget');
  const range = node.ownerDocument.createRange();
  const style = getComputedStyle(node.parentElement!);
  if (style.visibility !== 'visible') return;
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.fillStyle = style.color;
  const metrics = ctx.measureText('Mg');
  const baseline = (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 || parseFloat(style.fontSize) * .32;
  // Bound Range work on wrapped text. Each range starts at the first glyph of its line.
  const end = Math.min(text.length, 384);
  let start = 0;
  for (let line = 0; line < 8 && start < end; line++) {
    range.setStart(node, start); range.setEnd(node, end);
    let stop = end;
    if (range.getClientRects().length > 1) {
      let lo = start + 1, hi = end;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2); range.setEnd(node, mid);
        if (range.getClientRects().length <= 1) lo = mid; else hi = mid - 1;
      }
      stop = lo; range.setEnd(node, stop);
    }
    const rect = range.getBoundingClientRect();
    if (rect.width && rect.height) ctx.fillText(text.slice(start, stop).replace(/\s+/g, ' ').trim(), rect.x - bounds.x,
      rect.y - bounds.y + rect.height / 2 + baseline, rect.width);
    start = stop;
  }
}

/** Locally rasterized material proxy. Read layout, text and simple paint only; never load subresources. */
export function material(element: HTMLElement, bounds: DOMRect, ratio: number, source: boolean) {
  if (source && (bounds.width > 1024 || bounds.height > 512)) throw Error('Button exceeds sampling budget');
  const scale = Math.min(ratio, 2, 2048 / Math.max(bounds.width, bounds.height), Math.sqrt(524288 / (bounds.width * bounds.height)));
  const canvas = element.ownerDocument.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(bounds.width * scale)); canvas.height = Math.max(1, Math.floor(bounds.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error('Canvas surface sampling unavailable');
  ctx.scale(canvas.width / bounds.width, canvas.height / bounds.height);
  const style = getComputedStyle(element);
  if (style.backgroundImage !== 'none') throw Error('Unsupported endpoint background image');
  ctx.beginPath(); ctx.roundRect(0, 0, bounds.width, bounds.height, radius(style, bounds)); ctx.clip();
  paintBox(ctx, bounds, style, bounds);
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node instanceof Element && (node.matches('script,style,template,[hidden]') || getComputedStyle(node).display === 'none')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let count = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (++count > (source ? 96 : 256)) { if (source) throw Error('Button subtree exceeds sampling budget'); break; }
    if (node instanceof SVGPathElement) {
      const matrix = node.getScreenCTM(), path = node.getAttribute('d');
      if (!matrix || !path || path.length > 8192) { if (source) throw Error('Unsupported button icon'); continue; }
      const paint = getComputedStyle(node);
      if (paint.fill === 'none' || paint.fill.startsWith('url(') || paint.visibility !== 'visible') continue;
      ctx.save(); ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e - bounds.x, matrix.f - bounds.y);
      ctx.fillStyle = paint.fill; ctx.fill(new Path2D(path)); ctx.restore();
    } else if (node instanceof Text && node.parentElement && !node.parentElement.closest('svg')) {
      paintText(ctx, node, bounds, source);
    } else if (source && (node instanceof HTMLImageElement || node instanceof HTMLCanvasElement)) {
      throw Error('Unsupported external button material');
    } else if (node instanceof HTMLElement) {
      const paint = getComputedStyle(node), rect = node.getBoundingClientRect();
      if (rect.width && rect.height && paint.visibility === 'visible') paintBox(ctx, rect, paint, bounds);
    }
  }
  return { canvas, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}

function generator(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
interface Sample { u: number; v: number; r: number; g: number; b: number; alpha: number }
function scatterSamples(image: ReturnType<typeof material>, count: number, random: () => number) {
  const samples: Sample[] = [];
  const { width, height } = image.canvas, pixels = image.pixels;
  for (let i = 0; samples.length < count && i < count * 8; i++) {
    const u = random(), v = random();
    const p = 4 * (Math.floor(v * height) * width + Math.floor(u * width));
    if (pixels[p + 3] >= 24) samples.push({ u, v, r: pixels[p]/255, g: pixels[p+1]/255, b: pixels[p+2]/255, alpha: pixels[p+3]/255 });
  }
  return samples;
}

export function sampleEndpoints(source: HTMLElement, target: HTMLElement, recipe: ResolvedRecipe, ratio: number, view: DOMRect) {
  const s = source.getBoundingClientRect(), t = target.getBoundingClientRect();
  if (!(Math.min(s.width, s.height, t.width, t.height, ratio) > 0)) throw Error('Empty particle endpoint');
  const src = timed('sample-source', () => material(source, s, ratio, true));
  const dst = timed('sample-target', () => material(target, t, ratio, false));
  const style = getComputedStyle(target);
  const swatch = source.ownerDocument.createElement('canvas'); swatch.width = swatch.height = 1;
  const colors = swatch.getContext('2d', { willReadFrequently: true })!;
  function rgba(css: string) {
    colors.clearRect(0, 0, 1, 1); colors.fillStyle = css; colors.fillRect(0, 0, 1, 1);
    return Float32Array.from(colors.getImageData(0, 0, 1, 1).data, v => v / 255);
  }
  const fill = rgba(style.backgroundColor), stroke = rgba(style.borderTopColor);
  if (fill[3] === 0) throw Error('Transparent panel has no particle material');
  const cx = s.x + s.width / 2, cy = s.y + s.height / 2;
  const distances = [Math.hypot(cx - limit(cx, t.left, t.right), cy - t.top), Math.hypot(cx - t.right, cy - limit(cy, t.top, t.bottom)),
    Math.hypot(cx - limit(cx, t.left, t.right), cy - t.bottom), Math.hypot(cx - t.left, cy - limit(cy, t.top, t.bottom))];
  const edge = distances.indexOf(Math.min(...distances));
  const config = recipe.particles, budget = Math.min(config.maxCount, ratio < 1 || view.width < 480 ? 420 : 1600);
  const grainArea = config.spacingCssPx ** 2;
  const sourceCount = Math.min(Math.max(1, Math.ceil(s.width * s.height / grainArea)), Math.ceil(budget * .80));
  const targetCount = Math.min(Math.max(1, Math.ceil(t.width * t.height / grainArea)), budget);
  return timed('match-particles', () => {
  const sources = scatterSamples(src, sourceCount, generator(config.seed ^ 0xa8bd6a11));
  const candidates = scatterSamples(dst, targetCount, generator(config.seed ^ 0x38961bd5));
  const random = generator(config.seed ^ 0xbe278945), instances: number[] = [];
  let matched = 0, deaths = 0, births = 0;
  const dx = t.x + t.width / 2 - cx, dy = t.y + t.height / 2 - cy;
  const wx = Math.abs(dx) / (Math.abs(dx) + Math.abs(dy) || 1);
  const spacing = limit(Math.sqrt(s.width * s.height / sourceCount), 1, 32);
  const scatter = Math.min(s.width, s.height) * config.scatter;
  function append(a: Sample, b: Sample, kind: number) {
    const inward = [b.v, 1-b.u, 1-b.v, b.u][edge];
    const depart = .16 * (wx * (dx > 0 ? 1-a.u : a.u) + (1-wx) * (dy > 0 ? 1-a.v : a.v)) + .04 * random();
    const arrive = .51 + .27 * inward + .15 * random();
    instances.push(a.u, a.v, b.u, b.v, depart, arrive, (random()*2-1)*scatter, (random()*2-1)*scatter,
      kind, spacing * (.68 + .75 * random()), random(), kind === 2 ? b.alpha : a.alpha);
  }
  // Match within a local UV neighborhood, preferring similar target texels. Remove consumed destinations.
  for (const a of sources) {
    let index = -1, best = Infinity, difference = 1;
    for (let j = 0; j < candidates.length; j++) {
      const b = candidates[j], d2 = (a.u-b.u)**2 + (a.v-b.v)**2;
      if (d2 > .17) continue;
      const rgb = ((a.r-b.r)**2 + (a.g-b.g)**2 + (a.b-b.b)**2) / 3;
      const score = d2 + recipe.mapping.colorMatch * rgb;
      if (score < best) { index = j; best = score; difference = rgb; }
    }
    const b = candidates[index] ?? a;
    if (index < 0 || random() < Math.min(.8, difference * (.18 + recipe.mapping.colorMatch))) {
      append(a, b, 1); deaths++;
    } else {
      append(a, b, 0); matched++;
      candidates[index] = candidates[candidates.length - 1]; candidates.pop();
    }
  }
  // Unclaimed texels seed sparse births; the renderer covers the remaining area with a continuous field.
  for (const b of candidates) {
    if (matched + deaths + births >= budget) break;
    append(b, b, 2); births++;
  }
  return { canvas: src.canvas, targetCanvas: dst.canvas, fill, stroke, border: parseFloat(style.borderTopWidth) || 0, radius: radius(style,t), edge,
    instances: new Float32Array(instances), count: matched + deaths + births, matched, deaths, births,
    source: [s.x, s.y, s.width, s.height], target: [t.x, t.y, t.width, t.height] };
  });
}
