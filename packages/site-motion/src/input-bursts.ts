import { defineDissolveMotion } from '@gpu-ui/motion-ir';
import { MotionRuntime } from '@gpu-ui/motion-runtime';
import { UINode } from '@gpu-ui/scene';

/** One context and clock service all overlapping edits on this field. */
export function createInputBursts(input: HTMLElement, box: DOMRect, dpr: number, done: () => void) {
  const view = input.ownerDocument.defaultView!;
  const pad = 55;
  const left = Math.floor((box.left-pad)*dpr)/dpr, top = Math.floor((box.top-pad)*dpr)/dpr;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((box.width+2*pad)*dpr); canvas.height = Math.ceil((box.height+2*pad)*dpr);
  canvas.style.cssText = `position:fixed;pointer-events:none;z-index:9999;left:${left}px;top:${top}px;width:${canvas.width/dpr}px;height:${canvas.height/dpr}px`;
  canvas.dataset.siteMotion='input-glyph-burst'; canvas.inert=true;canvas.setAttribute('aria-hidden','true');
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false});
  if(!gl) throw Error('WebGL2 unavailable');
  const program=gl.createProgram()!;
  const vertex=`#version 300 es
  layout(location=0) in vec4 flight;
  layout(location=1) in vec4 ink;
  uniform vec2 size; uniform float progress; out vec4 color;
  void main(){float t=progress*(2.-progress);vec2 xy=flight.xy+round(flight.zw*t)+.5;
    gl_Position=vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);gl_PointSize=1.;
    color=vec4(ink.rgb,ink.a*(1.-smoothstep(.32,1.,progress)));}`;
  try {
    for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,'#version 300 es\nprecision mediump float; in vec4 color; out vec4 result; void main(){result=vec4(color.rgb*color.a,color.a);}']] as const){
      const shader=gl.createShader(type)!;gl.shaderSource(shader,code);gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Burst program unavailable');
    gl.useProgram(program);gl.uniform2f(gl.getUniformLocation(program,'size'),canvas.width,canvas.height);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);
  } catch(e){gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();throw e;}
  const uniform=gl.getUniformLocation(program,'progress');
  const root=new UINode({id:'ink',type:'rect'}),runtime=new MotionRuntime(root);
  const clock=runtime.play(defineDissolveMotion('ink',370),{autoplay:false});
  const groups: {start:number; buffer:WebGLBuffer; count:number}[]=[];
  let raf=0,disposed=false;
  const caret=input.style.getPropertyValue('caret-color'), priority=input.style.getPropertyPriority('caret-color');
  function stop(){
    if(disposed)return;disposed=true;view.cancelAnimationFrame(raf);
    for(const g of groups)gl!.deleteBuffer(g.buffer);groups.length=0;
    canvas.removeEventListener('webglcontextlost',stop);canvas.remove();runtime.dispose();root.destroy();gl!.deleteProgram(program);gl!.getExtension('WEBGL_lose_context')?.loseContext();
    if(caret)input.style.setProperty('caret-color',caret,priority);else input.style.removeProperty('caret-color');done();
  }
  function paint(now:number){
    if(disposed)return;gl!.clear(gl!.COLOR_BUFFER_BIT);
    while(groups.length && now-groups[0].start>=370)gl!.deleteBuffer(groups.shift()!.buffer);
    if(!groups.length||!input.isConnected){stop();return;}
    for(const group of groups){
      clock.seek(Math.max(0,(now-group.start)/370));gl!.uniform1f(uniform,root.effectDissolve);
      gl!.bindBuffer(gl!.ARRAY_BUFFER,group.buffer);gl!.vertexAttribPointer(0,4,gl!.FLOAT,false,32,0);gl!.vertexAttribPointer(1,4,gl!.FLOAT,false,32,16);
      gl!.drawArrays(gl!.POINTS,0,group.count);
    }
    canvas.dataset.activeBursts=String(groups.length);raf=view.requestAnimationFrame(paint);
  }
  canvas.addEventListener('webglcontextlost',stop);
  return {stop,add(glyph:HTMLCanvasElement,x:number,y:number,cx:number,cy:number){
    const pixels=glyph.getContext('2d')!.getImageData(0,0,glyph.width,glyph.height).data,points:number[]=[];
    const stride=Math.max(1,Math.ceil(glyph.width*glyph.height/65000));
    for(let i=0;i<pixels.length;i+=4*stride){if(pixels[i+3]<12)continue;
      const px=(i/4)%glyph.width,py=Math.floor(i/4/glyph.width);
      const angle=Math.atan2(py-cy,px-cx)+(Math.random()-.5)*.55,dist=(15+Math.random()*25)*dpr;
      points.push(Math.round((x-left)*dpr)+px,Math.round((y-top)*dpr)+py,Math.cos(angle)*dist,Math.sin(angle)*dist,pixels[i]/255,pixels[i+1]/255,pixels[i+2]/255,pixels[i+3]/255);
    }
    const buffer=gl.createBuffer();if(!buffer){stop();return;}
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STATIC_DRAW);
    if(groups.length>=16)gl.deleteBuffer(groups.shift()!.buffer);
    groups.push({start:performance.now(),buffer,count:points.length/8});
    if(!canvas.isConnected){input.ownerDocument.body.append(canvas);input.style.setProperty('caret-color','transparent','important');}
    view.cancelAnimationFrame(raf);paint(performance.now());
  }};
}
