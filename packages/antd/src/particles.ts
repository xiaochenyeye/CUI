import { sampleEndpoints } from './particles-geometry';
import type { ResolvedRecipe } from './transition-recipe';

// Each instanced quad carries one button sample all the way into one panel cell.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 tile;
layout(location=1) in vec4 flight;
uniform vec2 viewport, grid;
uniform vec4 source, target;
uniform float progress, surfaceStart;
out vec2 uv;
flat out float travel, assembly;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  travel = clamp((progress-flight.x)/(flight.y-flight.x),0.,1.);
  float nearCell = smoothstep(.64, 1., travel);
  float growth = surfaceStart >= 1. ? step(1.,progress) : smoothstep(surfaceStart, 1., progress);
  assembly = nearCell * growth;
  vec2 center = mix(source.xy + tile.xy * source.zw, tile.zw, smoothstep(0.,1.,travel));
  center += sin(3.14159265*travel)*flight.zw;
  vec2 size = mix(source.zw*mix(1.,.78,smoothstep(0.,.22,travel)), target.zw, assembly) / grid;
  vec2 pos = center + (corner-.5)*size;
  uv = tile.xy + (corner-.5)/grid;
  gl_Position = vec4((pos/viewport*2.-1.)*vec2(1.,-1.),0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in float travel, assembly;
uniform sampler2D material;
uniform vec4 target, fill, stroke;
uniform float radius, border, blendStart;
out vec4 outColor;
vec3 linearRgb(vec3 c) { return mix(c/12.92, pow((c+.055)/1.055,vec3(2.4)), step(vec3(.04045),c)); }
vec3 srgb(vec3 c) { return mix(12.92*c, 1.055*pow(c,vec3(1./2.4))-.055, step(vec3(.0031308),c)); }
void main() {
  vec4 src = texture(material,uv);
  vec2 q = abs((uv-.5)*target.zw)-target.zw*.5+radius;
  float sdf = min(max(q.x,q.y),0.)+length(max(q,0.))-radius;
  float aa = max(fwidth(sdf), .001);
  float mask = 1.-smoothstep(-aa*.5,aa*.5,sdf);
  float edge = border>0. ? stroke.a*smoothstep(-border-aa*.5,-border+aa*.5,sdf) : 0.;
  float alpha = edge + fill.a*(1.-edge);
  vec3 rgb = (stroke.rgb*edge + fill.rgb*fill.a*(1.-edge))/max(alpha,.00001);
  float blend = smoothstep(min(blendStart,.9999),1.,travel);
  vec3 ink = srgb(mix(linearRgb(src.rgb),linearRgb(rgb),blend));
  float coverage = mix(src.a,alpha*mask,assembly);
  outColor = vec4(ink*coverage,coverage);
}`;

export function createParticlePainter(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false,
    preserveDrawingBuffer: true, premultipliedAlpha: true });
  if (!gl) throw Error('WebGL2 particle renderer unavailable');
  const program = gl.createProgram();
  const buffer = gl.createBuffer(), vao = gl.createVertexArray(), tex = gl.createTexture();
  const shaders: WebGLShader[] = [];
  let destroyed = false, count = 0;
  function destroy() {
    if (destroyed || !gl) return;
    destroyed = true; count = 0;
    gl.deleteTexture(tex); gl.deleteBuffer(buffer); gl.deleteVertexArray(vao); gl.deleteProgram(program);
    for (const shader of shaders) gl.deleteShader(shader);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const uniform = (name: string) => uniforms.get(name) ?? null;
  try {
    if (!program || !buffer || !vao || !tex) throw Error('Particle GPU allocation failed');
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw Error('Particle shader unavailable');
      shaders.push(shader); gl.shaderSource(shader, text); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) || 'Particle shader failed');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) || 'Particle program failed');
    for (const name of ['viewport','grid','source','target','progress','material','fill','stroke','radius','border','surfaceStart','blendStart']) {
      uniforms.set(name, gl.getUniformLocation(program, name));
    }
    gl.useProgram(program); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i=0; i<2; i++) {
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i*16); gl.vertexAttribDivisor(i,1);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0,0,0,0);
  } catch (error) { destroy(); throw error; }
  return {
    prepare(source: HTMLElement, target: HTMLElement, recipe: ResolvedRecipe) {
      count = 0;
      if (destroyed || gl.isContextLost()) throw Error('Particle context unavailable');
      const view = canvas.getBoundingClientRect();
      if (!view.width || !view.height) throw Error('Particle canvas has empty viewport');
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 4096/view.width, 4096/view.height, Math.sqrt(4_000_000/(view.width*view.height)));
      const data = sampleEndpoints(source, target, recipe, ratio, view);
      canvas.width = Math.max(1, Math.round(view.width*ratio)); canvas.height = Math.max(1, Math.round(view.height*ratio));
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,data.canvas);
      gl.bufferData(gl.ARRAY_BUFFER,data.instances,gl.STATIC_DRAW);
      gl.uniform2f(uniform('viewport'),view.width,view.height); gl.uniform2f(uniform('grid'),data.cols,data.rows);
      gl.uniform4fv(uniform('source'),data.source); gl.uniform4fv(uniform('target'),data.target);
      gl.uniform4fv(uniform('fill'),data.fill); gl.uniform4fv(uniform('stroke'),data.stroke);
      gl.uniform1f(uniform('border'),data.border); gl.uniform1f(uniform('radius'),data.radius);
      gl.uniform1f(uniform('surfaceStart'),recipe.surface.start); gl.uniform1f(uniform('blendStart'),recipe.color.blendStart);
      if (gl.getError() !== gl.NO_ERROR) throw Error('Particle upload failed');
      count = data.cols*data.rows;
      canvas.dataset.particleCount = String(count);
    },
    draw(progress: number) {
      if (!count || destroyed || gl.isContextLost()) throw Error('Particle painter unavailable');
      if (!Number.isFinite(progress)) throw Error('Invalid particle progress');
      const p = Math.min(1,Math.max(0,progress));
      gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(uniform('progress'),p);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.flush();
    },
    destroy,
  };
}
