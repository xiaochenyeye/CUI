import { visible } from '../capture';
import { paintBox, paintText } from './particles-geometry';

/** Rasterize supported materials while layout and decoded image pixels are available. */
function freeze(element: HTMLElement, ratio: number) {
  const area = visible(element);
  if (!area) throw Error('Staged endpoint is detached or outside the viewport');
  const { x, y, w, h } = area.box;
  const bounds = new DOMRect(x, y, w, h);
  const scale = Math.min(ratio, 2048 / Math.max(w, h), Math.sqrt(524288 / (w * h)));
  const canvas = element.ownerDocument.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * scale));
  canvas.height = Math.max(1, Math.ceil(h * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error('Staged material capture unavailable');
  let visited = 0;
  function visit(node: Node) {
    if (++visited > 320) throw Error('Staged material exceeds node budget');
    if (node instanceof Text) {
      if (node.length > 384 && node.data.trim()) throw Error('Staged text exceeds capture budget');
      paintText(ctx!, node, bounds, false);
      return;
    }
    if (!(node instanceof Element)) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return;
    if (!(node instanceof HTMLElement) || /^(CANVAS|VIDEO|IFRAME|INPUT|TEXTAREA|SELECT)$/.test(node.tagName) || style.backgroundImage !== 'none') {
      throw Error('Unsupported staged endpoint material');
    }
    const rect = node.getBoundingClientRect();
    ctx!.save();
    ctx!.globalAlpha *= Number(style.opacity);
    paintBox(ctx!, rect, style, bounds);
    if (node instanceof HTMLImageElement || style.overflowX !== 'visible' || style.overflowY !== 'visible') {
      const radius = parseFloat(style.borderTopLeftRadius) || 0;
      ctx!.beginPath();
      ctx!.roundRect(rect.x - x, rect.y - y, rect.width, rect.height, Math.min(radius, rect.width / 2, rect.height / 2));
      ctx!.clip();
    }
    if (node instanceof HTMLImageElement) {
      if (!node.complete || !node.naturalWidth || !node.currentSrc || new URL(node.currentSrc).origin !== element.ownerDocument.location.origin) {
        throw Error('Staged image requires decoded same-origin pixels');
      }
      let width = rect.width, height = rect.height;
      if (style.objectFit === 'cover' || style.objectFit === 'contain') {
        if (style.objectPosition !== '50% 50%') throw Error('Unsupported staged image alignment');
        const fit = style.objectFit === 'cover' ? Math.max : Math.min;
        const factor = fit(width / node.naturalWidth, height / node.naturalHeight);
        width = node.naturalWidth * factor;
        height = node.naturalHeight * factor;
      } else if (style.objectFit !== 'fill') throw Error('Unsupported staged image fit');
      ctx!.drawImage(node, rect.x - x + (rect.width - width) / 2, rect.y - y + (rect.height - height) / 2, width, height);
    } else {
      for (const child of node.childNodes) visit(child);
    }
    ctx!.restore();
  }
  try {
    ctx.scale(canvas.width / w, canvas.height / h);
    visit(element);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let i = 3;
    while (i < pixels.length && !pixels[i]) i += 4;
    if (i >= pixels.length) throw Error('Staged endpoint contains no visible material');
    return { canvas, bounds };
  } catch (error) {
    canvas.width = canvas.height = 1;
    throw error;
  }
}

// A single instanced mesh tiles the whole source texture at t=0. Each instance
// owns its UV patch, local offset and destination throughout both phases.
const vertex = `#version 300 es
precision highp float;
uniform vec2 viewport;
uniform ivec2 grid;
uniform vec4 source, target;
uniform float depart, arrive;
out vec2 uv;
float random(uint x) {
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return float(x & 0x00ffffffu) / 16777216.;
}
void main() {
  vec2 tile = vec2(gl_InstanceID % grid.x, gl_InstanceID / grid.x);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  uv = (tile + corner) / vec2(grid);
  vec2 centerUV = (tile + .5) / vec2(grid);
  uint id = uint(gl_InstanceID) * 3u;
  float scatter = random(id + 1u);
  float angle = random(id + 2u) * 6.283185;
  float loosen = smoothstep(scatter * .32, .82 + scatter * .18, depart);
  float reach = min(18., min(source.z, source.w) * .10);
  vec2 offset = vec2(cos(angle), sin(angle)) * reach * scatter * scatter;
  vec2 held = source.xy + source.zw * centerUV + offset * loosen;
  float travel = smoothstep(scatter * .09, .82 + scatter * .18, arrive);
  vec2 center = mix(held, target.xy + target.zw * centerUV, travel);
  vec2 size = mix(source.zw, target.zw, travel) / vec2(grid);
  float shrink = 1. - loosen * (.16 + .36 * scatter) * (1. - travel);
  vec2 pos = center + size * (corner - .5) * shrink;
  gl_Position = vec4((pos / viewport * 2. - 1.) * vec2(1., -1.), 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D sourcePixels, targetPixels;
uniform float arrive;
in vec2 uv;
out vec4 color;
void main() {
  vec4 a = texture(sourcePixels, uv), b = texture(targetPixels, uv);
  color = mix(a, b, smoothstep(.12, .74, arrive)) * (1. - smoothstep(.45, .90, arrive));
}`;

/** The caller owns endpoint visibility and reveals the target with smoothstep(.45,.90,p). */
export function createStagedSurface(source: HTMLElement) {
  const doc = source.ownerDocument, win = doc.defaultView;
  if (!win || !doc.body || !source.isConnected) throw Error('Staged source must be mounted');
  const width = win.innerWidth, height = win.innerHeight;
  if (!width || !height) throw Error('Empty staged viewport');
  const ratio = Math.min(win.devicePixelRatio || 1, 2, 4096 / Math.max(width, height), Math.sqrt(4_000_000 / (width * height)));
  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  canvas.dataset.stagedTransfer = '';
  canvas.inert = true;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = `all:initial;position:fixed;display:block;left:0;top:0;width:${width}px;height:${height}px;pointer-events:none!important;z-index:var(--site-motion-z,999)`;
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) throw Error('Staged transfer needs WebGL2');
  const gpu = gl;
  const program = gl.createProgram();
  const shaders: WebGLShader[] = [], textures: WebGLTexture[] = [];
  let disposed = false, attached = false, count = 0;
  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', dispose);
    canvas.remove();
    textures.forEach(texture => gpu.deleteTexture(texture));
    shaders.forEach(shader => gpu.deleteShader(shader));
    gpu.deleteProgram(program);
    if (!gpu.isContextLost()) gpu.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.width = canvas.height = 1;
  }
  const location = (name: string) => gpu.getUniformLocation(program!, name);
  function upload(endpoint: HTMLElement, slot: number) {
    const texture = gpu.createTexture();
    if (!texture) throw Error('Staged texture allocation failed');
    textures.push(texture);
    const frozen = freeze(endpoint, ratio);
    try {
      gpu.activeTexture(gpu.TEXTURE0 + slot);
      gpu.bindTexture(gpu.TEXTURE_2D, texture);
      gpu.texParameteri(gpu.TEXTURE_2D, gpu.TEXTURE_MIN_FILTER, gpu.LINEAR);
      gpu.texParameteri(gpu.TEXTURE_2D, gpu.TEXTURE_MAG_FILTER, gpu.LINEAR);
      gpu.texParameteri(gpu.TEXTURE_2D, gpu.TEXTURE_WRAP_S, gpu.CLAMP_TO_EDGE);
      gpu.texParameteri(gpu.TEXTURE_2D, gpu.TEXTURE_WRAP_T, gpu.CLAMP_TO_EDGE);
      gpu.pixelStorei(gpu.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gpu.texImage2D(gpu.TEXTURE_2D, 0, gpu.RGBA, gpu.RGBA, gpu.UNSIGNED_BYTE, frozen.canvas);
      if (gpu.getError() !== gpu.NO_ERROR || gpu.isContextLost()) throw Error('Staged texture upload failed');
      return frozen.bounds;
    } finally { frozen.canvas.width = frozen.canvas.height = 1; }
  }
  try {
    if (!program) throw Error('Staged program allocation failed');
    for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw Error('Staged shader allocation failed');
      shaders.push(shader);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? 'Staged shader failed');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? 'Staged program failed');
    gl.useProgram(program);
    const rect = upload(source, 0);
    const cell = Math.max(2.5, Math.sqrt(rect.width * rect.height / 8192));
    const cols = Math.ceil(rect.width / cell), rows = Math.ceil(rect.height / cell);
    count = cols * rows;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(location('viewport'), width, height);
    gl.uniform2i(location('grid'), cols, rows);
    gl.uniform4f(location('source'), rect.x, rect.y, rect.width, rect.height);
    const targetBox = location('target'), targetPixels = location('targetPixels');
    gl.uniform4f(targetBox, rect.x, rect.y, rect.width, rect.height);
    gl.uniform1i(location('sourcePixels'), 0);
    gl.uniform1i(targetPixels, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const depart = location('depart'), arrive = location('arrive');
    function draw(departure: number, arrival: number) {
      if (disposed || gpu.isContextLost()) throw Error('Staged surface unavailable');
      gpu.uniform1f(depart, Math.min(1, Math.max(0, departure)));
      gpu.uniform1f(arrive, Math.min(1, Math.max(0, arrival)));
      gpu.clear(gpu.COLOR_BUFFER_BIT);
      gpu.drawArraysInstanced(gpu.TRIANGLE_STRIP, 0, 4, count);
    }
    draw(0, 0);
    canvas.addEventListener('webglcontextlost', dispose);
    doc.body.append(canvas);
    return {
      drawDeparture(p: number) { draw(p, 0); },
      attachTarget(target: HTMLElement) {
        try {
          if (disposed || attached || target.ownerDocument !== doc) throw Error('Invalid staged target binding');
          const rect = upload(target, 1);
          gpu.uniform4f(targetBox, rect.x, rect.y, rect.width, rect.height);
          gpu.uniform1i(targetPixels, 1);
          attached = true;
        } catch (error) { dispose(); throw error; }
      },
      drawArrival(p: number) {
        if (!attached) throw Error('Staged arrival requires a bound target');
        draw(1, p);
      },
      dispose,
    };
  } catch (error) { dispose(); throw error; }
}
