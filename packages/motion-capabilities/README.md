# @gpu-ui/motion-capabilities

Capability preflight for [Motion IR](../../specs/motion-ir-contract.md). This package validates an IR value or JSON string, reports structured incompatibilities, and never compiles, binds, schedules, or executes animations and never accesses assets.

```ts
import { createMotionCapabilities, negotiateMotion } from '@gpu-ui/motion-capabilities';
import type { RendererCapabilities } from '@gpu-ui/renderer-core';

const renderer: RendererCapabilities = { backend: 'webgl' };
const caps = createMotionCapabilities(renderer, { limits: { maxTracks: 20 } });
const report = negotiateMotion(untrustedInput, caps);
```

`createMotionCapabilities(rendererCapabilities?, restrictions?)` snapshots and freezes its result. `rendererFeatures` preserves `true / false / 'unknown'`; only explicit true confirms support. Missing observations stay unknown. The renderer's `morph` bit describes renderer-native geometry/path morphing, not the MorphController's existing numeric rect transitions. Application restrictions intersect property/easing/composite sets and clamp limits downward; limits never exceed `MOTION_IR_LIMITS` (`maxDuration`, `maxTracks`, total `maxKeyframes`, `maxBytes`). Renderer feature restrictions can turn observations off, never enable missing support.

`negotiateMotion(input, capabilities)` validates against `@gpu-ui/motion-ir`, emits one or more `CapabilityIssue` records (`code`, `path`, `message`) for validation errors and capability mismatches, and returns `compatible`, effective limits/backend, and `targetSelectors`. `targetBinding` is always `'deferred-to-runtime'`: selectors are reported, not resolved. Malformed JSON/object inputs are diagnostic, not executable.

With a renderer report, `effect.dissolve` is available only when `renderer.capabilities.dissolve` is explicitly `true`. A headless preflight includes the property for IR 1.2.

Motion IR currently has no modeled text/image/filter/clip/morph directives; corresponding feature flags are exposed for explicit capability inspection only and do not imply those operations are accepted by the schema. Supported baseline IR properties and easing modes are bounded by the validator; renderer support never broadens the IR contract.
