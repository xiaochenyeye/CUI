import { defineComponent, h, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch, type PropType } from 'vue';
import { isCuiEnabled, subscribeCui } from '@gpu-ui/core/switch';
import type { RegionFallbackReport, RegionHandle } from '@gpu-ui/ui-compiler';
export type { RegionFallbackReport, RegionHandle } from '@gpu-ui/ui-compiler';
export interface GPURegionInstance { readonly handle: RegionHandle | null }

export const GPURegion = defineComponent({
  name: 'GPURegion', inheritAttrs: false,
  props: { id: { type: String, required: true }, firstPaint: { type: String as PropType<'gpu'|'dom'>, default: 'gpu' } },
  emits: { ready: (_handle: RegionHandle) => true, fallback: (_report: RegionFallbackReport) => true },
  setup(props, { attrs, slots, emit, expose }) {
    const host = ref<HTMLElement | null>(null);
    let handle: RegionHandle | null = null;
    let controller: AbortController | undefined;
    let unsubscribe: (() => void) | undefined;
    let active = false;
    expose({ get handle() { return handle; } });
    function release() { controller?.abort(); controller = undefined; handle = null; }
    async function sync() {
      release();
      const el = host.value;
      if (!active || !el) return;
      delete el.dataset.gpuReason;
      if (!isCuiEnabled()) { el.dataset.gpuState = 'dom'; return; }
      el.dataset.gpuState = 'pending';
      const run = new AbortController(); controller = run;
      let reported = false;
      function fallback(report: RegionFallbackReport) {
        if (run.signal.aborted || reported) return;
        reported = true; handle = null;
        el!.dataset.gpuReason = `${report.code}: ${report.message}`;
        el!.dataset.gpuState = 'fallback'; emit('fallback', report);
      }
      try {
        await nextTick();
        if (run.signal.aborted) return;
        const { mountRegion } = await import('@gpu-ui/ui-compiler');
        if (run.signal.aborted) return;
        const instance = await mountRegion(el, run.signal, { onFallback: fallback });
        if (!run.signal.aborted && !reported) { handle = instance; emit('ready', instance); }
      } catch (error) {
        fallback({ code: 'INITIALIZATION_FAILED', nodeId: null, message: error instanceof Error ? error.message : String(error) });
      }
    }
    function activate() { if (!active) { active = true; unsubscribe = subscribeCui(sync); void sync(); } }
    function deactivate() { active = false; unsubscribe?.(); unsubscribe = undefined; release(); }
    onMounted(activate); onActivated(activate); onDeactivated(deactivate); onBeforeUnmount(deactivate);
    watch(() => props.id, sync, { flush: 'post' });
    return () => h('div', { ref: host, 'data-vue-gpu': '', 'data-first-paint': props.firstPaint, 'data-gpu-state': 'pending' }, [
      h('div', { ...attrs, 'data-gpu-root': '', 'data-motion-id': props.id }, slots.default?.()),
    ]);
  },
});
