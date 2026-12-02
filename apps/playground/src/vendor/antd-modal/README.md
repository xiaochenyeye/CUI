# Ant Design Modal source fixture

Pinned to [Ant Design v5.29.3, commit `14f397749dca177e5495dc9d1c2f7debfb639545`](https://github.com/ant-design/ant-design/tree/14f397749dca177e5495dc9d1c2f7debfb639545). Upstream [MIT license](LICENSE) applies.

- [Modal.tsx](Modal.tsx) is the upstream component, not a wrapper around `antd.Modal`. Only its relative import specifiers are redirected to the same release's `antd/es/` modules. React, `rc-dialog`, and the CSS-in-JS hooks remain the upstream implementation.
- [basic.tsx](basic.tsx) is the upstream basic demo. Its `Button` is still from `antd`; the only change routes `Modal` to the local source. State, callbacks, text, and markup are untouched. It is the baseline, not the GPU variant.
- [Original Modal](original/Modal.tsx.txt) and [original basic](original/basic.tsx.txt) are byte-for-byte copies with a `.txt` suffix so the workspace compiler does not try to resolve the *upstream checkout's* relative imports.

## Reproduce from the repository root

```powershell
pwsh -File scripts/fetch-antd.ps1
pnpm install --frozen-lockfile
pnpm build
```

The fetch script downloads the complete pinned source archive into `.upstream/`, verifies SHA-256 of the archive, both source files, and license, extracts the tree to `.upstream/ant-design/`, then regenerates the copies above. No upstream website installation or build is needed. A normal playground build uses the checked-in copies and does not fetch GitHub. The Ant Design release and dependencies imported directly by this source are declared in the playground manifest; the workspace lockfile pins transitive resolutions.
