import { defineMotion, type EasingSpec, type MotionDocument, type MotionProperty, type TimelineTrack } from '@gpu-ui/motion-ir';
import type { MorphGeometry } from './geometry';

export interface CreateMorphDocumentOptions {
  id: string; surfaceId: string; sourceContentId: string; targetContentId: string;
  from: MorphGeometry; to: MorphGeometry; duration: number; easing?: EasingSpec;
  backdropId?: string; backdropFrom?: number; backdropTo?: number;
}

/** Compile morphing into ordinary, validated IR 1.1 tracks consumed by MotionRuntime. */
export function createMorphDocument(options: CreateMorphDocumentOptions): MotionDocument {
  const { id, surfaceId, sourceContentId, targetContentId, from, to, duration,
    easing = { type: 'preset', name: 'easeInOut' }, backdropId, backdropFrom = 0, backdropTo = 0.55 } = options;
  const targets = [
    { id: 'surface', selector: { type: 'componentId' as const, value: surfaceId } },
    { id: 'sourceContent', selector: { type: 'componentId' as const, value: sourceContentId } },
    { id: 'targetContent', selector: { type: 'componentId' as const, value: targetContentId } },
  ];
  const timeline: TimelineTrack[] = [];
  const add = (targetId: string, property: MotionProperty, values: Array<[number, number]>) => {
    timeline.push({ id: `${targetId}:${property}`, targetId, property,
      keyframes: values.map(([at, value]) => ({ at, value })) });
  };
  const properties: Array<[MotionProperty, keyof MorphGeometry]> = [
    ['transform.x', 'x'], ['transform.y', 'y'], ['bounds.width', 'width'], ['bounds.height', 'height'],
    ['radius', 'radius'], ['fill.color', 'fill'], ['opacity', 'opacity'],
  ];
  for (const [property, key] of properties) add('surface', property, [[0, from[key]], [1, to[key]]]);
  add('sourceContent', 'opacity', [[0, 1], [0.25, 0], [1, 0]]);
  add('targetContent', 'opacity', [[0, 0], [0.35, 0], [0.85, 1], [1, 1]]);
  if (backdropId !== undefined) {
    targets.push({ id: 'backdrop', selector: { type: 'componentId', value: backdropId } });
    add('backdrop', 'opacity', [[0, backdropFrom], [1, backdropTo]]);
  }
  return defineMotion({ schemaVersion: '1.1', id, name: 'Morph transition', metadata: { source: 'manual' },
    defaults: { duration, easing }, targets, timeline });
}
