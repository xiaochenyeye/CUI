export function createMeteorArt(layer: HTMLElement, geometry: {
  launchX: number; launchY: number; hitX: number; hitY: number; width: number; height: number;
}): { flight(duration: number): Animation; explode(duration: number): void };
