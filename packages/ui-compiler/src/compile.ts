import { captureRegion, type CapturedBox } from './capture';
import { RegionCompileError, type CompileDiagnostic } from './diagnostics';

export { createCompileSession } from './session';
export type { CompileDiagnostic } from './diagnostics';
export type SceneNodeV1 = CapturedBox;

/** DOM-free, renderer-independent data measured in parent-local CSS pixels. */
export interface SceneIRv1 {
  readonly schemaVersion: '1.0';
  readonly rootId: string;
  /** Preorder, with siblings in paint order for the supported layout subset. */
  readonly nodes: readonly SceneNodeV1[];
}

export type CompileResult =
  | { readonly ok: true; readonly ir: SceneIRv1 }
  | { readonly ok: false; readonly diagnostics: readonly [CompileDiagnostic] };

/** Read mounted DOM/CSSOM. No canvas, GPU, fetching, image decoding, or fallback DOM writes. */
export function compileRegion(root: HTMLElement): CompileResult {
  try {
    const nodes = captureRegion(root);
    return { ok: true, ir: Object.freeze({ schemaVersion: '1.0', rootId: nodes[0].id, nodes }) };
  } catch (error) {
    if (!(error instanceof RegionCompileError)) throw error;
    return { ok: false, diagnostics: Object.freeze([error.diagnostic] as const) };
  }
}
