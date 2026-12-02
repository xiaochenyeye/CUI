import { autoDetectRenderer, Container, Graphics, Rectangle, RendererType, Sprite, Text, Texture } from 'pixi.js';
import type { UINode } from '@gpu-ui/scene';
import type { Renderer, RendererInitOptions, RendererStats } from '@gpu-ui/renderer-core';
import { describePixiCapabilities, type PixiRendererCapabilities } from './capabilities';
export type { PixiRendererCapabilities } from './capabilities';

type PixiBackend = Awaited<ReturnType<typeof autoDetectRenderer>>;
interface Entry {
  object: Container; paintKey?: string; hitKey?: string; source?: string; texture?: Texture;
  image?: HTMLImageElement; generation: number; mask?: Graphics; maskKey?: string;
}
const pointerEvents = ['pointerdown', 'pointerup', 'pointerupoutside', 'pointercancel', 'pointermove', 'pointerover', 'pointerout', 'pointertap', 'click'] as const;

/** Retained Pixi adapter. Call render after scene mutations, including animation ticks. */
export class PixiRenderer implements Renderer {
  constructor(private readonly decodedImage?: (url: string) => HTMLImageElement | undefined) {}

  private backend: PixiBackend | undefined;
  private stage = new Container();
  private entries = new Map<UINode, Entry>();
  private nativeEvents = true;
  private epoch = 0;
  private initializing = false;
  private info = describePixiCapabilities();
  readonly stats: RendererStats = { nodes: 0, graphicsRedraws: 0 };
  get capabilities(): PixiRendererCapabilities { return this.info; }

