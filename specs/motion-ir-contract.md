# Motion IR 1.0 — Phase 1 contract

Motion IR is a renderer-, runtime- and model-independent JSON interchange protocol, based on the original design proposal (§§1.3, 7.1–7.5). This package defines and validates data only: **Phase 1 does not implement playback, interpolation, property application, or an animation runtime.**

## Trust boundary and two authoring routes

```text
Hand-authored TypeScript ─┐
                          ├─> MotionDocument 1.0 ─> same validator ─> (future) runtime
AI-generated JSON ────────┘
```

Both routes produce exactly the same document and pass the same strict validator. AI output is untrusted input; valid JSON is not executable code, and the IR grants no access to arbitrary objects. The future runtime must still resolve selectors against its own scene and capabilities. Do not execute authored JavaScript or treat validation as target existence in a live scene.

## Supported document

The normative machine-readable shape is [`motion-ir.schema.json`](./motion-ir.schema.json); cross-field rules and resource budgets are enforced by `@gpu-ui/motion-ir`.

- `schemaVersion` is exactly `"1.0"`.
- `metadata.source` may be `manual`, `ai`, or `imported`.
- Target selectors are `componentId`, `morphId`, or `role`; each target has a document-local unique ID.
- Tracks refer to targets by ID and have unique IDs.
- Numeric keyframe paths are allowlisted: `transform.x`, `transform.y`, `transform.scaleX`, `transform.scaleY`, `transform.rotation`, `bounds.width`, `bounds.height`, `opacity`, `radius`, and `fill.color`.
- Easing is `{"type":"linear"}` or a named preset (`easeIn`, `easeOut`, `easeInOut`). `defaults.duration` is milliseconds, 0–5,000; keyframe `at` is normalized 0–1.
- Keyframe order is strictly increasing. Each track has 2–200 frames.
- General transform values are finite and in [-1,000,000, 1,000,000]. Width, height, radius, and scales are non-negative; opacity is in [0,1]. `fill.color` is a numeric integer RGB value in [0, 0xFFFFFF] (no implicit string/color parser).

Default composite behavior is `replace`; explicit `replace`, `add`, or `multiply` are representable, but this package does not evaluate them.

## Explicitly unsupported in Phase 1

Effects, spring/cubic-bezier/steps easing, morph progress, shadows, clips, filters, arbitrary property paths, resource references, nested timelines and executable callbacks are not supported. They must be rejected, not silently ignored or interpreted as if playable. In particular, the original proposal's rich Button→Dialog morph example is aspirational and is not valid under this deliberately narrow Phase-1 profile.

## Validation and budgets

`validateMotionDocument(unknown)` returns `{ valid, errors }` without throwing for ordinary malformed input. It rejects unknown keys, unsupported versions/features, malformed values, duplicate IDs, dangling `targetId`, unsorted frames, non-finite/out-of-range numbers and budget violations. Limits: 256 KiB serialized UTF-8 document (preflight-estimated before deeper traversal), 256 targets, 100 tracks, 200 frames per track and 200 aggregate frames, 5,000 ms default duration; strings are capped at 1,024 characters (tags at 128, max 64 tags). Inputs must be plain JSON-compatible data: undefined, functions, symbols, non-finite numbers, accessors, non-plain objects, sparse arrays, cycles/repeated references and excessive nesting are rejected. These are protocol guardrails, not runtime performance guarantees.

`parseMotionDocument(json)` reports a clear JSON parse or validation error. `defineMotion(document)` validates through the same path and returns a detached JSON deep copy; it is not a playback factory. Inputs to these helpers should be plain JSON data. For untrusted JSON text prefer `parseMotionDocument`.

## Version evolution

A breaking protocol change requires a new `schemaVersion` and explicit migration policy. Consumers must reject unknown versions and unknown keys rather than guessing. The JSON Schema documents structural constraints; the TypeScript validator remains authoritative for relational constraints and budgets that JSON Schema cannot express portably.
