export interface ImageFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function offset(token: string, space: number, start: string, end: string): number {
  if (token === start) return 0;
  if (token === end) return space;
  if (token === 'center') return space / 2;
  const match = /^(-?(?:\d+\.?\d*|\.\d+))(%|px)$/.exec(token);
  if (!match) throw new Error(`Unsupported object-position: ${token}`);
  const amount = Number(match[1]);
  return match[2] === '%' ? space * amount / 100 : amount;
}

/** Both axes use CSS positioning space (box minus fitted image), which may be negative. */
export function fitImage(box: Pick<ImageFrame, 'width' | 'height'>, naturalWidth: number, naturalHeight: number, fit: string, position: string): ImageFrame {
  let width = box.width;
  let height = box.height;
  if (fit === 'contain' || fit === 'cover') {
    const scale = (fit === 'contain' ? Math.min : Math.max)(width / naturalWidth, height / naturalHeight);
    width = naturalWidth * scale;
    height = naturalHeight * scale;
  } else if (fit !== 'fill') throw new Error(`Unsupported object-fit: ${fit}`);
  const tokens = position.trim().split(/\s+/);
  if (tokens.length > 2) throw new Error(`Unsupported object-position: ${position}`);
  let [horizontal, vertical = 'center'] = tokens;
  if (horizontal === 'top' || horizontal === 'bottom') [horizontal, vertical] = [vertical, horizontal];
  const x = offset(horizontal, box.width - width, 'left', 'right');
  const y = offset(vertical, box.height - height, 'top', 'bottom');
  if (![x, y, width, height].every(Number.isFinite)) throw new Error('Invalid fitted image geometry');
  return Object.freeze({ x, y, width, height });
}
