// A bounded illustration of the outgoing document. Repaint text, solid fills and
// borders only. Images, embedded demos, pseudo-elements and filters are omitted.
const DURATION = 360;
const MAX_PIXELS = 900_000;
const MAX_NODES = 700;
const MAX_RANGES = 420;

export function snapshot(article, box, scale) {
  const doc = article.ownerDocument;
  const win = doc.defaultView;
  const canvas = doc.createElement('canvas');
  canvas.width = Math.ceil(box.width * scale);
  canvas.height = Math.ceil(box.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.setTransform(scale, 0, 0, scale, -box.left * scale, -box.top * scale);
  const backgrounds = [];
  for (let el = article.parentElement; el; el = el.parentElement) {
    backgrounds.push(win.getComputedStyle(el).backgroundColor);
  }
  for (const color of ['Canvas', ...backgrounds.reverse()]) {
    ctx.fillStyle = color;
    ctx.fillRect(box.left, box.top, box.width, box.height);
  }
  const intersects = r => r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom;
  const range = doc.createRange();
  let nodes = 0;
  let reads = 0;

  function paintText(node, style, start, end) {
    if (reads >= MAX_RANGES || end <= start) return;
    range.setStart(node, start);
    range.setEnd(node, end);
    reads++;
    const rects = range.getClientRects();
    if (!rects.length || !Array.prototype.some.call(rects, intersects)) return;
    // Split wrapped runs until each substring has a single native line box.
    if (rects.length > 1 && end - start > 1) {
      let mid = Math.floor((start + end) / 2);
      if (mid + 1 < end && /[\uDC00-\uDFFF]/.test(node.data[mid])) mid++;
      paintText(node, style, start, mid);
      paintText(node, style, mid, end);
      return;
    }
    const r = rects[0];
    let text = node.substringData(start, end - start);
    if (!style.whiteSpace.startsWith('pre')) text = text.replace(/[\t\n\r ]+/g, ' ');
    if (!text.trim() || !r.width) return;
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.direction = style.direction;
    ctx.fillStyle = style.color;
    ctx.fillText(text, r.left, r.top + r.height / 2, r.width);
  }

  function visit(el, depth) {
    if (depth > 36 || /^(SCRIPT|STYLE|IFRAME|SVG|VIDEO|CANVAS|TEMPLATE)$/i.test(el.tagName)) return;
    const r = el.getBoundingClientRect();
    if (!intersects(r) && (r.width || r.height)) return;
    const s = win.getComputedStyle(el);
    if (s.display === 'none' || s.visibility !== 'visible' || s.opacity === '0') return;
    ctx.save();
    ctx.globalAlpha *= Number(s.opacity);
    ctx.fillStyle = s.backgroundColor;
    ctx.beginPath();
    ctx.roundRect(r.left, r.top, r.width, r.height, Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.width / 2, r.height / 2));
    ctx.fill();
    for (const edge of ['Top', 'Right', 'Bottom', 'Left']) {
      const width = parseFloat(s[`border${edge}Width`]);
      if (!width || s[`border${edge}Style`] === 'none') continue;
      const horizontal = edge === 'Top' || edge === 'Bottom';
      ctx.fillStyle = s[`border${edge}Color`];
      ctx.fillRect(edge === 'Right' ? r.right - width : r.left, edge === 'Bottom' ? r.bottom - width : r.top,
        horizontal ? r.width : width, horizontal ? width : r.height);
    }
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') ctx.clip();
    for (let child = el.firstChild; child && nodes < MAX_NODES; child = child.nextSibling) {
      nodes++;
      if (child.nodeType === 1) visit(child, depth + 1);
      else if (child.nodeType === 3) paintText(child, s, 0, Math.min(child.length, 2048));
    }
    ctx.restore();
  }
  visit(article, 0);
  return canvas;
}

// Shared vertices form a contiguous irregular fracture, with no grid seams.
const points = [[0,0], [.35,0], [.76,0], [1,0], [1,.46], [1,1], [.67,1], [.29,1], [0,1], [0,.56], [.31,.39], [.65,.59]];
const faces = [[0,1,10,9], [1,2,11,10], [2,3,4,11], [4,5,6,11], [6,7,10,11], [7,8,9,10]];

