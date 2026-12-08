# Motion IR 1.0 / 1.1 / 1.2 contract

Motion IR is a renderer-, runtime- and model-independent JSON interchange protocol. `@gpu-ui/motion-ir` defines and validates data; `@gpu-ui/animation` supplies pure mathematics and authoring helpers. The scene runtime resolves selectors and applies playback.

## Trust boundary and authoring

Hand-authored TypeScript and AI/imported JSON produce the same MotionDocument and pass the same strict validator. AI output is untrusted data, never executable code. Validation does not establish that a selector exists in a live scene. Consumers must reject unknown versions/keys rather than guess.

The normative structural schema is [motion-ir.schema.json](./motion-ir.schema.json). Cross-field rules and resource budgets are enforced by `validateMotionDocument(unknown): {valid:boolean,errors:string[]}`. `parseMotionDocument(json)` parses and validates with actionable errors. `defineMotion(document)` validates and returns an isolated JSON copy; it is not a playback factory.

## Fields shared by all versions

- `schemaVersion` is `"1.0"`, `"1.1"`, or `"1.2"`; the version is mandatory, not inferred from easing.
- `metadata.source` is `manual`, `ai`, or `imported`.
- Targets have document-local unique IDs and selectors `componentId`, `morphId`, or `role`.
- Tracks have unique IDs and refer to targets by ID.
- Property paths: `transform.x`, `transform.y`, `transform.scaleX`, `transform.scaleY`, `transform.rotation`, `bounds.width`, `bounds.height`, `opacity`, `radius`, `fill.color`.
- `defaults.duration` is milliseconds, finite in [0,5000]. Each track has 2–200 keyframes, with strictly increasing normalized `at` in [0,1]. First/last need not be at 0/1.
- General numeric values are finite in [-1000000,1000000]. Width, height, radius and scales are in [0,1000000]; opacity in [0,1]. `fill.color` is integer numeric RGB in [0,16777215], not a CSS string.
- `composite` is `replace` (default), `add`, or `multiply`. Backend capabilities must be checked before playback; representability does not imply every mode is implemented.

## Versioned easing

**1.0 remains strict and unchanged**: only `{type:"linear"}` and `{type:"preset",name:"easeIn"|"easeOut"|"easeInOut"}`. All extended easing below is rejected in 1.0, both in defaults and individual keyframes. All easing objects reject extra keys.

**1.1 adds** (all parameters finite):

| Type | Required parameters | Bounds |
| --- | --- | --- |
| `cubicBezier` | `x1,y1,x2,y2` | x1/x2 in [0,1]; y1/y2 in [-10,10] |
| `spring` | `stiffness,damping,mass` | stiffness [0.001,10000], damping [0,1000], mass [0.001,1000] |
| `steps` | `count,position` | count integer [1,1000]; position `start` or `end` |

Spring optionally accepts `initialVelocity` in [-1000,1000], default 0, measured in normalized displacement/second. No new root/track fields are introduced.

## Version 1.2 single-element dissolve

1.2 retains the 1.1 shape and easing profiles. A timeline track declares `effect.dissolve` on one target. Finite keyframe values range from 0 (intact) to 1 (fully dispersed). The runtime binds the track to `UINode.effectDissolve`, initialized to 0, and clamps the composed value to [0,1]. Seek and reverse sample the same timeline. Older versions reject this property. All profiles reject unknown effect names and extra object fields.

```ts
import { defineDissolveMotion } from '@gpu-ui/motion-ir';
const document = defineDissolveMotion('product-card', 700);
```

`defineDissolveMotion(targetId: string, durationMs?: number): MotionDocument` creates one `componentId` selector and one linear track from 0 to 1. Duration defaults to 700 ms and follows the existing [0,5000] ms budget. A headless runtime can bind the node. With a renderer report, `createMotionCapabilities` includes `effect.dissolve` only when `capabilities.dissolve` is explicitly true.

## Segment evaluation and mathematics

For the segment from keyframe A to B, **A.easing controls that segment**, falling back to `defaults.easing`. B.easing controls the following segment, not the incoming one. Local progress is `(time-A.at)/(B.at-A.at)`; spring duration is the actual segment duration in milliseconds. At an exact keyframe use its exact stored value, including at the terminal endpoint. Before a track's first frame and after its last frame hold that endpoint.

