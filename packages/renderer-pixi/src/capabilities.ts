import { DOMAdapter, VERSION } from 'pixi.js';
import type { RendererCapabilities, RendererFeatureCapabilities, RendererFeatureSupport } from '@gpu-ui/renderer-core';

type Backend = 'webgl' | 'webgpu';
type ProbeRecord = Record<string, unknown>;

export interface PixiRendererCapabilities extends RendererCapabilities {
  readonly capabilitySchemaVersion: '1.0';
  readonly renderer: { readonly name: 'pixi.js'; readonly version: string };
  readonly capabilities: RendererFeatureCapabilities;
}

const identity = Object.freeze({ name: 'pixi.js' as const, version: VERSION });
const record = (value: unknown): ProbeRecord | undefined => value !== null && typeof value === 'object' ? value as ProbeRecord : undefined;
const methods = (value: unknown, ...names: string[]): boolean => {
  const object = record(value);
  return !!object && names.every(name => typeof object[name] === 'function');
};
const probe = (check: () => boolean): RendererFeatureSupport => {
  try { return check(); } catch { return 'unknown'; }
};
const all = (...values: RendererFeatureSupport[]): RendererFeatureSupport => values.includes(false) ? false : values.includes('unknown') ? 'unknown' : true;

function textContextSupport(): RendererFeatureSupport {
  return probe(() => {
    // Use Pixi's configured environment, including worker/custom adapters. Do not create a GPU texture.
    const canvas = DOMAdapter.get().createCanvas(1, 1);
    return methods(canvas.getContext('2d'), 'measureText', 'fillText', 'clearRect');
  });
}

/** Inspect the initialized renderer's registered routes, rather than infer features from its type.
 * These checks establish the limited scene features documented by renderer-core, not every Pixi effect.
 */
export function describePixiCapabilities(value?: unknown, backend?: Backend): PixiRendererCapabilities {
  let graphics: RendererFeatureSupport = 'unknown', transforms: RendererFeatureSupport = 'unknown';
  let clipping: RendererFeatureSupport = 'unknown', text: RendererFeatureSupport = 'unknown', images: RendererFeatureSupport = 'unknown';
  if (value && backend) {
    const renderer = record(value)!;
    const pipe = (name: string): unknown => record(renderer.renderPipes)?.[name];
    const batch = probe(() => methods(pipe('batch'), 'addToBatch', 'break'));
    graphics = all(batch, probe(() => methods(pipe('graphics'), 'addRenderable', 'updateRenderable')
      && methods(renderer.graphicsContext, 'updateGpuContext')));
    transforms = probe(() => methods(pipe('renderGroup'), 'execute') && methods(renderer.globalUniforms, 'push', 'pop'));
    clipping = all(graphics, probe(() => methods(pipe('stencilMask'), 'push', 'pop', 'execute')
      && methods(pipe('blendMode'), 'setBlendMode') && methods(renderer.stencil, 'setStencilMode')
      && methods(renderer.colorMask, 'setMask') && methods(renderer.renderTarget, 'ensureDepthStencil')));
    const textures = probe(() => methods(renderer.texture, 'initSource'));
    const textPipeline = all(batch, textures, probe(() => methods(pipe('text'), 'addRenderable', 'updateRenderable')
      && methods(renderer.canvasText, 'getManagedTexture')));
    text = textPipeline === false ? false : all(textPipeline, textContextSupport());
    images = all(batch, textures, probe(() => methods(pipe('sprite'), 'addRenderable', 'updateRenderable') && typeof Image === 'function'));
  }
  const capabilities: RendererFeatureCapabilities = Object.freeze({
    webgl: backend ? backend === 'webgl' : 'unknown',
    webgpu: backend ? backend === 'webgpu' : 'unknown',
    graphics, transforms, opacity: transforms, clipping, text, images,
    // No scene API in this adapter exposes custom shaders, filters, or native geometry morphing.
    shaders: false, filters: false, morph: false,
  });
  return Object.freeze({
    backend: backend ?? 'uninitialized', ...(backend === 'webgl' ? { webglVersion: 2 } : {}),
    capabilitySchemaVersion: '1.0', renderer: identity, capabilities,
  });
}