function makeShard(source, face, box, scale) {
  const polygon = face.map(i => [points[i][0] * source.width, points[i][1] * source.height]);
  const xx = polygon.map(p => p[0]);
  const yy = polygon.map(p => p[1]);
  const x = Math.floor(Math.min(...xx)), y = Math.floor(Math.min(...yy));
  const canvas = source.ownerDocument.createElement('canvas');
  canvas.width = Math.ceil(Math.max(...xx)) - x;
  canvas.height = Math.ceil(Math.max(...yy)) - y;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const sx = box.width / source.width, sy = box.height / source.height;
  canvas.style.cssText = `position:absolute;left:${x*sx}px;top:${y*sy}px;width:${canvas.width*sx}px;height:${canvas.height*sy}px;max-width:none;max-height:none;pointer-events:none;`;
  ctx.translate(-x, -y);
  ctx.beginPath();
  polygon.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(source, x, y, canvas.width, canvas.height, x, y, canvas.width, canvas.height);
  const tint = ctx.createLinearGradient(x, y, x + canvas.width, y + canvas.height);
  tint.addColorStop(0, 'rgba(216,241,255,.15)');
  tint.addColorStop(.48, 'rgba(247,252,255,.015)');
  tint.addColorStop(1, 'rgba(117,176,216,.09)');
  ctx.fillStyle = tint;
  ctx.fill();
  ctx.strokeStyle = 'rgba(166,205,232,.73)';
  ctx.lineWidth = 1.4 * scale;
  ctx.stroke();
  return canvas;
}

/** Capture before navigation. play() mounts the prepared layer and starts it in this call. */
export function captureGlass(article, rect, image = null, transfer = false) {
  const doc = article.ownerDocument;
  const win = doc.defaultView;
  const element = doc.createElement('div');
  element.setAttribute('data-cui-glass', '');
  element.setAttribute('aria-hidden', 'true');
  element.inert = true;
  const animations = [];
  let state = 'ready';
  let timer;
  function destroy() {
    if (state === 'destroyed') return;
    state = 'destroyed';
    win.clearTimeout(timer);
    for (const animation of animations.splice(0)) animation.cancel();
    element.remove();
    for (const shard of element.children) shard.width = shard.height = 0;
    element.replaceChildren();
  }
  function play() {
    if (state !== 'ready') return;
    state = 'playing';
    if (!element.childElementCount || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return destroy();
    try {
      if (!element.isConnected) doc.body.append(element);
      Array.from(element.children).forEach((shard, i) => {
        const center = faces[i].reduce((sum, p) => [sum[0] + points[p][0], sum[1] + points[p][1]], [0, 0]);
        const x = (center[0] / faces[i].length - .48) * 124;
        const y = (center[1] / faces[i].length - .4) * 70 + 16;
        const angle = (i % 2 ? 1 : -1) * (3 + i * .7);
        animations.push(shard.animate([
          {transform: 'none', opacity: 1},
          {transform: `translate(${x*.3}px,${y*.22}px) rotate(${angle*.28}deg)`, opacity: .84, offset: .38},
          {transform: `translate(${x}px,${y}px) rotate(${angle}deg) scale(.965)`, opacity: 0},
        ], {duration: DURATION, easing: 'cubic-bezier(.22,.55,.4,1)', fill: 'both'}));
      });
      timer = win.setTimeout(destroy, DURATION);
    } catch { destroy(); }
  }
  const handle = {element, play, destroy};
  let source;
  try {
    if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return handle;
    const left = Math.max(0, rect.left ?? rect.x), top = Math.max(0, rect.top ?? rect.y);
    const right = Math.min(win.innerWidth, rect.right ?? (rect.left ?? rect.x) + rect.width);
    const bottom = Math.min(win.innerHeight, rect.bottom ?? (rect.top ?? rect.y) + rect.height);
    const width = right - left, height = bottom - top;
    if (!(width >= 2 && height >= 2)) return handle;
    const box = {left, top, right, bottom, width, height};
    element.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${width}px;height:${height}px;overflow:hidden;contain:strict;pointer-events:none;z-index:20;`;
    const scale = Math.min(win.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / (width * height)), 2048 / Math.max(width, height));
    source = image || snapshot(article, box, transfer ? Math.min(scale, .65) : scale);
    if (transfer) handle.bitmap = source.toDataURL('image/webp', .72);
    else for (const face of faces) element.append(makeShard(source, face, box, source.width/width));
  } catch { destroy(); }
  finally { if (source) source.width = source.height = 0; }
  return handle;
}
