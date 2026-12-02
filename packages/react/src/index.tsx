import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { RegionHandle } from '@gpu-ui/ui-compiler';

interface GPURegionProps {
  id: string;
  className?: string;
  /** Opt in to readable DOM before hydration. Default regions remain GPU-first. */
  firstPaint?: 'gpu' | 'dom';
  children: ReactNode;
  regionRef?: RefObject<RegionHandle | null>;
}

/** React owns the stable source subtree; the compiler exclusively owns its canvas sibling. */
export function GPURegion({ id, className, children, regionRef, firstPaint = 'gpu' }: GPURegionProps) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    const element = host.current!;
    // StrictMode replays effects before microtasks; do not allocate a throwaway GPU context.
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const { mountRegion } = await import('@gpu-ui/ui-compiler');
        if (controller.signal.aborted) return;
        const handle = await mountRegion(element, controller.signal);
        if (!controller.signal.aborted && regionRef) regionRef.current = handle;
      } catch (error) {
        if (!controller.signal.aborted) {
          element.dataset.gpuReason = error instanceof Error ? error.message : String(error);
          element.dataset.gpuState = 'fallback';
        }
      }
    });
    return () => {
      controller.abort();
      if (regionRef) regionRef.current = null;
    };
  }, [id, regionRef]);
  return <div ref={host} data-react-gpu="" data-first-paint={firstPaint} data-gpu-state="pending">
    <div data-gpu-root="" data-motion-id={id} className={className}>{children}</div>
  </div>;
}
