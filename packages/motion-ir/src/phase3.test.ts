import { describe, expect, it } from 'vitest';
import schema from '../../../specs/motion-ir.schema.json';
import { defineDissolveMotion, defineMotion, validateMotionDocument, type EasingSpec, type MotionDocument } from './index';
const base: MotionDocument={schemaVersion:'1.1',id:'a',name:'a',metadata:{},defaults:{duration:100,easing:{type:'linear'}},targets:[{id:'t',selector:{type:'role',value:'box'}}],timeline:[{id:'x',targetId:'t',property:'transform.x',keyframes:[{at:0,value:0},{at:1,value:1}]}]};
const easings: EasingSpec[]=[{type:'cubicBezier',x1:0,y1:-10,x2:1,y2:10},{type:'spring',stiffness:100,damping:10,mass:1,initialVelocity:0},{type:'steps',count:4,position:'start'}];
// Exercise the published schema without adding a validator dependency. This interpreter covers
// every keyword used by this schema (relational budgets remain the TS validator's responsibility).
type Schema = Record<string, any>;
function matches(rule: Schema, value: unknown): boolean {
  if (rule.$ref) return matches(rule.$ref.split('/').slice(1).reduce((node: Schema,key: string)=>node[key],schema),value);
  if (rule.allOf && !rule.allOf.every((r: Schema)=>matches(r,value))) return false;
  if (rule.oneOf && rule.oneOf.filter((r: Schema)=>matches(r,value)).length!==1) return false;
  if (rule.if && matches(rule.if,value) && rule.then && !matches(rule.then,value)) return false;
  if ('const' in rule && value!==rule.const) return false;
  if (rule.enum && !rule.enum.includes(value)) return false;
  if (rule.type==='object' && (typeof value!=='object'||value===null||Array.isArray(value))) return false;
  if (rule.type==='array' && !Array.isArray(value)) return false;
  if (rule.type==='number' && (typeof value!=='number'||!Number.isFinite(value))) return false;
  if (rule.type==='integer' && !Number.isInteger(value)) return false;
  if (rule.type==='string' && typeof value!=='string') return false;
  if (typeof value==='number' && ((rule.minimum!==undefined&&value<rule.minimum)||(rule.maximum!==undefined&&value>rule.maximum))) return false;
  if (typeof value==='string' && ((rule.minLength!==undefined&&value.length<rule.minLength)||(rule.maxLength!==undefined&&value.length>rule.maxLength)||(rule.pattern&&!new RegExp(rule.pattern).test(value)))) return false;
  if (Array.isArray(value)) {
    if ((rule.minItems!==undefined&&value.length<rule.minItems)||(rule.maxItems!==undefined&&value.length>rule.maxItems)) return false;
    if (rule.items && !value.every(v=>matches(rule.items,v))) return false;
  } else if (typeof value==='object'&&value!==null) {
    const object=value as Record<string,unknown>;
    if (rule.required?.some((key:string)=>!(key in object))) return false;
    if (rule.additionalProperties===false && Object.keys(object).some(key=>!rule.properties?.[key])) return false;
    if (rule.properties && !Object.entries(rule.properties).every(([key,r])=>!(key in object)||matches(r as Schema,object[key]))) return false;
  }
  return true;
}
describe('1.1 strict versioned easing contract',()=>{
  it.each(easings)('accepts 1.1 and rejects 1.0 defaults and keyframe easing %j',easing=>{
    const defaults=()=>({...base,defaults:{...base.defaults,easing}});
    expect(validateMotionDocument(defaults()).valid).toBe(true);
    expect(matches(schema,defaults())).toBe(true);
    expect(matches(schema,{...defaults(),schemaVersion:'1.0'})).toBe(false);
    expect(validateMotionDocument({...defaults(),schemaVersion:'1.0'}).valid).toBe(false);
    const frames={...base,timeline:[{...base.timeline[0],keyframes:[{at:0,value:0,easing},{at:1,value:1}]}]};
    expect(validateMotionDocument(frames).valid).toBe(true);
    expect(matches(schema,frames)).toBe(true);
    expect(matches(schema,{...frames,schemaVersion:'1.0'})).toBe(false);
    expect(validateMotionDocument({...frames,schemaVersion:'1.0'}).valid).toBe(false);
  });
  it.each([
    {type:'cubicBezier',x1:-.01,y1:0,x2:1,y2:1}, {type:'cubicBezier',x1:0,y1:-10.1,x2:1,y2:1},
    {type:'cubicBezier',x1:0,y1:0,x2:1,y2:11}, {type:'cubicBezier',x1:0,y1:0,x2:1},
    {type:'spring',stiffness:0,damping:1,mass:1}, {type:'spring',stiffness:1,damping:-1,mass:1},
    {type:'spring',stiffness:1,damping:1,mass:0}, {type:'spring',stiffness:10001,damping:1,mass:1},
    {type:'spring',stiffness:1,damping:1001,mass:1}, {type:'spring',stiffness:1,damping:1,mass:1001},
    {type:'spring',stiffness:1,damping:1,mass:1,initialVelocity:1001},
    {type:'steps',count:1.5,position:'end'}, {type:'steps',count:0,position:'end'},
    {type:'steps',count:1001,position:'end'}, {type:'steps',count:1,position:'middle'},
    {type:'steps',count:1,position:'end',extra:true},
  ])('rejects malformed easing %j',easing=>{
    const doc={...base,defaults:{duration:100,easing}};
    expect(validateMotionDocument(doc).valid).toBe(false);
    expect(matches(schema,doc)).toBe(false);
  });
  it('keeps 1.0 linear/presets and unknown-key rejection',()=>{
    expect(defineMotion({...base,schemaVersion:'1.0'}).schemaVersion).toBe('1.0');
    for(const version of ['1.0','1.1']) expect(validateMotionDocument({...base,schemaVersion:version,repeat:1}).valid).toBe(false);
  });
  it('publishes exact matching physical limits and dual-version schema guard',()=>{
    expect(schema.properties.schemaVersion.enum).toEqual(['1.0','1.1','1.2']);
    expect(schema.allOf[0].if.properties.schemaVersion.const).toBe('1.0');
    const spring=schema.$defs.easing.oneOf.find(x=>x.properties?.type.const==='spring');
    expect(spring).toMatchObject({properties:{stiffness:{minimum:.001,maximum:10000},damping:{minimum:0,maximum:1000},mass:{minimum:.001,maximum:1000},initialVelocity:{minimum:-1000,maximum:1000}}});
  });
});


