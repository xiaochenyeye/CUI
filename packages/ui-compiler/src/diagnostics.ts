export interface CompileDiagnostic {
  readonly code: 'UNSUPPORTED_CSS' | 'INVALID_RESOURCE' | 'INVALID_MARKUP' | 'BUDGET_EXCEEDED' | 'INVALID_LAYOUT';
  readonly nodeId: string | null;
  readonly property?: string;
  readonly message: string;
}

export class RegionCompileError extends Error {
  readonly diagnostic: CompileDiagnostic;

  constructor(diagnostic: CompileDiagnostic) {
    super(diagnostic.message);
    this.name = 'RegionCompileError';
    this.diagnostic = Object.freeze({ ...diagnostic });
  }
}

/** Keep the human-facing context separate from the stable node identity. */
export function fail(nodeId: string | null, code: CompileDiagnostic['code'], reason: string, property?: string, label = nodeId): never {
  const message = label === null ? reason : `captureRegion [${label}]: ${reason}`;
  throw new RegionCompileError({ nodeId, code, message, ...(property === undefined ? {} : { property }) });
}
