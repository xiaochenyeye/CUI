import { measureTextLines, type TextLine } from './text-lines';

import { fitImage, type ImageFrame } from './image-fit';

export interface CapturedBox {
  readonly imageFrame?: ImageFrame;
  readonly lines?: readonly TextLine[];
  readonly id: string;
  readonly parentId: string | null;
  readonly type: 'rect' | 'text' | 'image';
  readonly x: number; readonly y: number;
  readonly width: number; readonly height: number;
  readonly radius: number; readonly fill: number;
  readonly color: number; readonly fontSize: number;
  readonly text: string; readonly src: string; readonly opacity: number;
}

const tags = new Set('article section main aside header footer div span p h1 h2 h3 h4 h5 h6 img'.split(' '));
const maxElements = 256, maxDepth = 24, maxText = 16_384, maxDomNodes = 2048;

function fail(id: string, reason: string): never {
  throw new Error(`captureRegion [${id}]: ${reason}`);
}

function color(value: string, id: string, allowTransparent: boolean): number {
  if (allowTransparent && (value === 'transparent' || /^rgba\(\d+,\s*\d+,\s*\d+,\s*0\)$/.test(value))) return -1;
  const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value);
  if (!rgb || rgb.slice(1).some(channel => Number(channel) > 255)) fail(id, `unsupported color ${value}`);
  return Number(rgb[1]) * 65536 + Number(rgb[2]) * 256 + Number(rgb[3]);
}

// Computed CSS serializes supported dimensions in px. Percent/elliptical corners need another geometry model.
function px(value: string, id: string): number {
  if (!/^\d+(?:\.\d+)?px$/.test(value)) fail(id, `expected pixel length, got ${value}`);
  return Number.parseFloat(value);
}

const defaults: Record<string, string[]> = {
  'background-image': ['none'], 'box-shadow': ['none'], 'text-shadow': ['none'],
  'border-top-width': ['0px'], 'border-right-width': ['0px'], 'border-bottom-width': ['0px'], 'border-left-width': ['0px'],
  'outline-style': ['none'], transform: ['none'], translate: ['none'], rotate: ['none'], scale: ['none'],
  filter: ['none'], 'backdrop-filter': ['none'], 'clip-path': ['none'], 'mask-image': ['none'],
  'mix-blend-mode': ['normal'], perspective: ['none'], 'writing-mode': ['horizontal-tb'],
  'animation-name': ['none'], 'transition-duration': ['0s'], 'z-index': ['auto', '0'], order: ['0'],
  'content-visibility': ['visible'], 'column-count': ['auto', '1'], zoom: ['1', 'normal'],
  visibility: ['visible'], 'text-decoration-line': ['none'], 'background-clip': ['border-box'],
};

