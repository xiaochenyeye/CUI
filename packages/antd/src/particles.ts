import { sampleEndpoints } from './particles-geometry';
import type { ResolvedRecipe } from './transition-recipe';

// A single shared strip supplies all four quad corners. The second pass instances it per tile.
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 tile; // source center UV, target position in canvas CSS px
layout(location=1) in vec4 flight; // departure, arrival, arc displacement x/y
layout(location=2) in float borderSample;
uniform vec2 viewport, grid;
uniform vec4 source, target;
uniform float progress;
uniform int pass;
out vec2 uv;
flat out float travel, onBorder;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 pos;
  uv = corner; travel = 0.; onBorder = borderSample;
  if (pass == 1) {
    float t = clamp((progress-flight.x)/(flight.y-flight.x),0.,1.);
    travel = t;
    vec2 center = mix(source.xy + tile.xy * source.zw, tile.zw, smoothstep(0.,1.,t));
    center += sin(3.14159265*t) * flight.zw;
    pos = center + (corner-.5) * source.zw / grid * mix(1.,.80,smoothstep(0.,.25,t));
    uv = tile.xy + (corner-.5)/grid;
  } else {
    vec4 rect = pass == 0 ? target : source;
    pos = rect.xy + corner * rect.zw;
  }
  gl_Position = vec4((pos/viewport*2.-1.)*vec2(1.,-1.),0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
flat in float travel, onBorder;
uniform sampler2D material;
uniform vec4 target, fill, stroke;
uniform float progress, radius, border, anchor, surfaceStart, blendStart;
uniform int edge, pass;
out vec4 outColor;
vec3 linearRgb(vec3 c) { return mix(c/12.92, pow((c+.055)/1.055,vec3(2.4)), step(vec3(.04045),c)); }
vec3 srgb(vec3 c) { return mix(12.92*c, 1.055*pow(c,vec3(1./2.4))-.055, step(vec3(.0031308),c)); }
void main() {
  if (pass == 0) {
    vec2 local = (uv-.5)*target.zw;
    vec2 q = abs(local)-target.zw*.5+radius;
    float sdf = min(max(q.x,q.y),0.)+length(max(q,0.))-radius;
    float aa = max(fwidth(sdf),.001);
    float mask = 1.-smoothstep(-aa*.5,aa*.5,sdf);
    float along = (edge==0 || edge==2) ? uv.x : uv.y;
    float inward = edge==0 ? uv.y : edge==1 ? 1.-uv.x : edge==2 ? 1.-uv.y : uv.x;
    float distanceFromArrival = inward*.69 + abs(along-anchor)*.31;
    float growth = clamp((progress-surfaceStart)/max(.0001,.89*(1.-surfaceStart)),0.,1.);
    float softness = max(fwidth(distanceFromArrival)*1.5,.006);
    mask *= 1.-smoothstep(growth-softness,growth+softness,distanceFromArrival);
    if (progress>=1.) mask = 1.-smoothstep(-aa*.5,aa*.5,sdf);
    vec4 panel = fill;
    if (border>0.) {
      float a = stroke.a*smoothstep(-border-aa*.5,-border+aa*.5,sdf);
      panel.a = a + fill.a*(1.-a);
      panel.rgb = (stroke.rgb*a + fill.rgb*fill.a*(1.-a))/max(panel.a,.00001);
    }
    outColor = vec4(panel.rgb*panel.a,panel.a)*mask;
  } else {
    vec4 sampleColor = texture(material,uv); // straight-alpha source
    vec4 dest = mix(fill,stroke,onBorder);
    float blend = pass==2 ? 0. : smoothstep(min(blendStart,.9999),1.,travel);
    vec3 rgb = srgb(mix(linearRgb(sampleColor.rgb),linearRgb(dest.rgb),blend));
    float alpha = sampleColor.a * mix(1.,dest.a,blend);
    // Hold landed grains until the growing surface actually supports them.
    if (pass==1) alpha *= 1.-smoothstep(min(max(surfaceStart,.78),.9999),1.,progress)*smoothstep(.86,1.,travel);
    outColor = vec4(rgb*alpha,alpha);
  }
}`;

export function createParticlePainter(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false,
    preserveDrawingBuffer: true, premultipliedAlpha: true });
  if (!gl) throw Error('WebGL2 particle renderer unavailable');
  const program = gl.createProgram();
  const buffer = gl.createBuffer(), vao = gl.createVertexArray(), tex = gl.createTexture();
  const shaders: WebGLShader[] = [];
  let destroyed = false, count = 0;
  let surfaceStart = 0;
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
    for (const name of ['pass','viewport','grid','source','target','progress','material','fill','stroke','radius','border','anchor','surfaceStart','blendStart','edge']) {
      uniforms.set(name, gl.getUniformLocation(program, name));
    }
    gl.useProgram(program); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i=0; i<3; i++) {
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, i===2?1:4, gl.FLOAT, false, 36, i*16); gl.vertexAttribDivisor(i,1);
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
      gl.uniform1i(uniform('edge'),data.edge); gl.uniform1f(uniform('anchor'),data.anchor);
      gl.uniform1f(uniform('border'),data.border); gl.uniform1f(uniform('radius'),data.radius);
      surfaceStart = recipe.surface.start;
      gl.uniform1f(uniform('surfaceStart'),surfaceStart); gl.uniform1f(uniform('blendStart'),recipe.color.blendStart);
      if (gl.getError() !== gl.NO_ERROR) throw Error('Particle upload failed');
      count = data.cols*data.rows;
      canvas.dataset.particleCount = String(count);
    },
    draw(progress: number) {
      if (!count || destroyed || gl.isContextLost()) throw Error('Particle painter unavailable');
      if (!Number.isFinite(progress)) throw Error('Invalid particle progress');
      const p = Math.min(1,Math.max(0,progress));
      gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(uniform('progress'),p);
      if (p>surfaceStart || p===1) {
        gl.uniform1i(uniform('pass'),0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,1);
      }
      if (p<1) {
        gl.uniform1i(uniform('pass'),p===0?2:1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,p===0?1:count);
      }
      gl.flush();
    },
    destroy,
  };
}
