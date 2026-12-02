import { captureRegion, createBranchCache, createMeasurementCache, type CapturedBox } from './capture';
import { RegionCompileError } from './diagnostics';
import type { CompileResult } from './compile';

/** Text-node replacement via textContent is common in both native DOM and frameworks. */
export function isTextMutation(record: MutationRecord): boolean {
  if (record.type === 'characterData') return record.target.nodeType === 3;
  if (record.type !== 'childList') return false;
  return [...record.addedNodes, ...record.removedNodes].every(node => node.nodeType === 3);
}

/** Scope one session to one mounted source. Stats describe the most recent compilation. */
export function createCompileSession(root: HTMLElement) {
  let cache = createMeasurementCache();
  let branches = createBranchCache();
  let previous = new Map<string, CapturedBox>();
  let stats = { reusedNodes: 0, reusedText: 0, textRangesMeasured: 0, skippedBranches: 0, skippedNodes: 0 };
  return {
    get stats() { return { ...stats }; },
    compile(changedText?: ReadonlySet<HTMLElement>): CompileResult {
      if (!changedText) { cache = createMeasurementCache(); branches = createBranchCache(); }
      branches.skippedNodes = branches.skippedBranches = 0;
      const reads = cache.textRangesMeasured;
      const hits = cache.reusedText;
      stats = { reusedNodes: 0, reusedText: 0, textRangesMeasured: 0, skippedBranches: 0, skippedNodes: 0 };
      try {
        const boxes = captureRegion(root, cache, changedText, branches);
        stats.skippedBranches = branches.skippedBranches;
        stats.skippedNodes = branches.skippedNodes;
        const nodes = boxes.map(box => {
          const old = previous.get(box.id);
          if (changedText && old && sameNode(old, box)) {
            stats.reusedNodes++;
            return old;
          }
          return box;
        });
        previous = new Map(nodes.map(node => [node.id, node]));
        return { ok: true, ir: Object.freeze({ schemaVersion: '1.0', rootId: nodes[0].id, nodes: Object.freeze(nodes) }) };
      } catch (error) {
        branches = createBranchCache();
        previous.clear();
        if (!(error instanceof RegionCompileError)) throw error;
        return { ok: false, diagnostics: Object.freeze([error.diagnostic] as const) };
      } finally {
        stats.textRangesMeasured = cache.textRangesMeasured - reads;
        stats.reusedText = cache.reusedText - hits;
      }
    },
  };
}

function sameNode(old: CapturedBox, next: CapturedBox): boolean {
  return old.parentId === next.parentId && old.type === next.type && old.x === next.x && old.y === next.y &&
    old.border?.width === next.border?.width && old.border?.color === next.border?.color &&
    old.clip === next.clip && old.width === next.width && old.height === next.height && old.radius === next.radius && old.fill === next.fill &&
    old.color === next.color && old.fontSize === next.fontSize && old.text === next.text && old.src === next.src &&
    old.opacity === next.opacity && old.lines === next.lines && old.markers?.entity === next.markers?.entity &&
    old.markers?.shared === next.markers?.shared && old.markers?.enter === next.markers?.enter &&
    old.imageFrame?.x === next.imageFrame?.x && old.imageFrame?.y === next.imageFrame?.y &&
    old.imageFrame?.width === next.imageFrame?.width && old.imageFrame?.height === next.imageFrame?.height;
}
