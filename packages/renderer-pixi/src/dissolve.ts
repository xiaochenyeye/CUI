import type { UINode } from '@gpu-ui/scene';

export interface DissolveOptions {
  edge: 'top' | 'bottom' | 'element';
  seed: number;
  /** Document Y of the displayed source strip, in CSS pixels. */
  originY: number;
  /** sRGB channel values in [0,255]. */
  background: readonly [number, number, number];
  dpr: number;
  /** Horizontal gust and curl strength, smoothly varied by the scroll driver. */
  wind?: readonly [number, number];
  /** Positive X displacement; reversing dissolve gathers glyph pixels from the right. */
  fromRight?: boolean;
  /** Outward flight around the supplied center in framebuffer pixels (top-left origin). */
  burstCenter?: readonly [number, number];
  /** Local progress at the top and bottom of an edge strip. */
  progressRange?: readonly [number, number];
  /** Top-left origin, normalized texture coordinates [x,y,width,height]. */
  sourceRect?: readonly [number, number, number, number];
}

const maxTexels = 8 * 1024 * 1024;
const maxPoints = 262144;
const header = `#version 300 es
precision highp float;
precision highp int;
`;
const shared = `
uniform vec2 size;
uniform vec2 progress;
uniform int edge, origin;
uniform uint seed;
uniform sampler2D source;
uniform vec4 sourceRect;
uniform vec3 background;
uint mixBits(uint n) {
  n ^= n >> 16; n *= 0x7feb352du; n ^= n >> 15; n *= 0x846ca68bu; return n ^ (n >> 16);
}
uint key(ivec2 pos) {
  return mixBits(uint(pos.x) ^ mixBits(uint(pos.y + origin)) ^ seed);
}
float noise(uint n) { return float(n >> 8) / 16777216.; }
vec4 sampleSource(ivec2 pos) {
  vec2 uv = sourceRect.xy + (vec2(pos) + .5) / size * sourceRect.zw;
  return textureLod(source, uv, 0.);
}
float localProgress(ivec2 pos) {
  float t = clamp(float(pos.y) / max(1., size.y - 1.), 0., 1.);
  float p = mix(progress.x, progress.y, t);
  if (edge == 0) return p;
  // Perturb the middle of the front while pinning both endpoints exactly.
  vec2 world = vec2(pos.x, pos.y + origin) / dpr;
  float wave = sin(dot(world,vec2(.018,.013))) + .5*sin(dot(world,vec2(.039,-.025)));
  return smoothstep(0., 1., p + p*(1.-p)*wave*.24);
}
bool material(vec4 color) {
  vec3 delta = abs(color.rgb - background);
  return color.a > 0. && (edge == 0 || max(max(delta.r,delta.g),delta.b) > .5/255.);
}
`;
const uniforms = 'uniform float dpr;\n' + shared;
const stripVertex = header + `void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p*2.-1.,0.,1.);
}`;
const stripFragment = header + uniforms + `out vec4 result;
void main() {
  ivec2 pos = ivec2(gl_FragCoord.x, size.y-gl_FragCoord.y);
  vec4 color = sampleSource(pos);
  bool released = localProgress(pos) > noise(key(pos));
  if (edge == 0) result = released ? vec4(0.) : color;
  else result = released && material(color) ? vec4(background,1.) : vec4(0.);
}`;
const pointsVertex = header + uniforms + `uniform int slots;
uniform vec2 wind;
uniform highp int fromRight;
uniform vec2 burstCenter;
flat out vec4 color;
void main() {
  // Choose one hashed location per horizontal interval. Anchor the selection to document
  // rows so a one-pixel scroll never replaces the population with a new viewport seed.
  int y = gl_VertexID / slots, slot = gl_VertexID % slots;
  int lo = slot * int(size.x) / slots, hi = (slot + 1) * int(size.x) / slots;
  int x = lo + int(key(ivec2(slot,y)) % uint(max(hi-lo,1)));
  ivec2 pos = ivec2(x,y);
  uint h = key(pos);
  float p = localProgress(pos), born = noise(h);
  gl_Position = vec4(2.,2.,0.,1.); gl_PointSize = 1.; color = vec4(0.);
  if (p <= born || p >= 1.) return;
  float age = (p-born) / max(.00001,1.-born);
  float life = .22 + .73*noise(mixBits(h+1u));
  if (age >= life) return;
  color = sampleSource(pos);
  if (!material(color)) return;
  vec2 random = vec2(noise(mixBits(h+2u)), noise(mixBits(h+3u)));
  float dy = edge == 0 ? (random.y*2.-1.)*34. : (edge == 1 ? -1. : 1.)*(4.+32.*random.y);
  vec2 drift = vec2((random.x*2.-1.)*48.,dy)*sqrt(age);
  // Neighboring grains share the gust, while their wakes curl at different rates.
  float phase = float(pos.x)*.016/dpr + float(pos.y+origin)*.011/dpr + random.y*2.;
  float wake = sin(age*(4.+3.*random.x)+phase)-sin(phase);
  drift.x += wind.x*age*age + wind.y*wake*age;
  drift.y += wind.y*.42*(cos(phase+age*5.)-cos(phase))*age;
  if (fromRight == 2) {
    vec2 radial = vec2(pos) + .5 - burstCenter;
    float angle = atan(radial.y,radial.x + .00001) + (random.x-.5)*.42;
    drift = vec2(cos(angle),sin(angle))*(15.+22.*random.y)*sqrt(age);
  } else if (fromRight == 1) {
    drift = vec2((18. + 35.*random.x)*sqrt(age), (random.y-.5)*8.*sin(3.14159*age));
  }
  vec2 flight = drift*dpr;
  vec2 center = vec2(pos) + round(flight) + .5;
  gl_Position = vec4(center/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const pointsFragment = header + `flat in vec4 color; out vec4 result;
