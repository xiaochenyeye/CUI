import { describe, expect, it } from 'vitest';
import { captureRegion } from './capture';

// Synthetic CSSOM values keep validation tests independent of browser fonts and device pixels.
const base = {
  display: 'block', overflowX: 'visible', overflowY: 'visible', content: 'normal',
  backgroundColor: 'rgba(0, 0, 0, 0)', opacity: '1', borderTopLeftRadius: '0px', borderTopRightRadius: '0px',
  borderBottomLeftRadius: '0px', borderBottomRightRadius: '0px', fontFamily: 'Arial, sans-serif', fontWeight: '400',
  fontStyle: 'normal', fontSize: '16px', textTransform: 'none', letterSpacing: 'normal', wordSpacing: '0px',
  whiteSpace: 'normal', direction: 'ltr', color: 'rgb(17, 34, 51)', objectFit: 'fill', paddingTop: '0px',
  paddingBottom: '0px', paddingLeft: '0px', paddingRight: '0px',
};
interface StubBox {
  style: Record<string, string>;
  bounds: {left: number; top: number; width: number; height: number};
  children: StubBox[];
  currentSrc: string;
  complete: boolean;
}
function box(id: string, localName = 'div', content = ''): StubBox {
  const children: StubBox[] = [];
  const style: Record<string, string> = { ...base };
  const bounds = {left: 14, top: 20, width: 200, height: 100};
  const element = {
    id, localName, namespaceURI: 'http://www.w3.org/1999/xhtml', style, bounds, children, attributes: [], isConnected: true,
    currentSrc: 'https://example.test/example.svg', naturalWidth: 30, naturalHeight: 40, complete: true,
    get childNodes(): unknown[] { return [...(content ? [{nodeType: 3, data: content}] : []), ...children]; },
    get childElementCount() { return children.length; },
    getAttribute: () => id, hasAttribute: () => false, matches: () => false,
    getClientRects: () => [bounds], getBoundingClientRect: () => bounds,
    ownerDocument: {
      baseURI: 'https://example.test/', defaultView: {
        location: {origin: 'https://example.test'},
        getComputedStyle: (el: {style: Record<string, string>}, pseudo?: string) => pseudo ? {content: 'none'} : {...el.style, getPropertyValue: (p: string) => el.style[p] || ''},
      },
      createRange: () => {
        let measured = bounds;
        return {
          selectNodeContents: (target: StubBox) => { measured = target.bounds; },
          getClientRects: () => [measured],
          getBoundingClientRect: () => ({...measured, left: measured.left + 3, top: measured.top + 2, width: 70, height: 18}),
        };
      },
    },
  };
  return element;
}
function capture(input: ReturnType<typeof box>) { return captureRegion(input as unknown as HTMLElement); }

describe('captureRegion', () => {
  it('measures a frozen preorder snapshot in parent coordinates, using the text range', () => {
    const root = box('card', 'article'), section = box('body'), title = box('title', 'h2', '  Two    words ');
    root.style.opacity = '0'; root.style.backgroundColor = 'rgb(255, 16, 128)';
    section.style.opacity = '0.5'; section.bounds.left += 20; section.bounds.top += 10;
    title.bounds.left = 40; title.bounds.top = 49;
    root.children.push(section); section.children.push(title);
    const result = capture(root);
    expect(result).toMatchObject([
      {id:'card', type:'rect', parentId:null, x:0, y:0, opacity:1, fill:0xff1080},
      {id:'body', parentId:'card', x:20, y:10, fill:-1, opacity:0.5},
      {id:'title', parentId:'body', type:'text', text:'Two words', x:9, y:21, width:70, height:18, color:0x112233, fontSize:16},
    ]);
    expect(Object.isFrozen(result) && result.every(Object.isFrozen)).toBe(true);
  });
  it('accepts loaded same-origin images and rejects external, embedded and unloaded images', () => {
    const root = box('card'), img = box('poster', 'img'); root.children.push(img);
    expect(capture(root)[1]).toMatchObject({type:'image',src:img.currentSrc});
    img.complete = false; expect(() => capture(root)).toThrow(/not loaded/); img.complete = true;
    for (const url of ['data:image/png;base64,AA==','https://cdn.test/a.jpg','https://user@example.test/a']) {
      img.currentSrc = url; expect(() => capture(root)).toThrow(/same-origin/);
    }
  });
  it('diagnoses duplicate or missing IDs, unsupported tags and mixed content', () => {
    const root = box('card');
    for (const [child, error] of [[box('card'), /duplicate/], [box(''), /missing/], [box('control','button'), /unsupported element/]] as const) {
      root.children[0] = child; expect(() => capture(root)).toThrow(error);
    }
    const mixed = box('mixed', 'p', 'words'); mixed.children.push(box('part')); root.children[0] = mixed;
    expect(() => capture(root)).toThrow(/mixed/);
  });
  it('rejects unsupported paint and text styles, including partially transparent fill', () => {
    const root = box('card'), label = box('text', 'span', 'Name'); root.children.push(label);
    for (const [key,value] of Object.entries({'background-image':'url("a")','backgroundColor':'rgba(0, 0, 0, 0.5)', transform:'matrix(1,0,0,1,0,0)', fontWeight:'700', borderTopLeftRadius:'12px'})) {
      const previous = label.style[key]; label.style[key] = value; expect(() => capture(root)).toThrow(/\[text\]/); label.style[key] = previous;
    }
  });
  it('enforces depth, element and text budgets', () => {
    const root = box('card'); let nested = root;
    for (let i=0;i<25;i++) {const next = box(`child${i}`); nested.children.push(next); nested = next;}
    expect(() => capture(root)).toThrow(/budget/);
    root.children.length = 0; root.children.push(...Array.from({length:256}, (_, i) => box(`item${i}`)));
    expect(() => capture(root)).toThrow(/budget/);
    root.children.length = 0; root.children.push(box('text','span','A'.repeat(16_385)));
    expect(() => capture(root)).toThrow(/budget/);
  });
});