`evaluateEasing(spec,progress,durationMs):number` clamps finite progress to [0,1], requires finite nonnegative duration, and returns exact 0/1 at endpoints for every easing (including spring and step discontinuities). Intermediate outputs are not clamped: spring/Bezier may overshoot. Linear returns p; presets are quadratic: easeIn p², easeOut 1-(1-p)², easeInOut 2p² for p<0.5 and 1-(-2p+2)²/2 otherwise.

Bezier solves x(t)=p monotonically then evaluates y(t), not y(p). Steps `end` uses floor(p*count)/count; `start` uses min(count,floor(p*count)+1)/count for 0<p<1. At p=0 the exact-endpoint rule takes precedence even for `start`.

Spring solves `mass*x'' + damping*x' + stiffness*(x-1) = 0`, x(0)=0 and x'(0)=initialVelocity, at absolute elapsed seconds. Underdamped, critically damped and overdamped cases have analytic solutions; no mutable integrator/frame-step state is used. At progress=1 the exact target overrides the physical residual, even if the spring is not settled. Duration=0 is supported by easing (interior spring samples remain the initial displacement); zero-duration runtime playback applies the final value immediately.

`interpolateNumber(from,to,p)` is `from+(to-from)*p`, preserving overshoot. `interpolateColor(from,to,p)` independently interpolates numeric RGB channels, rounds to nearest integer and clamps each channel to [0,255], then packs RGB. It does not interpolate the packed integer or perform gamma correction.

## Flat authoring and composition

`@gpu-ui/animation` exports:

- `tween({id,name?,target,property,from,to,duration,easing?}):MotionDocument`, producing validated 1.1 with two keyframes.
- `sequence(documents,{id,name?})` and `parallel(documents,{id,name?})`, producing validated 1.1. Input documents are validated and deep-cloned. Flattening a 1.2 `effect.dissolve` track fails output validation because 1.1 does not define that property.

Composition accepts at most 100 input documents, checked before traversing or cloning inputs. Sequence duration is the sum, parallel duration the maximum. Duration remains <=5000; all normal document budgets still apply to flattened output. Target and track IDs are rewritten collision-free; selectors remain unchanged. Each input's default easing is materialized into its keyframes so composition cannot change its segment curve. No nested timeline/repeat/delay fields are added.

For input duration d, sequence offset s, total D, each frame maps to `(s+at*d)/D` (parallel uses s=0). First/last frame bounds remain intact rather than adding artificial global endpoints. Thus a delayed independent track holds its first value until its mapped start, and holds its last value after its mapped end. Multiple tracks selecting the same actual target/property are resolved by the runtime: non-overlapping activity intervals (including touching endpoints) run chronologically, gaps hold the previous last, and before all intervals the earliest first is used. Later intervals must not prematurely overwrite earlier ones. Real overlaps remain runtime conflicts; the authoring helpers neither silently merge nor drop them.

Empty composition is valid, duration 0 with no tracks. All-zero-duration compositions retain normalized keyframes and finish immediately in the runtime. A zero-duration track mixed into a positive-duration composition is explicitly rejected: strictly increasing keyframes cannot losslessly encode an instantaneous jump at one normalized timestamp. This limitation is not silently converted to a fade or discarded.

## Validation and budgets

Limits: 256000 serialized UTF-8 bytes (conservative preflight estimate before deeper traversal), 256 targets, 100 tracks, 200 frames per track and 200 aggregate frames, max 5000 ms; strings max 1024 characters, tags max 128 with at most 64 tags. Plain JSON-compatible data only: undefined, functions, symbols, non-finite numbers, accessors, non-plain objects, sparse arrays, cycles/repeated references and excessive nesting are rejected. The validator also checks unknown keys, duplicate IDs, dangling targets, unsorted frames and property-dependent ranges. These are protocol guardrails, not performance guarantees.

Arbitrary effects, morph progress, shadows, clips, filters, resource references, executable callbacks, repeat controls and nested timelines remain unsupported in all versions. Unknown schema versions are always rejected. JSON Schema expresses structural/version constraints; the TypeScript validator is authoritative for relational/resource constraints not portable in JSON Schema.
