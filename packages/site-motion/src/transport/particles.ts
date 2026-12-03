import { sampleEndpoints } from './particles-geometry';
import type { ResolvedRecipe } from './transition-recipe';

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 endpoints;
layout(location=1) in vec4 flight;
layout(location=2) in vec4 grain;
uniform vec2 viewport;
uniform vec4 source,target;
uniform float progress;
uniform highp int pass;
out vec2 uv;
flat out vec4 sampleUV, particle;
flat out float travel;
void main(){
  uv=vec2(gl_VertexID & 1, gl_VertexID >> 1);
  sampleUV=endpoints; particle=grain;
  travel=smoothstep(flight.x,flight.y,progress);
  vec2 pos;
  if(pass==2){
    vec2 a=source.xy+endpoints.xy*source.zw, b=target.xy+endpoints.zw*target.zw;
    vec2 center=mix(a,b,travel)+sin(3.14159265*travel)*flight.zw;
    pos=center+(uv-.5)*grain.y;
  } else {vec4 box=pass==0?source:target;pos=box.xy+uv*box.zw;}
  gl_Position=vec4((pos/viewport*2.-1.)*vec2(1.,-1.),0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in vec4 sampleUV, particle;
flat in float travel;
uniform sampler2D sourceMap,targetMap,arrivalMap;
uniform vec4 fill,stroke,target;
uniform float progress,blendStart,radius,border,contentStart;
uniform highp int pass;
out vec4 color;
float noise(vec2 p){return fract(sin(dot(p,vec2(17.127,83.311)))*4385.73);}
void main(){
  vec4 c;
  if(pass==0){
    c=texture(sourceMap,uv);
    float delay=.12*noise(floor(uv*vec2(textureSize(sourceMap,0))*.5));
    c.a*=1.-smoothstep(delay,delay+.17,progress);
  }else if(pass==1){
    vec4 sampleColor=texture(targetMap,uv);
    vec2 q=abs((uv-.5)*target.zw)-target.zw*.5+radius;
    float d=min(max(q.x,q.y),0.)+length(max(q,0.))-radius;
    float aa=max(fwidth(d),.001);
    vec4 base=mix(fill,stroke,border>0.?smoothstep(-border-aa,-border+aa,d)*stroke.a:0.);
    base.a*=1.-smoothstep(-aa*.5,aa*.5,d);
    // Native text takes ownership as its real DOM group becomes visible.
    c=sampleColor;
    float arrival=texture(arrivalMap,uv).r;
    float onset=arrival+.065*noise(floor(uv*target.zw));
    c.a*=smoothstep(onset,min(1.,onset+.19),progress);
  }else{
    vec4 a=texture(sourceMap,sampleUV.xy), b=texture(targetMap,sampleUV.zw);
    float mixColor=smoothstep(min(blendStart,.999),1.,travel);
    c=particle.x<.5?vec4(sqrt(mix(a.rgb*a.rgb,b.rgb*b.rgb,mixColor)),mix(a.a,b.a,mixColor)):(particle.x<1.5?a:b);
    float visibility=smoothstep(0.,.14,travel)*(1.-smoothstep(particle.x==1.?.42:.70,1.,travel));
    c.a*=visibility*particle.w;
  }
  color=vec4(c.rgb*c.a,c.a);
}`;

/** Small continuous arrival-time field. Each texel can be influenced by many nearby landings. */
function arrivalField(data: Float32Array, width: number, height: number, start: number) {
  const grid = new Uint8Array(width * height);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    let earliest = 1;
    for (let i=0; i<data.length; i+=12) {
      if (data[i+8] === 1) continue;
      const dx=(x+.5)/width-data[i+2], dy=(y+.5)/height-data[i+3];
      const arrival = data[i+5]*.72 + 1.5*Math.sqrt(dx*dx+dy*dy);
      earliest = Math.min(earliest,arrival);
    }
    grid[y*width+x]=Math.round(255*Math.min(.74, start*.52+earliest*.63));
  }
  return grid;
}

export function createParticlePainter(canvas: HTMLCanvasElement) {
  const gl=canvas.getContext('webgl2',{alpha:true,depth:false,stencil:false,antialias:false,preserveDrawingBuffer:true,premultipliedAlpha:true});
  if (!gl) throw Error('WebGL2 unavailable');
  const program=gl.createProgram()!, buffer=gl.createBuffer(), vao=gl.createVertexArray();
  const shaders:WebGLShader[]=[], textures=[gl.createTexture(),gl.createTexture(),gl.createTexture()];
  let count=0, dead=false;
  function destroy(){
    if(dead||!gl)return; dead=true;
    textures.forEach(t=>gl.deleteTexture(t)); shaders.forEach(s=>gl.deleteShader(s));
    gl.deleteProgram(program);gl.deleteBuffer(buffer);gl.deleteVertexArray(vao);gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  const locations=new Map<string,WebGLUniformLocation|null>();
  const u=(name:string)=>locations.get(name)??null;
  try {
    if(!program||!buffer||!vao||textures.some(t=>!t))throw Error('Particle resources unavailable');
    for(const [kind,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
      const shader=gl.createShader(kind)!; shaders.push(shader);gl.shaderSource(shader,code);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)??'Shader compilation failed');
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Particle program failed to link');
    gl.useProgram(program);gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const name of ['viewport','source','target','fill','stroke','radius','border','progress','blendStart','contentStart','pass','sourceMap','targetMap','arrivalMap']) locations.set(name,gl.getUniformLocation(program,name));
    for(let i=0;i<3;i++){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,i*16);gl.vertexAttribDivisor(i,1);
      gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.uniform1i(u(['sourceMap','targetMap','arrivalMap'][i]),i);
    }
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
  } catch(error){destroy();throw error;}
  return { destroy,
    prepare(source:HTMLElement,target:HTMLElement,recipe:ResolvedRecipe,pixelLocal=false){
      const view=canvas.getBoundingClientRect();if(!view.width||!view.height)throw Error('Empty particle viewport');
      const ratio=Math.min(devicePixelRatio||1,2,4096/view.width,4096/view.height,Math.sqrt(4_000_000/(view.width*view.height)));
      const data=sampleEndpoints(source,target,recipe,ratio,view);
      if (pixelLocal) {
        for (let i=0; i<data.instances.length; i+=12) {
          const arcLength = Math.hypot(data.instances[i+6], data.instances[i+7]);
          const divisor = Math.max(1, arcLength);
          data.instances[i+6] /= divisor;
          data.instances[i+7] /= divisor;
          data.instances[i+9] = 1;
        }
      }
      canvas.width=Math.max(1,Math.round(view.width*ratio));canvas.height=Math.max(1,Math.round(view.height*ratio));
      gl.viewport(0,0,canvas.width,canvas.height);
      [data.canvas,data.targetCanvas].forEach((bitmap,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);});
      gl.activeTexture(gl.TEXTURE2);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,48,32,0,gl.RED,gl.UNSIGNED_BYTE,arrivalField(data.instances,48,32,recipe.surface.start));
      gl.bufferData(gl.ARRAY_BUFFER,data.instances,gl.STATIC_DRAW);
      gl.uniform2f(u('viewport'),view.width,view.height);gl.uniform4fv(u('source'),data.source);gl.uniform4fv(u('target'),data.target);
      gl.uniform4fv(u('fill'),data.fill);gl.uniform4fv(u('stroke'),data.stroke);gl.uniform1f(u('radius'),data.radius);gl.uniform1f(u('border'),data.border);
      gl.uniform1f(u('blendStart'),recipe.color.blendStart);gl.uniform1f(u('contentStart'),recipe.content.start);
      if(gl.getError()!==gl.NO_ERROR)throw Error('Material upload failed');
      count=data.count;Object.assign(canvas.dataset,{particleCount:String(count),matched:String(data.matched),births:String(data.births),deaths:String(data.deaths)});
    },
    draw(progress:number, nativeTarget=false, keepTrigger=false){
      if(dead||gl.isContextLost()||!count)throw Error('Particle material unavailable');
      gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform1f(u('progress'),progress);
      for(const pass of (keepTrigger ? (nativeTarget ? [2] : [1,2]) : nativeTarget ? [0,2] : [1,0,2])){
        gl.uniform1i(u('pass'),pass);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,pass===2?count:1);
      }
      gl.flush();
    },
  };
}