  async init(options: RendererInitOptions): Promise<void> {
    if (this.backend || this.initializing) throw new Error('Renderer already initialized');
    this.initializing = true;
    this.nativeEvents = options.nativeEvents !== false;
    const epoch = this.epoch;
    let backend: PixiBackend | undefined;
    try {
      backend = await autoDetectRenderer({
        canvas: options.canvas, width: options.width, height: options.height,
        resolution: options.resolution, autoDensity: true, antialias: true,
        ...(this.decodedImage ? { backgroundAlpha: 0 } : {}),
        preference: options.backend, preferWebGLVersion: 2,
      });
      if (epoch !== this.epoch) throw new Error('Renderer initialization cancelled');
      if (options.backend === 'webgpu') {
        if (backend.type !== RendererType.WEBGPU) throw new Error('WebGPU requested but unavailable; fallback is disabled');
        const device = (backend as PixiBackend & { gpu?: { device?: { createCommandEncoder?: unknown; queue?: { submit?: unknown } } } }).gpu?.device;
        if (typeof device?.createCommandEncoder !== 'function' || typeof device.queue?.submit !== 'function') {
          throw new Error('WebGPU renderer did not initialize a GPU device');
        }
      } else {
        const gl = (backend as PixiBackend & { gl?: WebGLRenderingContext }).gl;
        const version = gl?.getParameter(gl.VERSION) as unknown;
        if (backend.type !== RendererType.WEBGL || typeof version !== 'string' || !/^WebGL 2(?:\.0)?\b/.test(version)) {
          throw new Error('WebGL2 is required; WebGL1 fallback is disabled');
        }
      }
      const info = describePixiCapabilities(backend, options.backend);
      this.backend = backend;
      this.info = info;
    } catch (error) {
      backend?.destroy();
      throw error;
    } finally { this.initializing = false; }
  }
  resize(width: number, height: number, resolution: number): void {
    if (!this.backend) throw new Error('Renderer not initialized');
    this.backend.resize(width, height, resolution);
  }
  render(root: UINode): void {
    if (!this.backend) throw new Error('Renderer not initialized');
    const live = new Set<UINode>();
    this.stats.graphicsRedraws = 0;
    const sync = (node: UINode, parent: Container, index: number): void => {
      if (node.destroyed) return;
      live.add(node);
      let entry = this.entries.get(node);
      if (!entry) {
        const object = node.type === 'rect' ? new Graphics()
          : node.type === 'text' ? new Text({ text: node.text, ...(this.decodedImage ? { resolution: 2, roundPixels: true } : {}) })
          : node.type === 'image' ? new Sprite(Texture.EMPTY) : new Container();
        entry = { object, generation: 0 };
        this.entries.set(node, entry);
        for (const type of pointerEvents) object.on(type, event => {
          // Pixi bubbles through its own tree; the scene graph performs bubbling once.
          event.stopPropagation();
          if (!this.nativeEvents) return;
          for (let current: UINode | null = node; current; current = current.parent) {
            if (current.eventBlocked || current.renderSuppressed) return;
          }
          node.emit(type, { originalEvent: event, global: event.global, pointerId: event.pointerId });
        });
      }
      const object = entry.object;
      if (object.parent !== parent) parent.addChild(object);
      if (parent.getChildIndex(object) !== index) parent.setChildIndex(object, index);
      object.position.set(node.layout.x + node.transform.x, node.layout.y + node.transform.y);
      object.scale.set(node.transform.scaleX, node.transform.scaleY);
      object.rotation = node.transform.rotation;
      object.alpha = node.opacity;
      object.visible = node.visible && !node.renderSuppressed;
      object.zIndex = node.zIndex;
      object.eventMode = !this.nativeEvents || node.eventBlocked || node.renderSuppressed ? 'none'
        : node.interactive && !node.disabled ? 'static' : 'passive';
      const hitKey = `${node.interactive}/${node.layout.width}/${node.layout.height}`;
      if (entry.hitKey !== hitKey) {
        object.hitArea = node.interactive ? new Rectangle(0, 0, node.layout.width, node.layout.height) : null;
        entry.hitKey = hitKey;
      }
      if (node.type === 'rect') {
        const key = `${node.layout.width}/${node.layout.height}/${node.style.radius}/${node.style.fill}/${node.border?.width}/${node.border?.color}`;
        if (entry.paintKey !== key) {
          const graphics = object as Graphics;
          const { width, height } = node.layout;
          graphics.clear();
          if (node.style.fill >= 0) graphics.roundRect(0, 0, width, height, node.style.radius).fill(node.style.fill);
          if (node.border) {
            graphics.roundRect(0, 0, width, height, node.style.radius).fill(node.border.color);
            const inset = node.border.width;
            if (width > inset * 2 && height > inset * 2) {
              graphics.roundRect(inset, inset, width - inset * 2, height - inset * 2, Math.max(0, node.style.radius - inset)).cut();
            }
          }
          entry.paintKey = key;
          this.stats.graphicsRedraws++;
        }
      } else if (node.type === 'text') {
        const text = object as Text;
        if (text.text !== node.text) text.text = node.text;
        if (text.style.fontSize !== node.style.fontSize) text.style.fontSize = node.style.fontSize;
        if (text.style.fill !== node.style.color) text.style.fill = node.style.color;
      } else if (node.type === 'image') {
        if (entry.source !== node.src) this.loadImage(node, entry);
        object.width = node.layout.width;
        object.height = node.layout.height;
        // Sprite width/height setters encode dimensions in scale; preserve node transforms.
        object.scale.x = Math.abs(object.scale.x) * node.transform.scaleX;
        object.scale.y = Math.abs(object.scale.y) * node.transform.scaleY;
      }
      this.syncMask(node, entry);
      let childIndex = 0;
      for (const child of node.children) {
        if (!child.destroyed) sync(child, object, childIndex++);
      }
      object.sortableChildren = true;
      object.sortChildren();
      // The mask is renderer-owned, not a scene child. Keep it outside scene index ordering,
      // including after zIndex sorting and scene-child reparenting on subsequent frames.
      if (entry.mask && object.getChildIndex(entry.mask) !== object.children.length - 1) {
        object.setChildIndex(entry.mask, object.children.length - 1);
      }
    };
    sync(root, this.stage, 0);
    for (const [node, entry] of this.entries) if (!live.has(node)) {
      this.release(entry); this.entries.delete(node);
    }
    this.stats.nodes = live.size;
    this.backend.render({ container: this.stage });
  }
  private syncMask(node: UINode, entry: Entry): void {
    if (!node.clip) { this.releaseMask(entry); return; }
    if (!entry.mask) {
      const mask = new Graphics();
      mask.eventMode = 'none';
      // Pixi can sort again during collection; keep the mask last in that pass too.
      mask.zIndex = Infinity;
      entry.object.addChild(mask);
      entry.object.mask = mask;
      entry.mask = mask;
    }
    const width = Math.max(0, node.layout.width), height = Math.max(0, node.layout.height);
    const radius = Math.max(0, Math.min(node.style.radius, width / 2, height / 2));
    const key = `${width}/${height}/${radius}`;
    if (entry.maskKey !== key) {
      entry.mask.clear().roundRect(0, 0, width, height, radius).fill(0xffffff);
      entry.maskKey = key;
      this.stats.graphicsRedraws++;
    }
  }
  private releaseMask(entry: Entry): void {
    if (!entry.mask) return;
    entry.object.mask = null;
    entry.mask.removeFromParent();
    entry.mask.destroy();
    entry.mask = undefined;
    entry.maskKey = undefined;
  }
  private loadImage(node: UINode, entry: Entry): void {
    entry.generation++;
    const generation = entry.generation;
    if (entry.image) { entry.image.onload = null; entry.image.onerror = null; entry.image.src = ''; entry.image = undefined; }
    (entry.object as Sprite).texture = Texture.EMPTY;
    entry.texture?.destroy(true);
    entry.texture = undefined;
    entry.source = node.src;
    if (!node.src) return;
    if (this.decodedImage) {
      const decoded = this.decodedImage(node.src);
      if (!decoded?.complete || !decoded.naturalWidth) throw new Error('Image is unavailable for this frame');
      const { naturalWidth: width, naturalHeight: height } = decoded;
      if (width * height > 4_194_304 || Math.max(width, height) > 4096) throw new Error('Image exceeds texture budget');
      const pixels = document.createElement('canvas');
      pixels.width = width;
      pixels.height = height;
      const context = pixels.getContext('2d');
      if (!context) throw new Error('Image rasterization unavailable');
      context.drawImage(decoded, 0, 0, width, height);
      entry.texture = Texture.from(pixels, true);
      (entry.object as Sprite).texture = entry.texture;
      return;
    }
    const image = new Image();
    entry.image = image;
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (entry.generation !== generation || this.entries.get(node) !== entry || node.destroyed || node.src !== entry.source) return;
      // Every entry owns its source and texture; never destroy Pixi's shared Assets cache.
      const texture = Texture.from(image, true);
      entry.texture = texture;
      (entry.object as Sprite).texture = texture;
      image.onload = null; image.onerror = null;
    };
    image.onerror = () => {
      if (entry.generation === generation && this.entries.get(node) === entry) {
        node.emit('textureerror', { src: entry.source });
      }
    };
    image.src = node.src;
  }
  private release(entry: Entry): void {
    entry.generation++;
    if (entry.image) { entry.image.onload = null; entry.image.onerror = null; entry.image.src = ''; }
    this.releaseMask(entry);
    entry.object.removeFromParent();
    // Other entries may still reference descendants during reparenting or pruning.
    entry.object.removeChildren();
    entry.object.destroy();
    entry.texture?.destroy(true);
  }
  destroy(): void {
    this.epoch++;
    for (const entry of this.entries.values()) this.release(entry);
    this.entries.clear();
    this.stage.removeChildren();
    this.backend?.destroy();
    this.backend = undefined;
    this.info = describePixiCapabilities();
    this.stats.nodes = 0;
  }
}
