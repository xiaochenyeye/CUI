# @gpu-ui/antd

Workspace source entry for Ant Design 5.29.3. Change the named import source from `antd` to `@gpu-ui/antd`; every runtime export except `Modal` retains native identity. Static APIs such as `Modal.confirm()` and `Modal.useModal()` are unchanged. Use with a bundler that understands TypeScript, CSS and dynamic imports (the playground uses Vite).

```tsx
import { useRef, useState } from 'react';
import { Button, Modal } from '@gpu-ui/antd';

function Example() {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return <><Button ref={trigger} onClick={() => setOpen(true)}>Open</Button>
    <Modal open={open} motionTriggerRef={trigger} onOk={() => setOpen(false)}
      onCancel={() => setOpen(false)} title="Example">Native dialog contents</Modal></>;
}
```

`onMotionStateChange?(phase: ModalMotionPhase, available: boolean)` reports `closed`, `opening`, `open`, or `closing`. The boolean indicates a usable GPU transition layer; without one the phase follows the controlled state directly. The caller owns `open`; cancel and OK remain notifications, not implicit state mutations. Each modal has its own source, scoped panel lookup, surface and interruptible transition. Native AntD owns focus management, keyboard, mask and all text; wrapping specific body contents in `GPURegion` is entirely optional.

## Global CUI switch

Use `setCuiEnabled(false)` / `setCuiEnabled(true)` from `@gpu-ui/antd` or `@gpu-ui/core/switch`. `isCuiEnabled()` reads the current policy and `subscribeCui(listener)` returns an unsubscribe function. The browser default is on. The four-component lab provides a single switch at `/cui-lab/`; the preference persists and is shared by tabs of the same origin. OFF uses AntD’s own motion and triggers, not a reduced-duration CUI recipe. Changing the switch does not close an open native dialog. OS reduced-motion preferences still apply when ON. Low-level custom effects built outside the adapters must observe the policy themselves. Build the standalone lab via `node scripts/build-antd-lab.mjs` after installing workspace dependencies.

## Particle recipes

With a controlled `Modal`, pass `motionTriggerRef={trigger}` and `motionRecipe="cui/pixel-assemble@1"` to select the particle preset. Pass `motionRecipe={{ particles: { scatter: 0.18, seed: 42 }, color: { blendStart: 0.75 } }}` for a quieter flight that retains source colors longer. The official 6.7.2 Modal docs show the same controller with a JSON editor, local saving, reset, and a late-color example. Start the publication with `pwsh -File scripts/start-antd-docs.ps1` and open `/components/modal-cn/#modal-demo-cui-shared`.

`@gpu-ui/antd/transitions` exports `resolveRecipe`, `serializeRecipe`, `registerPreset`, `registerTransitionPainter`, and `createParticleTransition`. A trusted application can register a painter factory for a preset ID. A painter implements `prepare`, `draw(progress)` and `destroy`. Runtime drives the draw progress with one validated Motion IR track. Recipe JSON stores preset parameters, the deterministic seed, and the timing. The source sampler supports button fill, a uniform border, text and filled SVG paths. Unsupported source material or unavailable WebGL2 falls back to a geometric surface. Reduced motion uses direct handoff. The official-site browser regression can be run with `node scripts/test-antd-particles.mjs`.

Scope of the original surface transition: the default viewport/body portal and the default blue-button/white-panel colors. Custom `getContainer`, the legacy `visible` prop, missing opt-in, or unavailable WebGL leave the native modal intact. Reduced motion skips the GPU transition. An open that occurs before the GPU is ready is displayed immediately without replay. This is a private workspace source package, not a prebuilt npm distribution.
