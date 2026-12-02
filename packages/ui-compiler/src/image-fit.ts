import { fail } from './diagnostics';

export interface ImageFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function offset(token: string, space: number, start: string, end: string, nodeId: string | null): number {
  if (token === start) return 0;
  if (token === end) return space;
  if (token === 'center') return space / 2;
  const match = /^(-?(?:\d+\.?\d*|\.\d+))(%|px)$/.exec(token);
  if (!match) fail(nodeId, 'UNSUPPORTED_CSS', `Unsupported object-position: ${token}`, 'object-position');
  const amount = Number(match[1]);
  return match[2] === '%' ? space * amount / 100 : amount;
}

/** Both axes use CSS positioning space (box minus fitted image), which may be negative. */
export function fitImage(box: Pick<ImageFrame, 'width' | 'height'>, naturalWidth: number, naturalHeight: number, fit: string, position: string, nodeId: string | null = null): ImageFrame {
  let width = box.width;
  let height = box.height;
  if (fit === 'contain' || fit === 'cover') {
    const scale = (fit === 'contain' ? Math.min : Math.max)(width / naturalWidth, height / naturalHeight);
    width = naturalWidth * scale;
    height = naturalHeight * scale;
  } else if (fit !== 'fill') fail(nodeId, 'UNSUPPORTED_CSS', `Unsupported object-fit: ${fit}`, 'object-fit');
  const tokens = position.trim().split(/\s+/);
  if (tokens.length > 2) fail(nodeId, 'UNSUPPORTED_CSS', `Unsupported object-position: ${position}`, 'object-position');
  let [horizontal, vertical = 'center'] = tokens;
  if (horizontal === 'top' || horizontal === 'bottom') [horizontal, vertical] = [vertical, horizontal];
  const x = offset(horizontal, box.width - width, 'left', 'right', nodeId);
  const y = offset(vertical, box.height - height, 'top', 'bottom', nodeId);
  if (![x, y, width, height].every(Number.isFinite)) fail(nodeId, 'INVALID_LAYOUT', 'Invalid fitted image geometry', 'object-fit');
  return Object.freeze({ x, y, width, height });
}