function checkStyle(el: HTMLElement, s: CSSStyleDeclaration, view: Window, id: string) {
  for (const [key, allowed] of Object.entries(defaults)) {
    const value = s.getPropertyValue(key);
    if (value && !allowed.includes(value)) fail(id, `unsupported ${key}: ${value}`);
  }
  if (!['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'flow-root'].includes(s.display)) fail(id, `unsupported display: ${s.display}`);
  if (s.position === 'fixed' || s.position === 'sticky') fail(id, `unsupported position: ${s.position}`);
  if (el.localName !== 'img' && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) fail(id, 'overflow clipping/scrolling');
  for (const pseudo of ['::before', '::after']) {
    const {content} = view.getComputedStyle(el, pseudo);
    if (content && content !== 'none' && content !== 'normal') fail(id, `generated ${pseudo} content`);
  }
}

function imageURL(img: HTMLImageElement, id: string): string {
  const url = new URL(img.currentSrc || img.src, img.ownerDocument.baseURI);
  if (!/^https?:$/.test(url.protocol) || url.origin !== img.ownerDocument.defaultView!.location.origin || url.username || url.password) fail(id, 'image requires a same-origin HTTP(S) URL');
  if (!img.complete || !img.naturalWidth || !img.naturalHeight) fail(id, 'image is not loaded');
  return url.href;
}

/** Snapshot a mounted region. Layout is measured in CSS pixels. Rectangles may contain other boxes;
 * single-line Arial text and decoded same-origin images are leaves. Child origins are parent-local.
 * Throws before publishing any boxes when a style, resource or DOM budget is unsupported. */
export function captureRegion(root: HTMLElement): readonly CapturedBox[] {
  const doc = root.ownerDocument, view = doc.defaultView;
  if (!view || !root.isConnected) fail('root', 'region must be mounted');
  const boxes: CapturedBox[] = [], ids = new Set<string>();
  let characters = 0, domNodes = 1;
  function visit(el: HTMLElement, parentId: string | null, parentBounds: DOMRect | null, depth: number) {
    const id = el.getAttribute('data-motion-id');
    if (!id || !id.trim() || id !== id.trim() || id.length > 128) fail(el.localName, 'missing or invalid data-motion-id');
    if (id.startsWith('@internal/')) fail(id, 'reserved motion ID');
    if (ids.has(id)) fail(id, 'duplicate data-motion-id');
    ids.add(id);
    if (ids.size > maxElements || depth > maxDepth) fail(id, 'element/depth budget exceeded');
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !tags.has(el.localName)) fail(id, `unsupported element ${el.localName}`);
    if (el.shadowRoot || el.isContentEditable || el.hasAttribute('tabindex') || el.matches('[role="button"], [role="link"], [draggable="true"]') || Array.from(el.attributes).some(a => a.name.startsWith('on'))) fail(id, 'interactive or shadow content');
    const s = view!.getComputedStyle(el);
    checkStyle(el, s, view!, id);
    domNodes += el.childNodes.length;
    if (domNodes > maxDomNodes) fail(id, 'DOM node budget exceeded');
    let raw = '';
    for (const node of el.childNodes) {
      if (node.nodeType !== 3) continue;
      const data = (node as Text).data;
      characters += data.length;
      if (characters > maxText) fail(id, 'text budget exceeded');
      raw += data;
    }
    const text = raw.replace(/[\t\n\r\f ]+/g, ' ').replace(/^ | $/g, '');
    if (el.childElementCount && text) fail(id, 'mixed text and element children');
    const type = el.localName === 'img' ? 'image' : text ? 'text' : 'rect';
    if (parentId === null && type !== 'rect') fail(id, 'region root must be a rectangle');
    const corners = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
    if (corners.some(value => value !== corners[0])) fail(id, 'unequal corner radii');
    const radius = px(corners[0], id), fill = color(s.backgroundColor, id, true);
    if (type !== 'rect' && (fill !== -1 || radius !== 0)) fail(id, 'use a separate rectangle for a leaf background or radius');
    let bounds = el.getBoundingClientRect(), src = '', ink = 0, fontSize = 0;
    let lines: readonly TextLine[] | undefined;
    let imageFrame: ImageFrame | undefined;
    if (el.getClientRects().length !== 1) fail(id, 'hidden or fragmented element');
    if (type === 'text') {
      const family = s.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
      if (family !== 'arial' || !['400', 'normal'].includes(s.fontWeight) || s.fontStyle !== 'normal' || s.textTransform !== 'none' || !['normal','0px'].includes(s.letterSpacing) || !['normal','0px'].includes(s.wordSpacing) || !['normal', 'nowrap'].includes(s.whiteSpace) || s.direction !== 'ltr') fail(id, 'requires single-line normal Arial text');
      const range = doc.createRange();
      range.selectNodeContents(el);
      const rects = range.getClientRects();
      bounds = range.getBoundingClientRect();
      if (s.whiteSpace === 'normal' && s.display === 'block') {
        if (rects.length === 1) {
          lines = [{ text, x: 0, y: 0, width: bounds.width, height: bounds.height }];
        } else if (rects.length && el.childNodes.length === 1 && el.firstChild?.nodeType === 3) {
          lines = measureTextLines(el.firstChild as Text, range, rects, bounds);
        } else fail(id, 'wrapped paragraphs require one plain text node');
      } else if (rects.length !== 1) fail(id, 'fragmented inline text');
      ink = color(s.color, id, false); fontSize = px(s.fontSize, id);
    } else if (type === 'image') {
      if ([s.paddingTop, s.paddingBottom, s.paddingLeft, s.paddingRight].some(v => v !== '0px')) fail(id, 'image requires zero padding');
      const img = el as HTMLImageElement;
      src = imageURL(img, id);
      try {
        imageFrame = fitImage(bounds, img.naturalWidth, img.naturalHeight, s.objectFit, s.objectPosition || '50% 50%');
      } catch (error) { fail(id, error instanceof Error ? error.message : 'Invalid image geometry'); }
    }
    if (![bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) fail(id, 'empty or invalid measured bounds');
    const opacity = Number(s.opacity);
    boxes.push(Object.freeze({id, parentId, type, x: parentBounds ? bounds.left - parentBounds.left : 0, y: parentBounds ? bounds.top - parentBounds.top : 0,
      ...(lines ? { lines: Object.freeze(lines) } : {}),
      ...(imageFrame ? { imageFrame } : {}),
      width: bounds.width, height: bounds.height, radius: Math.min(radius, bounds.width / 2, bounds.height / 2), fill, color: ink, fontSize, text, src,
      opacity: el === root && opacity === 0 ? 1 : opacity}));
    for (const child of el.children) visit(child as HTMLElement, id, bounds, depth + 1);
  }
  visit(root, null, null, 1);
  return Object.freeze(boxes);
}
