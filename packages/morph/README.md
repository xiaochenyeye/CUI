# @gpu-ui/morph — Phase 4 MVP

`MorphController(root, motionRuntime)` captures two logical Scene surfaces into root-local geometry, creates a retained transition layer, compiles ordinary IR 1.1 tracks and executes them through the existing MotionRuntime. No new ticker, arbitrary property path, video, or `morph.progress` protocol extension is used.

```ts
const transaction = engine.interaction.begin();
const session = engine.morph.open({
  from: trigger, to: target, transaction,
  duration: 620,
  easing: { type: 'preset', name: 'easeInOut' },
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
});
session.pause().seek(0.5).resume();
session.close();    // reverse in flight, or build close motion after open handoff
session.reverse();  // change direction while moving
session.finish();
session.cancel();   // restore original logical flags and release transient resources
```

Engine renders `layout -> motion.apply -> morph.sync -> input.refresh -> renderer`. Standalone hosts must perform the same sync after updating MotionRuntime. The target must be measured and mounted, but may be hidden. The explicit `from` overrides the transaction source; invalid or foreign targets fail before endpoint suppression. Transactions must be unconsumed and are bound/consumed at start. A detached/missing source uses a fade fallback. Ancestor/descendant endpoint pairs and cross-engine live source trees are rejected.

The `MorphSession` exposes `state` (`opening/open/closing/closed/cancelled`), `progress`, `document`, `animationStatus`, `fallbackReason`, `source`, `target`, and retained `layer/surface/sourceContent/targetContent`. `seek` pauses and resamples the active animation; after a completed handoff use close/reverse rather than seek to rewind the disposed content proxies. At most one presentation is owned by a controller: a valid new open cancels the old session. A single source/target pair is supported, not a split or merge.

## Capture and interpolation

- Positive axis-aligned translated/scaled rects map position, dimensions, radius, RGB fill and effective opacity in Engine root coordinates. DPR does not enter geometry.
- Rotated, mirrored, degenerate or non-rect surfaces return an explicit unsupported reason and use target-bounds fade fallback. This does not promise a topology-preserving morph of every arbitrary object.
- Children are structurally copied (text, images, rects, transforms and nested clipping), with unique private IDs and no handlers/semantic IDs/interaction. The clone budget is 256 nodes, depth 16; exceeding it rejects safely. This is **not a RenderTexture snapshot**, and does not freeze asynchronous image decoding or arbitrary GPU effects.
- A clipped shared rect owns both content proxies. Source content fades early; target content holds then reveals. Content scales with the surface and does not control its geometry. This is crossfade/reveal, not matched per-letter or shared-child-key morphing.
- Surface tracks are ordinary `transform.x/y`, `bounds.width/height`, `radius`, `fill.color`, `opacity`; content/backdrop use opacity. The compiled IR is available through `session.document`.

## Ownership, resize and cleanup

Original source/target visuals are suppressed by `renderSuppressed`, not by deleting logical state. `eventBlocked` prevents activation of transitional content. On open completion, the proxy is suppressed and the measured target takes over; proxy child nodes and motion size overrides are released. The hidden layer container remains as the session holder until close/cancel; content is rebuilt for close so target edits are reflected. On close completion, the source returns, target is hidden, and the whole layer is destroyed. Cancellation restores saved visible/suppressed/blocked flags. Closing does not implement application routing or focus traps.

If layout changes during motion, the endpoint is remeasured and a new IR segment starts from the currently displayed geometry and content opacities. Pause is preserved; duration uses a bounded remaining-time approximation and velocity is not preserved. The destination update must occur before `morph.sync` (Engine layout already does so). Target removal cancels safely; source removal can continue to target and close by fading when source is unavailable. Reduced motion explicitly supplied by the host uses zero-duration handoff.

`clip` is a Scene box clipping flag projected as a retained Pixi Graphics mask; hit testing applies the same ancestor clips. Effects, shadows, arbitrary paths, true material snapshots, cross-router persistence, focus restoration, matched child-element identity and fully modal accessibility are future work. The Playground's Dialog/Page are GPU visual examples, not production Dialog/router components.
