import { RegionCompileError, type CompileDiagnostic } from './diagnostics';

/** Terminal fallback event. The compiler's original diagnostic is passed through unchanged. */
export interface RegionFallbackReport extends Omit<CompileDiagnostic, 'code'> {
  readonly code: CompileDiagnostic['code'] | 'INITIALIZATION_FAILED' | 'RENDER_FAILED' | 'CONTEXT_LOST';
}
export interface RegionOptions {
  readonly onFallback?: (report: RegionFallbackReport) => void;
}

export function reportFor(error: unknown, code: RegionFallbackReport['code']): RegionFallbackReport {
  if (error instanceof RegionCompileError) return error.diagnostic;
  return Object.freeze({ code, nodeId: null, message: error instanceof Error ? error.message : String(error) });
}

export function showFallback(host: HTMLElement, report: RegionFallbackReport, options?: RegionOptions): void {
  host.dataset.gpuReason = `${report.code} [${report.nodeId ?? 'region'}]: ${report.message}`;
  host.dataset.gpuState = 'fallback';
  try { options?.onFallback?.(report); } catch (error) { console.error('GPU region onFallback callback failed', error); }
}
