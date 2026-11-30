import { describe, expect, it } from 'vitest';
import { evaluateEasing, interpolateColor, interpolateNumber, parallel, sequence, tween } from './index';
import type { EasingSpec } from '@gpu-ui/motion-ir';
const target = { type: 'componentId' as const, value: 'box' };
const make = (id: string, duration = 100) => tween({ id, target, property: 'transform.x', from: 0, to: 100, duration });

describe('easing mathematics', () => {
  it('evaluates presets and preserves exact/clamped endpoints', () => {
    for (const spec of [{ type: 'linear' }, ...['easeIn','easeOut','easeInOut'].map(name => ({type:'preset',name})), {type:'steps',count:4,position:'start'}, {type:'spring',stiffness:100,damping:0,mass:1}] as EasingSpec[]) {
      expect(evaluateEasing(spec, 0, 1000)).toBe(0); expect(evaluateEasing(spec, 1, 1000)).toBe(1);
      expect(evaluateEasing(spec, -1, 1000)).toBe(0); expect(evaluateEasing(spec, 2, 1000)).toBe(1);
    }
    expect(evaluateEasing({type:'preset',name:'easeIn'}, .25, 100)).toBe(.0625);
    expect(evaluateEasing({type:'preset',name:'easeOut'}, .25, 100)).toBe(.4375);
    expect(evaluateEasing({type:'preset',name:'easeInOut'}, .75, 100)).toBe(.875);
    expect(() => evaluateEasing({type:'linear'}, NaN, 1)).toThrow();
    expect(() => evaluateEasing({type:'linear'}, .5, -1)).toThrow();
  });
  it('inverts cubic x, including degenerate derivatives and y overshoot', () => {
    for (const p of [.001,.1,.5,.99]) {
      expect(evaluateEasing({type:'cubicBezier',x1:0,y1:0,x2:0,y2:0},p,100)).toBeCloseTo(p, 12);
      expect(evaluateEasing({type:'cubicBezier',x1:0,y1:1/3,x2:0,y2:2/3},p,100)).toBeCloseTo(Math.cbrt(p), 12);
    }
    expect(evaluateEasing({type:'cubicBezier',x1:.2,y1:3,x2:.8,y2:3},.5,100)).toBeGreaterThan(1);
  });
  it('uses step start/end jumps without losing exact endpoints', () => {
    expect(evaluateEasing({type:'steps',count:4,position:'start'}, .01,100)).toBe(.25);
    expect(evaluateEasing({type:'steps',count:4,position:'end'}, .249,100)).toBe(0);
    expect(evaluateEasing({type:'steps',count:4,position:'end'}, .25,100)).toBe(.25);
    expect(evaluateEasing({type:'steps',count:4,position:'start'}, .25,100)).toBe(.5);
  });
  it.each([0, 5, 20, 40])('matches independent RK4 physical integration damping=%s', damping => {
    const stiffness=100, mass=1, initialVelocity=2, time=.37;
    const spec: EasingSpec={type:'spring',stiffness,damping,mass,initialVelocity};
    let x=0,v=initialVelocity; const dt=time/4000;
    const acceleration=(a:number,b:number)=>(stiffness*(1-a)-damping*b)/mass;
    for(let i=0;i<4000;i++) {
      const a1=acceleration(x,v), x2=x+v*dt/2,v2=v+a1*dt/2;
      const a2=acceleration(x2,v2),x3=x+v2*dt/2,v3=v+a2*dt/2;
      const a3=acceleration(x3,v3),x4=x+v3*dt,v4=v+a3*dt;
      const a4=acceleration(x4,v4);
      x+=dt/6*(v+2*v2+2*v3+v4); v+=dt/6*(a1+2*a2+2*a3+a4);
    }
    expect(evaluateEasing(spec,time,1000)).toBeCloseTo(x,10);
    expect(evaluateEasing(spec,.74,500)).toBeCloseTo(x,10);
    evaluateEasing(spec,.1,1000); evaluateEasing(spec,.8,1000);
    expect(evaluateEasing(spec,time,1000)).toBeCloseTo(x,10);
  });
  it('is finite at physical range extremes and permits spring overshoot', () => {
    for(const stiffness of [.001,10000]) for(const damping of [0,1000]) for(const mass of [.001,1000]) {
      expect(Number.isFinite(evaluateEasing({type:'spring',stiffness,damping,mass,initialVelocity:1000},.99,5000))).toBe(true);
    }
    expect(evaluateEasing({type:'spring',stiffness:100,damping:0,mass:1},.3,1000)).toBeGreaterThan(1);
  });
  it('interpolates numbers without suppressing overshoot and RGB by channel', () => {
    expect(interpolateNumber(10,20,1.5)).toBe(25);
    expect(interpolateNumber(999999.9,.000001,1)).toBe(.000001);
    expect(interpolateColor(0xff0000,0x0000ff,.5)).toBe(0x800080);
    expect(interpolateColor(0,0xffffff,2)).toBe(0xffffff);
    expect(() => interpolateColor(-1,0,.5)).toThrow();
  });
});