describe('1.2 single-element dissolve', () => {
  it('generates one target and keeps schema and validator in agreement', () => {
    const doc = defineDissolveMotion('card');
    expect(doc.targets).toEqual([{ id: 'subject', selector: { type: 'componentId', value: 'card' } }]);
    expect(doc.timeline).toHaveLength(1);
    expect(doc.defaults.duration).toBe(700);
    const track = doc.timeline[0];
    for (const [input, valid] of [
      [doc, true], [{ ...doc, schemaVersion: '1.1' }, false], [{ ...doc, schemaVersion: '1.0' }, false],
      [{ ...doc, defaults: { ...doc.defaults, easing: easings[0] } }, true],
      [{ ...doc, effects: [] }, false], [{ ...doc, timeline: [{ ...track, seed: 1 }] }, false],
      [{ ...doc, timeline: [{ ...track, property: 'effect.custom' }] }, false],
      ...[-0.01, 1.01].map(value => [{ ...doc, timeline: [{ ...track, keyframes: [{ at: 0, value }, track.keyframes[1]] }] }, false]),
    ] as const) {
      expect(matches(schema, input)).toBe(valid);
      expect(validateMotionDocument(input).valid).toBe(valid);
    }
    expect(() => defineDissolveMotion(' ')).toThrow();
    expect(() => defineDissolveMotion('card', 5001)).toThrow();
  });
});
