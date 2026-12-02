import { fail } from './diagnostics';
import type { TextLine } from './text-lines';
import { createMeasurementCache, measureText, type MeasurementCache } from './text-cache';
export { createMeasurementCache, type MeasurementCache } from './text-cache';

import { fitImage, type ImageFrame } from './image-fit';

export interface CapturedBox {
  readonly markers?: { readonly entity?: string; readonly shared?: string; readonly enter?: true };
  /** Clip descendants to this rectangle, using its existing uniform radius. */
  readonly clip?: true;
  readonly border?: Readonly<{ width: number; color: number }>;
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

function color(value: string, id: string, allowTransparent: boolean, property = allowTransparent ? 'background-color' : 'color'): number {
  if (allowTransparent && (value === 'transparent' || /^rgba\(\d+,\s*\d+,\s*\d+,\s*0\)$/.test(value))) return -1;
  const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value);
  if (!rgb || rgb.slice(1).some(channel => Number(channel) > 255)) fail(id, 'UNSUPPORTED_CSS', `unsupported color ${value}`, property);
  return Number(rgb[1]) * 65536 + Number(rgb[2]) * 256 + Number(rgb[3]);
}

// Computed CSS serializes supported dimensions in px. Percent/elliptical corners need another geometry model.
function px(value: string, id: string, property: string): number {
  if (!/^\d+(?:\.\d+)?px$/.test(value)) fail(id, 'UNSUPPORTED_CSS', `expected pixel length, got ${value}`, property);
  return Number.parseFloat(value);
}

function borderOf(s: CSSStyleDeclaration, id: string, type: CapturedBox['type']): CapturedBox['border'] {
  const sides = ['top', 'right', 'bottom', 'left'];
  const read = (side: string, part: string) => s.getPropertyValue(`border-${side}-${part}`);
  const width = read('top', 'width') || '0px';
  for (const side of sides) {
    if ((read(side, 'width') || '0px') !== width) fail(id, 'UNSUPPORTED_CSS', 'uniform border widths required', `border-${side}-width`);
  }
  if (width === '0px') return;
  if (type !== 'rect') fail(id, 'UNSUPPORTED_CSS', 'use a separate bordered container for this leaf', 'border-width');
  const ink = read('top', 'color');
  for (const side of sides) {
    if (read(side, 'style') !== 'solid') fail(id, 'UNSUPPORTED_CSS', 'only solid borders are supported', `border-${side}-style`);
    if (read(side, 'color') !== ink) fail(id, 'UNSUPPORTED_CSS', 'uniform border colors required', `border-${side}-color`);
  }
  return Object.freeze({ width: px(width, id, 'border-width'), color: color(ink, id, false, 'border-color') });
}

