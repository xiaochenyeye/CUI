import { fail } from './diagnostics';
import { measureTextLines, type TextLine } from './text-lines';

interface Measurement {
  node: Text | null;
  raw: string;
  range: Range;
  block: boolean;
  bounds: DOMRect;
  lines?: readonly TextLine[];
  ends: number[];
  singleRectIsBounds: boolean;
}

export function createMeasurementCache() {
  return { entries: new WeakMap<HTMLElement, Measurement>(), textRangesMeasured: 0, reusedText: 0 };
}
export type MeasurementCache = ReturnType<typeof createMeasurementCache>;

function sameRect(a: DOMRect, b: DOMRect) {
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

export function measureText(el: HTMLElement, id: string, raw: string, text: string, block: boolean,
  cache: MeasurementCache, previous?: Measurement): Measurement {
  const node = el.childNodes.length === 1 && el.firstChild?.nodeType === 3 ? el.firstChild as Text : null;
  const old = node && previous?.node === node && previous.raw === raw && previous.block === block ? previous : undefined;
  const range = old?.range ?? el.ownerDocument.createRange();
  // A live range can collapse when its element is removed, even if the same element is reinserted.
  range.selectNodeContents(el);
  const readRects = () => { cache.textRangesMeasured++; return range.getClientRects(); };
  const rects = readRects();
  let bounds: DOMRect;
  if (old?.singleRectIsBounds && rects.length === 1) bounds = rects[0];
  else { cache.textRangesMeasured++; bounds = range.getBoundingClientRect(); }
  const singleRectIsBounds = rects.length === 1 && sameRect(rects[0], bounds);
  const ends: number[] = [];
  let lines: readonly TextLine[] | undefined;
  if (rects.length === 1) {
    if (old && !old.ends.length && old.bounds.width === bounds.width && old.bounds.height === bounds.height) {
      lines = old.lines;
      cache.reusedText++;
    } else if (block) lines = Object.freeze([Object.freeze({ text, x: 0, y: 0, width: bounds.width, height: bounds.height })]);
  } else {
    if (!block) fail(id, 'INVALID_LAYOUT', 'fragmented inline text', 'text');
    if (!rects.length || !node) fail(id, 'INVALID_LAYOUT', 'wrapped paragraphs require one plain text node', 'text');
    // Prove each old end is still the maximal offset on that line using the cold search's own predicate.
    // Checking only the full element's line rectangles misses rewraps with identical extents.
    const valid = old?.lines && old.ends.length === rects.length && old.lines.every((line, i) => {
      const rect = rects[i];
      if (line.x !== rect.left - bounds.left || line.y !== rect.top - bounds.top ||
          line.width !== rect.width || line.height !== rect.height) return false;
      range.setStart(node, i ? old.ends[i - 1] : 0);
      const fits = (end: number) => {
        range.setEnd(node, end);
        const fragments = readRects();
        return fragments.length === 1 && Math.abs(fragments[0].top - rect.top) < 0.1;
      };
      return fits(old.ends[i]) && (old.ends[i] === node.length || !fits(old.ends[i] + 1));
    });
    if (valid && old) {
      cache.reusedText++;
      return { ...old, bounds };
    }
    lines = measureTextLines(node, range, rects, bounds, id, ends, readRects);
  }
  return { node, raw, range, block, bounds, lines, ends, singleRectIsBounds };
}
