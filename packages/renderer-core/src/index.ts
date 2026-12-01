import type { UINode } from '@gpu-ui/scene';

export type RendererBackend = 'webgl' | 'webgpu';
export interface RendererInitOptions {
  canvas: HTMLCanvasElement; width: number; height: number; resolution: number; backend: RendererBackend; nativeEvents?: boolean;
}
/** True means this adapter exposes the documented feature on its initialized backend.
 * Unknown means it has not been established; consumers must not treat it as supported.
 */
export type RendererFeatureSupport = boolean | 'unknown';

/** Describes renderer features only; it does not validate motion documents or properties. */
export interface RendererFeatureCapabilities {
  /** Whether this renderer is currently backed by WebGL, not device-wide availability. */
  readonly webgl: RendererFeatureSupport;
  /** Whether this renderer is currently backed by WebGPU, not device-wide availability. */
  readonly webgpu: RendererFeatureSupport;
  /** Solid rectangles with optional rounded corners. */
  readonly graphics: RendererFeatureSupport;
  /** Scene translation, scale and rotation. */
  readonly transforms: RendererFeatureSupport;
  readonly opacity: RendererFeatureSupport;
  /** User-supplied shaders, rather than shaders used internally by a backend. */
  readonly shaders: RendererFeatureSupport;
  /** Adapter-exposed filter effects; does not imply support for every backend filter. */
  readonly filters: RendererFeatureSupport;
  /** Clipping to a node's rectangular or rounded layout box. */
  readonly clipping: RendererFeatureSupport;
  /** Plain scene text with font size and solid color; not arbitrary text effects. */
  readonly text: RendererFeatureSupport;
  /** HTML image sprites; not every codec, URL, or external asset's availability. */
  readonly images: RendererFeatureSupport;
  /** Renderer-native geometry/path morphing, independent of numeric scene updates. */
  readonly morph: RendererFeatureSupport;
}

export interface RendererCapabilities {
  readonly backend: string;
  readonly webglVersion?: number;
  /** Version of this capability-report format, independent of any motion IR schema. */
  readonly capabilitySchemaVersion?: '1.0';
  readonly renderer?: { readonly name: string; readonly version: string };
  /** Optional for existing adapters. Missing capabilities must be treated as unknown. */
  readonly capabilities?: RendererFeatureCapabilities;
}
export interface RendererStats { nodes: number; graphicsRedraws: number }
export interface Renderer {
  readonly capabilities: RendererCapabilities;
  readonly stats?: RendererStats;
  init(options: RendererInitOptions): Promise<void>;
  resize(width: number, height: number, resolution: number): void;
  render(root: UINode): void;
  destroy(): void;
}
