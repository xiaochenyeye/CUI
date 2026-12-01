import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BatcherPipe, BlendModePipe, CanvasTextPipe, CanvasTextSystem, DOMAdapter, GlobalUniformSystem,
  GlColorMaskSystem, GlRenderTargetSystem, GlStencilSystem, GlTextureSystem, GraphicsContextSystem, GraphicsPipe,
  GpuColorMaskSystem, GpuRenderTargetSystem, GpuStencilSystem, GpuTextureSystem, RenderGroupPipe, SpritePipe, StencilMaskPipe,
  VERSION, WebGLRenderer, WebGPURenderer,
} from 'pixi.js';
import { PixiRenderer } from './index';

const originalAdapter = DOMAdapter.get();
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); DOMAdapter.set(originalAdapter); });

// Keep Pixi's real autoDetectRenderer and renderer classes. Replace only their GPU init hook;
// the feature routes use installed Pixi prototypes so our probes cannot invent method names.
function installRoutes(renderer: any, backend: 'webgl' | 'webgpu'): void {
  renderer.renderPipes = {
    batch: Object.create(BatcherPipe.prototype), graphics: Object.create(GraphicsPipe.prototype),
    text: Object.create(CanvasTextPipe.prototype), sprite: Object.create(SpritePipe.prototype),
    renderGroup: Object.create(RenderGroupPipe.prototype), stencilMask: Object.create(StencilMaskPipe.prototype),
    blendMode: Object.create(BlendModePipe.prototype),
  };
  renderer.graphicsContext = Object.create(GraphicsContextSystem.prototype);
  renderer.globalUniforms = Object.create(GlobalUniformSystem.prototype);
  renderer.canvasText = Object.create(CanvasTextSystem.prototype);
  renderer.texture = Object.create((backend === 'webgl' ? GlTextureSystem : GpuTextureSystem).prototype);
  renderer.stencil = Object.create((backend === 'webgl' ? GlStencilSystem : GpuStencilSystem).prototype);
  renderer.colorMask = Object.create((backend === 'webgl' ? GlColorMaskSystem : GpuColorMaskSystem).prototype);
  renderer.renderTarget = Object.create((backend === 'webgl' ? GlRenderTargetSystem : GpuRenderTargetSystem).prototype);
}

function installEnvironment(): void {
  const context = { measureText: vi.fn(), fillText: vi.fn(), clearRect: vi.fn() };
  const gl = { getContextAttributes: () => ({ stencil: true }), getExtension: () => null };
  const gpu = { requestAdapter: async () => ({ requestDevice: async () => ({}) }) };
  DOMAdapter.set({
    ...originalAdapter,
    createCanvas: () => ({ getContext: (type: string) => type === '2d' ? context : gl }) as any,
    getWebGLRenderingContext: () => class {} as any,
    getNavigator: () => ({ userAgent: 'Pixi init hook test', gpu: gpu as any }),
  });
  vi.stubGlobal('Image', class {});
}

const options = { canvas: {} as HTMLCanvasElement, width: 80, height: 60, resolution: 1 };
describe('PixiRenderer initialization with installed Pixi', () => {
  it('probes WebGL routes after the actual auto-detect init hook finishes', async () => {
    installEnvironment();
    const init = vi.spyOn(WebGLRenderer.prototype, 'init').mockImplementation(async function (this: WebGLRenderer) {
      installRoutes(this, 'webgl');
      this.gl = { VERSION: 1, getParameter: () => 'WebGL 2.0 Init Hook' } as any;
    });
    const destroy = vi.spyOn(WebGLRenderer.prototype, 'destroy').mockImplementation(() => {});
    const renderer = new PixiRenderer();
    try {
      await renderer.init({ ...options, backend: 'webgl' });
      expect(init).toHaveBeenCalledWith(expect.objectContaining({ preference: 'webgl', preferWebGLVersion: 2, canvas: options.canvas }));
      expect(renderer.capabilities.renderer).toEqual({ name: 'pixi.js', version: VERSION });
      expect(renderer.capabilities.capabilities).toEqual({
        webgl: true, webgpu: false, graphics: true, transforms: true, opacity: true, clipping: true, text: true, images: true,
        shaders: false, filters: false, morph: false,
      });
    } finally { renderer.destroy(); }
    expect(destroy).toHaveBeenCalledOnce();
  });
  it('probes WebGPU routes independently using the actual GPU renderer init hook', async () => {
    installEnvironment();
    const init = vi.spyOn(WebGPURenderer.prototype, 'init').mockImplementation(async function (this: WebGPURenderer) {
      installRoutes(this, 'webgpu');
      this.gpu = { device: { createCommandEncoder: vi.fn(), queue: { submit: vi.fn() } } } as any;
      // An installed backend can omit optional extensions. Do not inherit WebGL claims.
      delete (this.renderPipes as any).text;
      delete (this.renderPipes as any).stencilMask;
    });
    const destroy = vi.spyOn(WebGPURenderer.prototype, 'destroy').mockImplementation(() => {});
    const renderer = new PixiRenderer();
    try {
      await renderer.init({ ...options, backend: 'webgpu' });
      expect(init).toHaveBeenCalledWith(expect.objectContaining({ preference: 'webgpu' }));
      expect(renderer.capabilities.backend).toBe('webgpu');
      expect(renderer.capabilities).not.toHaveProperty('webglVersion');
      expect(renderer.capabilities.capabilities).toMatchObject({
        webgl: false, webgpu: true, graphics: true, images: true, text: false, clipping: false, shaders: false, filters: false, morph: false,
      });
    } finally { renderer.destroy(); }
    expect(destroy).toHaveBeenCalledOnce();
  });
});
