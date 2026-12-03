import { isCuiEnabled, subscribeCui } from '../../core/src/cui-switch';
import { useSyncExternalStore, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { RegionFallbackReport, RegionHandle } from '@gpu-ui/ui-compiler';
export type { RegionFallbackReport, RegionHandle } from '@gpu-ui/ui-compiler';

export interface GPURegionProps {
  id: string;
  className?: string;
  /** Opt in to readable DOM before hydration. Default regions remain GPU-first. */
  firstPaint?: 'gpu' | 'dom';
  children: ReactNode;
  regionRef?: RefObject<RegionHandle | null>;
  /** Called once per failed mount, after the original DOM is visible and the handle is cleared. */
  onFallback?: (report: RegionFallbackReport) => void;
}

/** React owns the stable source subtree; the compiler exclusively owns its canvas sibling. */
export function GPURegion({ id, className, children, regionRef, firstPaint = 'gpu', onFallback }: GPURegionProps) {
  const enabled = useSyncExternalStore(subscribeCui, isCuiEnabled, () => true);
  const host = useRef<HTMLDivElement>(null);
  const callback = useRef(onFallback);
  useLayoutEffect(() => { callback.current = onFallback; }, [onFallback]);
  useLayoutEffect(() => {
    if (!enabled) { host.current!.dataset.gpuState = 'dom'; if (regionRef) regionRef.current = null; return; }
    const controller = new AbortController();
    const element = host.current!;
    let reported = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    element.dataset.gpuState = 'pending';
    delete element.dataset.gpuReason;
    function fallback(report: RegionFallbackReport) {
      if (reported || controller.signal.aborted) return;
      reported = true;
      if (regionRef) regionRef.current = null;
      element.dataset.gpuReason = `${report.code} [${report.nodeId ?? 'region'}]: ${report.message}`;
      element.dataset.gpuState = 'fallback';
      try { callback.current?.(report); } catch (error) { console.error('GPURegion onFallback callback failed', error); }
    }
    // StrictMode replays effects before microtasks; do not allocate a throwaway GPU context.
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const { mountRegion } = await Promise.race([import('@gpu-ui/ui-compiler'), new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('GPU compiler module load timed out')), 4000);
        })]);
        clearTimeout(timer);
        if (controller.signal.aborted) return;
        const handle = await mountRegion(element, controller.signal, { onFallback: fallback });
        if (!controller.signal.aborted && !reported && regionRef) regionRef.current = handle;
      } catch (error) {
        fallback(Object.freeze({ code: 'INITIALIZATION_FAILED', nodeId: null, message: error instanceof Error ? error.message : String(error) }));
      } finally { clearTimeout(timer); }
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
      if (regionRef) regionRef.current = null;
    };
  }, [id, regionRef, enabled]);
  return <div ref={host} data-react-gpu="" data-first-paint={firstPaint} data-gpu-state="pending">
    <div data-gpu-root="" data-motion-id={id} className={className}>{children}</div>
  </div>;
}