void main() { result = color; }`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const linked = gl.createProgram();
  if (!linked) throw new Error('Cannot allocate dissolve program');
  try {
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('Cannot allocate dissolve shader');
      try {
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Dissolve shader failed');
        gl.attachShader(linked, shader);
      } finally { gl.deleteShader(shader); }
    }
    gl.linkProgram(linked);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(linked) || 'Dissolve link failed');
    const names = ['size','progress','edge','origin','seed','sourceRect','background','dpr','slots','wind','fromRight','burstCenter'] as const;
    return { linked, locations: Object.fromEntries(names.map(name => [name, gl.getUniformLocation(linked, name)])) };
  } catch (error) { gl.deleteProgram(linked); throw error; }
}

function dimensions(source: TexImageSource) {
  if ('videoWidth' in source) return [source.videoWidth, source.videoHeight];
  if ('naturalWidth' in source) return [source.naturalWidth, source.naturalHeight];
  if ('displayWidth' in source) return [source.displayWidth, source.displayHeight];
  return [source.width, source.height];
}

/** Dedicated WebGL2 context. draw is synchronous and exclusively caller-clocked. */
export function createDissolveRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false,
    depth: false, stencil: false, preserveDrawingBuffer: false });
  if (!gl) throw new Error('Dissolve requires WebGL2');
  const strip = program(gl, stripVertex, stripFragment);
  let points: ReturnType<typeof program>;
  try { points = program(gl, pointsVertex, pointsFragment); }
  catch (error) { gl.deleteProgram(strip.linked); throw error; }
  const texture = gl.createTexture();
  if (!texture) { gl.deleteProgram(strip.linked); gl.deleteProgram(points.linked); throw new Error('Cannot allocate dissolve texture'); }
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.disable(gl.DITHER);
  let destroyed = false, lost = false, ready = false;
  const onLost = () => { lost = true; };
  canvas.addEventListener('webglcontextlost', onLost);
  function ensureLive() {
    if (destroyed || lost || gl!.isContextLost()) throw new Error('Dissolve renderer is unavailable');
  }
  return {
    upload(source: TexImageSource): void {
      ensureLive();
      const [w,h] = dimensions(source);
      if (!(w > 0 && h > 0 && w <= maxSize && h <= maxSize && w*h <= maxTexels)) throw new RangeError('Dissolve texture exceeds budget or is empty');
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      ready = gl.getError() === gl.NO_ERROR;
      if (!ready) throw new Error('Dissolve texture upload failed');
    },
    draw(node: UINode, options: DissolveOptions): void {
      ensureLive();
      if (!ready) throw new Error('Upload a dissolve source before drawing');
      const { edge, seed, originY, background, dpr } = options;
      const p = node.effectDissolve;
      const range = edge === 'element' ? [p,p] : options.progressRange ?? (edge === 'top' ? [p,0] : [0,p]);
      const rect = options.sourceRect ?? [0,0,1,1];
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      if (!(w && h)) return;
      if (w*h > maxTexels || !Number.isFinite(dpr) || dpr <= 0 || !Number.isFinite(originY) || !Number.isFinite(seed) ||
        !range.every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw new RangeError('Invalid dissolve dimensions or progress');
      const slots = Math.max(1, Math.min(w, Math.floor(maxPoints/h), edge === 'element' ? w : Math.ceil(w/5)));
      function prepare(pass: typeof strip) {
        const u = pass.locations;
        gl!.useProgram(pass.linked);
        gl!.uniform2f(u.size, w, h); gl!.uniform2f(u.progress, range[0], range[1]);
        gl!.uniform1i(u.edge, edge === 'element' ? 0 : edge === 'top' ? 1 : 2);
        gl!.uniform1i(u.origin, Math.round(originY*dpr)); gl!.uniform1ui(u.seed, seed >>> 0);
        gl!.uniform4f(u.sourceRect, rect[0], rect[1], rect[2], rect[3]);
        gl!.uniform3f(u.background, background[0]/255, background[1]/255, background[2]/255);
        gl!.uniform1i(u.fromRight, options.burstCenter ? 2 : options.fromRight ? 1 : 0);
        gl!.uniform2f(u.burstCenter, options.burstCenter?.[0] ?? 0, options.burstCenter?.[1] ?? 0);
        gl!.uniform2f(u.wind, options.wind?.[0] ?? 0, options.wind?.[1] ?? 0);
        gl!.uniform1f(u.dpr, dpr); gl!.uniform1i(u.slots, slots);
      }
      gl.viewport(0,0,w,h);
      prepare(strip); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (Math.max(...range) > 0 && Math.min(...range) < 1) {
        prepare(points); gl.drawArrays(gl.POINTS, 0, slots*h);
      }
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.bindTexture(gl.TEXTURE_2D, null); gl.useProgram(null);
      gl.deleteTexture(texture); gl.deleteProgram(strip.linked); gl.deleteProgram(points.linked);
      // Transient canvases otherwise keep occupying a live browser context until GC.
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
