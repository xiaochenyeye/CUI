import { MOTION_IR_LIMITS, validateMotionDocument } from '@gpu-ui/motion-ir';
import type { EasingSpec, MotionDocument, MotionProperty } from '@gpu-ui/motion-ir';
import type { RendererCapabilities, RendererFeatureCapabilities } from '@gpu-ui/renderer-core';

export interface MotionCapabilities {
  readonly schemaVersions: readonly MotionDocument['schemaVersion'][];
  readonly properties: readonly MotionProperty[];
  readonly easings: readonly string[];
  readonly composites: readonly ('replace'|'add'|'multiply')[];
  readonly limits: Readonly<{ maxDuration:number; maxTracks:number; maxKeyframes:number; maxBytes:number }>;
  readonly render: Readonly<{ backend:string; renderer?: Readonly<{name:string;version:string}> }>;
  readonly rendererFeatures: Readonly<RendererFeatureCapabilities>;
}
export type CapabilityIssue = Readonly<{code:string; path:string; message:string}>;
export interface CapabilityReport {
  readonly compatible:boolean; readonly issues:readonly CapabilityIssue[];
  readonly effectiveLimits:MotionCapabilities['limits']; readonly render:MotionCapabilities['render'];
  /** Selector syntax/allowlist checked; live Scene existence and uniqueness remain MotionRuntime responsibility. */
  readonly targetBinding:'deferred-to-runtime';
  readonly targetSelectors:readonly Readonly<{type:string;value:string}>[];
}
export type CapabilityRestrictions = Partial<Pick<MotionCapabilities,'schemaVersions'|'properties'|'easings'|'composites'>> & {
  limits?:Partial<MotionCapabilities['limits']>; rendererFeatures?:Partial<Record<keyof RendererFeatureCapabilities, boolean>>;
};
const BASE_PROPERTIES: MotionProperty[]=['transform.x','transform.y','transform.scaleX','transform.scaleY','transform.rotation','bounds.width','bounds.height','opacity','radius','fill.color','effect.dissolve'];
const BASE_EASINGS=['linear','preset:easeIn','preset:easeOut','preset:easeInOut','cubicBezier','spring','steps'];
const BASE_COMPOSITES=['replace','add','multiply'] as const;
const issue=(code:string,path:string,message:string):CapabilityIssue=>Object.freeze({code,path,message});

