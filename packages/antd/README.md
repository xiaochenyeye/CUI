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

Scope: the default viewport/body portal and the default blue-button/white-panel colors. Custom `getContainer`, the legacy `visible` prop, missing opt-in, or unavailable WebGL leave the native modal intact. Reduced motion skips the GPU transition. An open that occurs before the GPU is ready is displayed immediately without replay. This is a private workspace source package, not a prebuilt npm distribution.
