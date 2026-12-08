# @gpu-ui/motion-runtime

An IR-only scene animation runtime with one externally driven clock. It never creates a RAF, timer, Promise, or renderer ticker. Manual authoring, AI output, imported objects, and JSON text all follow the same validator and isolated, deeply frozen document path; `metadata.source` grants no privileges.

```ts
import { MotionRuntime } from '@gpu-ui/motion-runtime';

const motion = new MotionRuntime(root);
const handle = motion.play(untrustedDocumentOrJson, { autoplay: false });
handle.play();
motion.update(deltaMs); // milliseconds, finite and non-negative
layout.layout(root, viewport);
motion.apply();         // layout -> motion -> input hit testing -> renderer
```

## Handles and time

`play(input: unknown, { autoplay?: boolean })` validates [Motion IR 1.0, 1.1 and 1.2](../../specs/motion-ir-contract.md), clones, resolves every target, compiles every binding, and computes the initial frame **before** taking ownership or writing any scene property. Errors throw without cancelling existing handles or modifying the scene. Runtime target/interpolation failures instead cancel the affected whole handle and populate `handle.error`.

- `document` is a readonly, recursively frozen copy, not the caller's mutable input.
- `progress` is absolute normalized time in `[0, 1]`; `status` is `idle | running | paused | finished | cancelled`.
- Autoplay defaults to true and writes the initial frame immediately. `autoplay: false` produces an `idle` handle, validates and takes ownership, but does not write until an explicit control operation starts/seeks/finishes it.
- `play()` starts/resumes at the current position; on a finished handle it replays from the start of the current direction. `pause()` stops time; `resume()` resumes idle/paused handles and does not replay a finished handle.
- `reverse()` flips direction at the current position and runs, including restarting a finished handle in the reverse direction. `finish()` synchronously writes the endpoint in the current direction.
- `seek(progress)` writes that absolute frame immediately. A running handle keeps running; idle/paused/finished handles become paused. Invalid progress throws before state or scene changes.
- `cancel()` is terminal, retains the current scene values, does not rollback, and creates/rejects no Promise. Controls on a cancelled handle are no-ops (invalid seek arguments still throw).
- Zero duration finishes synchronously at the direction's endpoint on autoplay/play/reverse/finish. An idle zero-duration handle remains idle until controlled.
- `activeCount` counts running and paused handles, not idle or terminal handles. Terminal handles are removed from runtime ownership collections; caller-held handles can still explicitly replay/reverse/seek.
- `update(deltaMs)` advances running handles only. `apply()` reapplies running/paused visual values with no clock advance. Both check idle/paused/running targets for destruction/unmount.
- `dispose()` cancels every owned handle and clears all state. It is idempotent. New `play()` calls throw after disposal; `update()`/`apply()` are then inert (invalid deltas still throw).

## Target and property safety

Selectors `componentId` (node `id`), `morphId`, and `role` must each match exactly one live node under the configured root, including otherwise-unused declarations. Zero or multiple matches fail compilation. Different target aliases are compared by actual node identity.

The frozen `PROPERTY_REGISTRY` (also exported as `propertyRegistry`, with `getPropertyBinding`) uses explicit get/set/interpolate functions, never a dynamic arbitrary object path:

| IR property | Scene binding | Output range |
| --- | --- | --- |
| `transform.x/y/rotation` | `node.transform` | finite, positional overshoot allowed |
| `transform.scaleX/scaleY` | `node.transform` | `[0, 1_000_000]` |
| `bounds.width/height` | `node.layout.width/height` | `[0, 1_000_000]` |
| `opacity` | `node.opacity` | `[0, 1]` |
| `effect.dissolve` (IR 1.2) | `node.effectDissolve` | `[0, 1]` |
| `radius` | `node.style.radius` | `[0, 1_000_000]` |
| `fill.color` | `node.style.fill` | integer RGB `[0, 0xffffff]` |

Numeric `replace`, `add`, and `multiply` use the binding-time baseline, not the previous frame's output, so repeated apply/seek/update cannot accumulate drift. Color allows `replace` only and interpolates RGB channels independently. Finite/range checks and clamps happen before writes; constrained properties clamp spring overshoot after composition. All frame values for a handle are calculated before any of its properties are written.

A keyframe's easing controls its outgoing segment. Easing receives that segment's actual duration, not the whole document duration. Endpoints/keyframe boundaries are exact. The animation math package supplies linear, presets, cubic Bézier, spring, and steps easing.

## Composition and concurrency

Tracks bound to the same actual node/property must have non-overlapping normalized `[first, last]` activity ranges. Shared endpoints are legal and the later track wins at that exact boundary. Before the earliest track starts, its first value holds. A later track does not write before its first frame: gaps hold the previous track's last value. After the last track ends its endpoint holds. This permits normalized authoring `sequence()` output without adding artificial 0/1 frames, and works identically when seeking backwards.

New handles take ownership of their actual node/property pairs. A conflict cancels the **whole** previous handle, including its nonconflicting tracks, retaining their current values. Independent handles remain live. A failed new preflight never cancels or changes a previous handle. Replaying/seeking a finished handle is a deliberate new ownership acquisition and follows the same rule. If any active target is destroyed or unmounted, the whole affected handle cancels before any surviving track is written.

## Managed layout and terminal bounds

Managed layout may overwrite width/height each render. Always call `apply()` **after** layout and before hit testing/rendering. Running/paused bindings are resampled. Once finished/cancelled, only width/height values are retained as small terminal overrides; terminal transforms/styles are not continuously rewritten, so ordinary application changes remain possible. Overrides store a token and numeric value, not a handle or motion document, and are pruned on unmount/destroy.

```ts
motion.release(node, 'bounds.width'); // return just width to managed layout
motion.release(node);                 // return all terminal bounds on this node
```

`release` does not override a still-active animation. A later animation on a property replaces its terminal override; cancelling an old finished handle cannot restore a stale override. `dispose()` drops all overrides without changing current scene values. A cancelled size remains visible until `release`, a later owner, disposal, or unmount. To change a managed layout size after a terminal animation, first release that property and update the layout input through the layout package.
