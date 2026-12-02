import { fail } from './diagnostics';

export interface TextLine {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Locate browser line breaks with a binary search over UTF-16 offsets. The final
 * range must have exactly one rect per line; ambiguous bidi/fragmented runs fail closed. */
export function measureTextLines(node: Text, range: Range, rects: DOMRectList, bounds: DOMRect, nodeId: string | null = null, ends?: number[], readRects = () => range.getClientRects()): readonly TextLine[] {
  if (rects.length > 64) fail(nodeId, 'BUDGET_EXCEEDED', 'Paragraph exceeds the 64-line budget', 'text', null);
  const lines: TextLine[] = [];
  let start = 0;
  for (const rect of rects) {
    if (lines.length && rect.top <= bounds.top + lines[lines.length - 1].y + 0.1) {
      fail(nodeId, 'INVALID_LAYOUT', 'Unsupported overlapping or bidirectional text runs', 'text', null);
    }
    let low = start + 1;
    let high = node.length;
    range.setStart(node, start);
    while (low < high) {
      const end = Math.ceil((low + high) / 2);
      range.setEnd(node, end);
      const fragments = readRects();
      if (fragments.length === 1 && Math.abs(fragments[0].top - rect.top) < 0.1) low = end;
      else high = end - 1;
    }
    const text = node.data.slice(start, low).replace(/[\t\n\r\f ]+/g, ' ').replace(/^ | $/g, '');
    if (!text || rect.width <= 0 || rect.height <= 0) fail(nodeId, 'INVALID_LAYOUT', 'Unsupported empty text fragment', 'text', null);
    lines.push(Object.freeze({ text, x: rect.left - bounds.left, y: rect.top - bounds.top, width: rect.width, height: rect.height }));
    ends?.push(low);
    start = low;
  }
  if (start !== node.length) fail(nodeId, 'INVALID_LAYOUT', 'Incomplete text measurement', 'text', null);
  return Object.freeze(lines);
}