/** Immutable intersection of validator/runtime features, explicit renderer observations, and app restrictions. */
type MotionRendererReport = RendererCapabilities & {
  /** A renderer explicitly advertising the normalized particle-dissolve binding. */
  readonly capabilities?: RendererFeatureCapabilities & { readonly dissolve?: boolean | 'unknown' };
};
export function createMotionCapabilities(renderer?:MotionRendererReport, restrictions:CapabilityRestrictions={}):MotionCapabilities {
  const featureKeys: (keyof RendererFeatureCapabilities)[]=['webgl','webgpu','graphics','transforms','opacity','shaders','filters','clipping','text','images','morph'];
  const observedMutable:Partial<Record<keyof RendererFeatureCapabilities, boolean|'unknown'>>={};
  for(const key of featureKeys) observedMutable[key]=restrictions.rendererFeatures?.[key]===false ? false : renderer?.capabilities?.[key] ?? 'unknown';
  const observed=observedMutable as RendererFeatureCapabilities;
  const intersect=<T extends string>(base:readonly T[],requested?:readonly T[])=>Object.freeze(requested?base.filter(value=>requested.includes(value)):[...base]);
  for (const value of Object.values(restrictions.limits ?? {})) {
    if (!Number.isFinite(value) || value < 0) throw new RangeError('Capability limits must be finite and non-negative');
  }
  const limits=Object.freeze({
    maxDuration:Math.max(0,Math.min(MOTION_IR_LIMITS.maxDuration,restrictions.limits?.maxDuration??MOTION_IR_LIMITS.maxDuration)),
    maxTracks:Math.max(0,Math.min(MOTION_IR_LIMITS.maxTracks,restrictions.limits?.maxTracks??MOTION_IR_LIMITS.maxTracks)),
    maxKeyframes:Math.max(0,Math.min(MOTION_IR_LIMITS.maxTotalKeyframes,restrictions.limits?.maxKeyframes??MOTION_IR_LIMITS.maxTotalKeyframes)),
    maxBytes:Math.max(0,Math.min(MOTION_IR_LIMITS.maxDocumentBytes,restrictions.limits?.maxBytes??MOTION_IR_LIMITS.maxDocumentBytes)),
  });
  const properties = renderer && renderer.capabilities?.dissolve !== true
    ? BASE_PROPERTIES.filter(property => property !== 'effect.dissolve') : BASE_PROPERTIES;
  return Object.freeze({schemaVersions:intersect(['1.0','1.1','1.2'],restrictions.schemaVersions),properties:intersect(properties,restrictions.properties),
    easings:intersect(BASE_EASINGS,restrictions.easings),composites:intersect(BASE_COMPOSITES,restrictions.composites),limits,
    render:Object.freeze({backend:renderer?.backend??'unknown',...(renderer?.renderer?{renderer:Object.freeze({...renderer.renderer})}:{})}),rendererFeatures:Object.freeze(observed)});
}
function easingName(easing:EasingSpec):string {return easing.type==='preset'?`preset:${easing.name}`:easing.type;}
/** Pure preflight: validates data and coarse renderer/app support, never resolves a live Scene or runs motion. */
export function negotiateMotion(input:unknown|string,capabilities:MotionCapabilities):CapabilityReport {
  const issues:CapabilityIssue[]=[]; let parsed:unknown=input;
  if(typeof input==='string'){try{parsed=JSON.parse(input) as unknown;}catch(error){parsed=undefined;issues.push(issue('invalid-json','$',`Invalid JSON: ${error instanceof Error?error.message:String(error)}`));}}
  const validation=validateMotionDocument(parsed);
  for(const message of validation.errors) issues.push(issue('invalid-ir',message.split(':')[0]??'$',message));
  const doc=(validation.valid&&parsed&&typeof parsed==='object')?parsed as MotionDocument:undefined;
  if(doc){
    if(!capabilities.schemaVersions.includes(doc.schemaVersion))issues.push(issue('unsupported-schema','$.schemaVersion',`${doc.schemaVersion} is unsupported`));
    if(doc.defaults.duration>capabilities.limits.maxDuration)issues.push(issue('duration-limit','$.defaults.duration','Duration exceeds runtime limit'));
    if(doc.timeline.length>capabilities.limits.maxTracks)issues.push(issue('track-limit','$.timeline','Track count exceeds runtime limit'));
    let frames=0;
    doc.timeline.forEach((track,index)=>{frames+=track.keyframes.length;
      if(!capabilities.properties.includes(track.property))issues.push(issue('unsupported-property',`$.timeline[${index}].property`,`${track.property} is unsupported`));
      for (let frameIndex = 0; frameIndex < track.keyframes.length - 1; frameIndex++) {
        const easing=track.keyframes[frameIndex].easing??doc.defaults.easing;
        if(!capabilities.easings.includes(easingName(easing)))issues.push(issue('unsupported-easing',`$.timeline[${index}].keyframes[${frameIndex}].easing`,`${easingName(easing)} is unsupported`));
      }
      if (track.property === 'fill.color' && track.composite && track.composite !== 'replace') issues.push(issue('unsupported-composite', `$.timeline[${index}].composite`, 'Color tracks support replace only'));
      if(!capabilities.composites.includes(track.composite??'replace'))issues.push(issue('unsupported-composite',`$.timeline[${index}].composite`,`${track.composite??'replace'} is unsupported`));
    });
    if(frames>capabilities.limits.maxKeyframes)issues.push(issue('keyframe-limit','$.timeline','Keyframe count exceeds runtime limit'));
    if(new TextEncoder().encode(JSON.stringify(doc)).byteLength>capabilities.limits.maxBytes)issues.push(issue('byte-limit','$','Document exceeds runtime byte limit'));
  }
  const targetSelectors=Object.freeze((doc?.targets??[]).map(target=>Object.freeze({...target.selector})));
  const frozenIssues=Object.freeze(issues);
  return Object.freeze({compatible:issues.length===0,issues:frozenIssues,effectiveLimits:capabilities.limits,render:capabilities.render,targetBinding:'deferred-to-runtime' as const,targetSelectors});
}