describe('authoring and normalized flat composition', () => {
  it('creates validated 1.1 tweens and clones input easing/selector', () => {
    const easing: EasingSpec={type:'steps',count:3,position:'end'};
    const selector={...target};
    const doc=tween({id:'a',target:selector,property:'opacity',from:0,to:1,duration:10,easing});
    easing.count=4; selector.value='changed';
    expect(doc.schemaVersion).toBe('1.1'); expect(doc.defaults.easing).toMatchObject({count:3});
    expect(doc.targets[0].selector.value).toBe('box');
    expect(() => tween({id:'a',target,property:'opacity',from:0,to:2,duration:10})).toThrow();
  });
  it('flattens sequence and parallel with isolated IDs and correct local easing', () => {
    const a=make('a',100),b=make('a',300); b.defaults.easing={type:'preset',name:'easeIn'};
    const seq=sequence([a,b],{id:'seq'}), par=parallel([a,b],{id:'par'});
    expect(seq.defaults.duration).toBe(400);
    expect(seq.timeline.map(t=>t.keyframes.map(f=>f.at))).toEqual([[0,.25],[.25,1]]);
    expect(par.defaults.duration).toBe(300);
    expect(par.timeline.map(t=>t.keyframes.map(f=>f.at))).toEqual([[0,1/3],[0,1]]);
    expect(seq.timeline[1].keyframes[0].easing).toEqual(b.defaults.easing);
    expect(new Set(seq.targets.map(t=>t.id)).size).toBe(2);
    expect(new Set(seq.timeline.map(t=>t.id)).size).toBe(2);
    seq.targets[0].selector.value='mutated'; seq.timeline[0].keyframes[0].value=99;
    expect(a.targets[0].selector.value).toBe('box'); expect(a.timeline[0].keyframes[0].value).toBe(0);
  });
  it('supports nested composition preserving sparse activity bounds', () => {
    const doc=sequence([make('a',100),parallel([make('b',100),make('c',200)],{id:'p'})],{id:'s'});
    expect(doc.defaults.duration).toBe(300);
    expect(doc.timeline.map(t=>t.keyframes.map(f=>f.at))).toEqual([[0,1/3],[1/3,2/3],[1/3,1]]);
  });
  it('preserves spring physical duration after parallel and sequence flattening', () => {
    const spring: EasingSpec={type:'spring',stiffness:100,damping:5,mass:1};
    const short=make('short',100); short.defaults.easing=spring;
    for(const doc of [parallel([short,make('long',400)],{id:'p'}),sequence([make('prefix',200),short],{id:'s'})]) {
      const track=doc.timeline.find(t=>t.keyframes[0].easing?.type==='spring')!;
      const [start,end]=track.keyframes;
      const actualDuration=(end.at-start.at)*doc.defaults.duration;
      expect(actualDuration).toBeCloseTo(100,12);
      expect(evaluateEasing(start.easing!,.5,actualDuration)).toBeCloseTo(evaluateEasing(spring,.5,100),12);
    }
  });
  it('rejects excessive inputs before reading or cloning any document', () => {
    const documents=new Array<ReturnType<typeof make>>(101);
    Object.defineProperty(documents,0,{get(){throw new Error('must not traverse');}});
    expect(()=>parallel(documents,{id:'large'})).toThrow(/at most 100 documents/);
    expect(()=>sequence(documents,{id:'large'})).toThrow(/at most 100 documents/);
  });
  it('enforces duration and budgets and defines empty/zero behavior', () => {
    expect(sequence([],{id:'empty'}).defaults.duration).toBe(0);
    expect(parallel([],{id:'empty'}).timeline).toEqual([]);
    expect(sequence([make('a',0)],{id:'zero'}).timeline[0].keyframes.map(f=>f.at)).toEqual([0,1]);
    expect(() => sequence([make('a',0),make('b')],{id:'bad'})).toThrow(/instantaneous/);
    expect(() => sequence([make('a',3000),make('b',3000)],{id:'bad'})).toThrow(/5000/);
    expect(() => parallel(Array.from({length:101},()=>make('a')),{id:'bad'})).toThrow();
  });
});
