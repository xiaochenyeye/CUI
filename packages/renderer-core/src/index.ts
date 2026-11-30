import type { UINode } from '@gpu-ui/scene';

export type RendererBackend = 'webgl' | 'webgpu';
export interface RendererInitOptions {
  canvas: HTMLCanvasElement; width: number; height: number; resolution: number; backend: RendererBackend; nativeEvents?: boolean;
}
export interface RendererCapabilities { backend: string; webglVersion?: number }
export interface RendererStats { nodes: number; graphicsRedraws: number }
export interface Renderer {
  readonly capabilities: RendererCapabilities;
  readonly stats?: RendererStats;
  init(options: RendererInitOptions): Promise<void>;
  resize(width: number, height: number, resolution: number): void;
  render(root: UINode): void;
  destroy(): void;
}
