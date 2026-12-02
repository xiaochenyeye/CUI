import type { ResolvedRecipe } from './transition-recipe';

const limit = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
function radius(style: CSSStyleDeclaration, rect: DOMRect) {
  const value = style.borderTopLeftRadius;
  const side = Math.min(rect.width, rect.height);
  return limit(parseFloat(value) * (value.endsWith('%') ? side / 100 : 1) || 0, 0, side / 2);
}

/** Reconstruct the local button material without fetching images or serializing arbitrary DOM. */
function sampleButton(source: HTMLElement, bounds: DOMRect, ratio: number) {
  if (bounds.width > 1024 || bounds.height > 512) throw Error('Button exceeds sampling budget');
  const canvas = source.ownerDocument.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(bounds.width * ratio));
  canvas.height = Math.max(1, Math.ceil(bounds.height * ratio));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error('Canvas surface sampling unavailable');
  ctx.scale(canvas.width / bounds.width, canvas.height / bounds.height);
  const style = getComputedStyle(source);
  if (style.backgroundImage !== 'none') throw Error('Unsupported button background image');
  const r = radius(style, bounds);
  ctx.beginPath(); ctx.roundRect(0, 0, bounds.width, bounds.height, r); ctx.clip();
  ctx.fillStyle = style.backgroundColor; ctx.fillRect(0, 0, bounds.width, bounds.height);
  const border = parseFloat(style.borderTopWidth) || 0;
  if (border > 0) {
    ctx.lineWidth = 2 * border; ctx.strokeStyle = style.borderTopColor; ctx.stroke();
  }
  const walker = source.ownerDocument.createTreeWalker(source, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let count = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (++count > 96) throw Error('Button subtree exceeds sampling budget');
    if (node instanceof SVGPathElement) {
      const matrix = node.getScreenCTM();
      const d = node.getAttribute('d');
      if (!matrix || !d || d.length > 8192) throw Error('Unsupported button icon');
      ctx.save(); ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e - bounds.x, matrix.f - bounds.y);
      const fill = getComputedStyle(node).fill;
      if (fill !== 'none') { ctx.fillStyle = fill; ctx.fill(new Path2D(d)); }
      ctx.restore();
    } else if (node instanceof Text && node.textContent?.trim() && !node.parentElement?.closest('svg')) {
      const text = node.textContent.trim();
      if (text.length > 256) throw Error('Button text exceeds sampling budget');
      const range = source.ownerDocument.createRange(); range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      const font = getComputedStyle(node.parentElement!);
      ctx.font = `${font.fontStyle} ${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
      ctx.fillStyle = font.color;
      const metric = ctx.measureText(text);
      const baseline = (metric.fontBoundingBoxAscent - metric.fontBoundingBoxDescent) / 2;
      ctx.fillText(text, rect.x - bounds.x, rect.y - bounds.y + rect.height / 2 + baseline);
    } else if (node instanceof HTMLImageElement || node instanceof HTMLCanvasElement) {
      throw Error('Unsupported external button material');
    }
  }
  return { canvas, ctx };
}

export function sampleEndpoints(source: HTMLElement, target: HTMLElement, recipe: ResolvedRecipe, ratio: number, view: DOMRect) {
  const s = source.getBoundingClientRect(), t = target.getBoundingClientRect();
  if (Math.min(s.width, s.height, t.width, t.height) <= 0) throw Error('Empty particle endpoint');
  const { canvas, ctx } = sampleButton(source, s, ratio);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const style = getComputedStyle(target);
  if (style.backgroundImage !== 'none') throw Error('Unsupported panel background image');
  const swatch = source.ownerDocument.createElement('canvas'); swatch.width = swatch.height = 1;
  const colors = swatch.getContext('2d', { willReadFrequently: true })!;
  function rgba(css: string) {
    colors.clearRect(0, 0, 1, 1); colors.fillStyle = css; colors.fillRect(0, 0, 1, 1);
    return Float32Array.from(colors.getImageData(0, 0, 1, 1).data, v => v / 255);
  }
  const fill = rgba(style.backgroundColor), stroke = rgba(style.borderTopColor);
  if (fill[3] === 0) throw Error('Transparent panel has no particle material');
  const border = parseFloat(style.borderTopWidth) || 0;
  const cx = s.x + s.width / 2, cy = s.y + s.height / 2;
  // Compare distances to the four finite segments, including sources inside the panel.
  const distances = [
    Math.hypot(cx - limit(cx, t.left, t.right), cy - t.top),
    Math.hypot(cx - t.right, cy - limit(cy, t.top, t.bottom)),
    Math.hypot(cx - limit(cx, t.left, t.right), cy - t.bottom),
    Math.hypot(cx - t.left, cy - limit(cy, t.top, t.bottom)),
  ];
  const edge = distances.indexOf(Math.min(...distances));
  const config = recipe.particles;
  const budget = Math.min(config.maxCount, ratio < 1 || view.width < 480 ? 420 : 1600);
  let spacing = Math.max(config.spacingCssPx, Math.sqrt(s.width * s.height / budget));
  while (Math.ceil(s.width / spacing) * Math.ceil(s.height / spacing) > budget) spacing *= 1.025;
  const cols = Math.ceil(s.width / spacing), rows = Math.ceil(s.height / spacing);
  const instances: number[] = [];
  let seed = config.seed >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const dx = t.x + t.width / 2 - cx, dy = t.y + t.height / 2 - cy;
  const directionLength = Math.abs(dx) + Math.abs(dy) || 1;
  const horizontalWeight = Math.abs(dx) / directionLength;
  const verticalWeight = Math.abs(dy) / directionLength;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const u = (x + 0.5) / cols, v = (y + 0.5) / rows;
    // Every source tile owns a unique destination cell, including the panel interior.
    const inward = [v, 1-u, 1-v, u][edge];
    const endX = t.left + u * t.width, endY = t.top + v * t.height;
    const index = 4 * (Math.floor(v * canvas.height) * canvas.width + Math.floor(u * canvas.width));
    const colorDistance = Math.hypot(...[0, 1, 2].map(i => fill[i] - pixels[index+i]/255)) / Math.sqrt(3);
    const departure = 0.16 * (horizontalWeight * (dx > 0 ? 1 - u : u) + verticalWeight * (dy > 0 ? 1 - v : v)) + random() * 0.018;
    const arrival = 0.50 + inward * 0.28 + random() * 0.15 + recipe.mapping.colorMatch * colorDistance * 0.06;
    const scatter = Math.min(s.width, s.height) * config.scatter;
    instances.push(u, v, endX - view.x, endY - view.y, departure, arrival, (random() * 2 - 1) * scatter, (random() * 2 - 1) * scatter);
  }
  return { canvas, fill, stroke, border, radius: radius(style, t), instances: new Float32Array(instances), cols, rows,
    source: [s.x - view.x, s.y - view.y, s.width, s.height], target: [t.x - view.x, t.y - view.y, t.width, t.height] };
}
