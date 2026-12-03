import { expect, it } from 'vitest';
import { arrivalField } from './arrival-field';

// Full scan from the original painter, including the order of rounding and clamping.
function baseline(data: Float32Array, width: number, height: number, start: number) {
  const grid = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let earliest = 1;
    for (let i = 0; i < data.length; i += 12) {
      if (data[i + 8] === 1) continue;
      const dx = (x + .5) / width - data[i + 2], dy = (y + .5) / height - data[i + 3];
      earliest = Math.min(earliest, data[i + 5] * .72 + 1.5 * Math.sqrt(dx * dx + dy * dy));
    }
    grid[y * width + x] = Math.round(255 * Math.min(.74, start * .52 + earliest * .63));
  }
  return grid;
}

function instances(count: number, seed: number) {
  const data = new Float32Array(count * 12);
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let i = 0; i < data.length; i += 12) {
    data[i + 2] = random();
    data[i + 3] = random();
    data[i + 5] = .51 + .27 * data[i + 3] + .15 * random();
    data[i + 8] = Math.floor(random() * 3);
  }
  return data;
}

it('matches every reference byte for mixed landings, partial tiles and sparse fields', () => {
  for (const [count, w, h] of [[0, 48, 32], [1, 1, 1], [6, 1, 19], [19, 23, 1], [420, 17, 25], [1600, 48, 32]]) {
    for (const seed of [1, 7, 0xa8bd6a11]) for (const start of [0, .24, .8]) {
      const data = instances(count, seed);
      expect(arrivalField(data, w, h, start)).toEqual(baseline(data, w, h, start));
    }
  }
});

it('matches ties, texel centers, quantization boundaries, and entirely skipped records', () => {
  const data = instances(30, 123);
  for (let i = 0; i < data.length; i += 12) {
    data[i + 2] = .5;
    data[i + 3] = .5;
    data[i + 5] = .625;
    data[i + 8] = i === 0 ? 1 : 2;
  }
  data[5] = 0;
  const threshold = ((100.5 / 255) - .625 * .72 * .63) / .52;
  for (const start of [threshold - 1e-12, threshold, threshold + 1e-12]) {
    expect(arrivalField(data, 13, 13, start)).toEqual(baseline(data, 13, 13, start));
  }
  for (let i = 8; i < data.length; i += 12) data[i] = 1;
  expect(arrivalField(data, 48, 32, 0)).toEqual(baseline(data, 48, 32, 0));
});

it.runIf(process.env.BENCH_ARRIVAL === '1')('reports paired warm arrival-field timings', () => {
  for (const count of [420, 1600]) {
    const data = instances(count, 0xa8bd6a11);
    const run = (fn: typeof baseline) => fn(data, 48, 32, .24);
    for (let i = 0; i < 12; i++) { run(baseline); run(arrivalField); }
    const samples = [[], []] as [number[], number[]];
    for (let pair = 0; pair < 31; pair++) for (const index of pair % 2 ? [1, 0] : [0, 1]) {
      const fn = index === 0 ? baseline : arrivalField;
      const before = performance.now();
      run(fn);
      samples[index].push(performance.now() - before);
    }
    const [oldMs, newMs] = samples.map(values => values.sort((a, b) => a - b)[15]);
    console.info({ count, baselineMedianMs: oldMs, optimizedMedianMs: newMs, speedup: oldMs / newMs });
  }
});