const defaults: Record<string, string[]> = {
  'background-image': ['none'], 'box-shadow': ['none'], 'text-shadow': ['none'],
  'border-image-source': ['none'],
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
    if (value && !allowed.includes(value)) fail(id, 'UNSUPPORTED_CSS', `unsupported ${key}: ${value}`, key);
  }
  if (!['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'flow-root'].includes(s.display)) fail(id, 'UNSUPPORTED_CSS', `unsupported display: ${s.display}`, 'display');
  if (s.position === 'fixed' || s.position === 'sticky') fail(id, 'UNSUPPORTED_CSS', `unsupported position: ${s.position}`, 'position');
  if (el.localName !== 'img' && !(s.overflowX === s.overflowY && ['visible', 'hidden'].includes(s.overflowX))) {
    fail(id, 'UNSUPPORTED_CSS', 'only symmetric visible/hidden container overflow is supported',
      !['visible', 'hidden'].includes(s.overflowX) ? 'overflow-x' : 'overflow-y');
  }
  for (const pseudo of ['::before', '::after']) {
    const {content} = view.getComputedStyle(el, pseudo);
    if (content && content !== 'none' && content !== 'normal') fail(id, 'UNSUPPORTED_CSS', `generated ${pseudo} content`, 'content');
  }
}

function imageURL(img: HTMLImageElement, id: string): string {
  let url: URL;
  try { url = new URL(img.currentSrc || img.src, img.ownerDocument.baseURI); }
  catch (error) { fail(id, 'INVALID_RESOURCE', error instanceof Error ? error.message : 'Invalid URL', 'src', null); }
  if (!/^https?:$/.test(url.protocol) || url.origin !== img.ownerDocument.defaultView!.location.origin || url.username || url.password) fail(id, 'INVALID_RESOURCE', 'image requires a same-origin HTTP(S) URL', 'src');
  if (!img.complete || !img.naturalWidth || !img.naturalHeight) fail(id, 'INVALID_RESOURCE', 'image is not loaded', 'src');
  return url.href;
}

interface SavedBranch {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly descendants: readonly CapturedBox[];
  readonly characters: number;
  readonly domNodes: number;
}

/** Internal session state, replaced on full invalidation. */
export function createBranchCache() {
  return { entries: new WeakMap<HTMLElement, SavedBranch>(), skippedNodes: 0, skippedBranches: 0 };
}

/** Snapshot a mounted region. Layout is measured in CSS pixels. Rectangles may contain other boxes;
 * single-line Arial text and decoded same-origin images are leaves. Child origins are parent-local.
 * Throws before publishing any boxes when a style, resource or DOM budget is unsupported. */
export function captureRegion(root: HTMLElement, cache: MeasurementCache = createMeasurementCache(), changedText?: ReadonlySet<HTMLElement>, branches?: ReturnType<typeof createBranchCache>): readonly CapturedBox[] {
  // Reuse only the preceding successful capture when the caller identifies a text-only mutation.
  const nextEntries: MeasurementCache['entries'] = new WeakMap();
  const doc = root.ownerDocument, view = doc.defaultView;
  if (!view || !root.isConnected) fail(root.getAttribute('data-motion-id') || null, 'INVALID_LAYOUT', 'region must be mounted', undefined, 'root');
  const boxes: CapturedBox[] = [], ids = new Set<string>();
  let characters = 0, domNodes = 1;
  function visit(el: HTMLElement, parentId: string | null, parentBounds: DOMRect | null, depth: number, clipOwner?: HTMLElement) {
    const id = el.getAttribute('data-motion-id');
    if (!id || !id.trim() || id !== id.trim() || id.length > 128) fail(null, 'INVALID_MARKUP', 'missing or invalid data-motion-id', 'data-motion-id', el.localName);
    if (id.startsWith('@internal/')) fail(id, 'INVALID_MARKUP', 'reserved motion ID', 'data-motion-id');
    if (ids.has(id)) fail(id, 'INVALID_MARKUP', 'duplicate data-motion-id', 'data-motion-id');
    ids.add(id);
    if (ids.size > maxElements || depth > maxDepth) fail(id, 'BUDGET_EXCEEDED', 'element/depth budget exceeded');
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !tags.has(el.localName)) fail(id, 'INVALID_MARKUP', `unsupported element ${el.localName}`);
    if (el.shadowRoot || el.isContentEditable || el.hasAttribute('tabindex') || el.matches('[role="button"], [role="link"], [draggable="true"]') || Array.from(el.attributes).some(a => a.name.startsWith('on'))) fail(id, 'INVALID_MARKUP', 'interactive or shadow content');
    const s = view!.getComputedStyle(el);
    checkStyle(el, s, view!, id);
    if (clipOwner && s.position === 'absolute' && !clipOwner.contains(el.offsetParent)) {
      fail(id, 'UNSUPPORTED_CSS', 'absolute descendant has a containing block outside its clip', 'position');
    }
    domNodes += el.childNodes.length;
    if (domNodes > maxDomNodes) fail(id, 'BUDGET_EXCEEDED', 'DOM node budget exceeded');
    let raw = '';
    for (const node of el.childNodes) {
      if (node.nodeType !== 3) continue;
      const data = (node as Text).data;
      characters += data.length;
      if (characters > maxText) fail(id, 'BUDGET_EXCEEDED', 'text budget exceeded');
      raw += data;
    }
    const text = raw.replace(/[\t\n\r\f ]+/g, ' ').replace(/^ | $/g, '');
    if (el.childElementCount && text) fail(id, 'INVALID_MARKUP', 'mixed text and element children');
    const type = el.localName === 'img' ? 'image' : text ? 'text' : 'rect';
    const border = borderOf(s, id, type);
    const clip = type === 'rect' && s.overflowX === 'hidden';
    if (type === 'text' && s.overflowX === 'hidden') fail(id, 'UNSUPPORTED_CSS', 'wrap clipped text in a separate container', 'overflow-x');
    if (clip && s.display === 'inline') fail(id, 'UNSUPPORTED_CSS', 'inline overflow is not a clipping box', 'display');
    if (parentId === null && type !== 'rect') fail(id, 'INVALID_MARKUP', 'region root must be a rectangle');
    const corners = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
    if (corners.some(value => value !== corners[0])) fail(id, 'UNSUPPORTED_CSS', 'unequal corner radii', 'border-radius');
    const radius = px(corners[0], id, 'border-top-left-radius'), fill = color(s.backgroundColor, id, true);
    if (type !== 'rect' && (fill !== -1 || radius !== 0)) fail(id, 'UNSUPPORTED_CSS', 'use a separate rectangle for a leaf background or radius', fill !== -1 ? 'background-color' : 'border-radius');
    let bounds = el.getBoundingClientRect(), src = '', ink = 0, fontSize = 0;
    let lines: readonly TextLine[] | undefined;
    let imageFrame: ImageFrame | undefined;
    if (el.getClientRects().length !== 1) fail(id, 'INVALID_LAYOUT', 'hidden or fragmented element');
    if (type === 'text') {
      const family = s.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
      const textStyles: [string, boolean][] = [
        ['font-family', family === 'arial'], ['font-weight', ['400', 'normal'].includes(s.fontWeight)],
        ['font-style', s.fontStyle === 'normal'], ['text-transform', s.textTransform === 'none'],
        ['letter-spacing', ['normal','0px'].includes(s.letterSpacing)], ['word-spacing', ['normal','0px'].includes(s.wordSpacing)],
        ['white-space', ['normal', 'nowrap'].includes(s.whiteSpace)], ['direction', s.direction === 'ltr'],
      ];
      for (const [property, supported] of textStyles) {
        if (!supported) fail(id, 'UNSUPPORTED_CSS', 'requires single-line normal Arial text', property);
      }
      const previous = changedText && !changedText.has(el) ? cache.entries.get(el) : undefined;
      const measurement = measureText(el, id, raw, text, s.whiteSpace === 'normal' && s.display === 'block', cache, previous);
      nextEntries.set(el, measurement);
      ({ bounds, lines } = measurement);
      ink = color(s.color, id, false); fontSize = px(s.fontSize, id, 'font-size');
    } else if (type === 'image') {
      if ([s.paddingTop, s.paddingBottom, s.paddingLeft, s.paddingRight].some(v => v !== '0px')) fail(id, 'UNSUPPORTED_CSS', 'image requires zero padding', 'padding');
      const img = el as HTMLImageElement;
      src = imageURL(img, id);
      imageFrame = fitImage(bounds, img.naturalWidth, img.naturalHeight, s.objectFit, s.objectPosition || '50% 50%', id);
    }
    if (![bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) fail(id, 'INVALID_LAYOUT', 'empty or invalid measured bounds');
    const opacity = Number(s.opacity);
    const entity = el.hasAttribute('data-motion-entity') && el.getAttribute('data-motion-entity');
    const shared = el.hasAttribute('data-motion-shared') && el.getAttribute('data-motion-shared');
    const enter = el.hasAttribute('data-motion-enter');
    const markers = Object.freeze({
      ...(entity && entity.trim() ? { entity } : {}), ...(shared && shared.trim() ? { shared } : {}), ...(enter ? { enter: true as const } : {}),
    });
    boxes.push(Object.freeze({id, parentId, type, x: parentBounds ? bounds.left - parentBounds.left : 0, y: parentBounds ? bounds.top - parentBounds.top : 0,
      ...(Object.keys(markers).length ? { markers } : {}),
      ...(lines ? { lines: Object.freeze(lines) } : {}),
      ...(imageFrame ? { imageFrame } : {}),
      ...(clip ? { clip: true as const } : {}),
      ...(border ? { border } : {}),
      width: bounds.width, height: bounds.height, radius: Math.min(radius, bounds.width / 2, bounds.height / 2), fill, color: ink, fontSize, text, src,
      opacity: el === root && opacity === 0 ? 1 : opacity}));
    // Only direct children of the region may declare an isolated layout contract.
    // Always remeasure the boundary itself: a preceding sibling may have moved it.
    const isolated = branches && depth === 2 && type === 'rect' && el.childElementCount > 0 &&
      el.getAttribute('data-gpu-cache') === 'isolated' && s.contain === 'strict';
    if (branches && !isolated) branches.entries.delete(el);
    const saved = isolated && branches.entries.get(el);
    if (saved && changedText && saved.id === id && saved.width === bounds.width && saved.height === bounds.height &&
        characters + saved.characters <= maxText && domNodes + saved.domNodes <= maxDomNodes &&
        ids.size + saved.descendants.length <= maxElements && ![...changedText].some(target => el.contains(target))) {
      characters += saved.characters;
      domNodes += saved.domNodes;
      for (const box of saved.descendants) {
        if (ids.has(box.id)) fail(box.id, 'INVALID_MARKUP', 'duplicate data-motion-id', 'data-motion-id');
        ids.add(box.id);
        boxes.push(box);
      }
      branches.skippedNodes += saved.descendants.length;
      branches.skippedBranches++;
      return;
    }
    const start = boxes.length, initialCharacters = characters, initialDomNodes = domNodes;
    for (const child of el.children) visit(child as HTMLElement, id, bounds, depth + 1, clip ? el : clipOwner);
    if (isolated) branches.entries.set(el, { id, width: bounds.width, height: bounds.height,
      descendants: boxes.slice(start), characters: characters - initialCharacters, domNodes: domNodes - initialDomNodes });
  }
  visit(root, null, null, 1);
  cache.entries = nextEntries;
  return Object.freeze(boxes);
}
