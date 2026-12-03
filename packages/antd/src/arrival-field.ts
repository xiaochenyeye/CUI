/** Build the R8 arrival texture from the finite landing records produced by sampleEndpoints. */
export function arrivalField(data: Float32Array, width: number, height: number, start: number) {
  const grid = new Uint8Array(width * height);
  const xs = Float64Array.from({ length: width }, (_, x) => (x + .5) / width);
  const ys = Float64Array.from({ length: height }, (_, y) => (y + .5) / height);
  const capacity = data.length / 12;
  const u = new Float64Array(capacity), v = new Float64Array(capacity), base = new Float64Array(capacity);
  let count = 0;
  for (let i = 0; i < data.length; i += 12) {
    if (data[i + 8] === 1) continue;
    u[count] = data[i + 2];
    v[count] = data[i + 3];
    base[count++] = data[i + 5] * .72;
  }

  const candidates = new Uint32Array(count), lower = new Float64Array(count);
  const tile = 6;
  for (let y = 0; y < height; y += tile) for (let x = 0; x < width; x += tile) {
    const endX = Math.min(x + tile, width), endY = Math.min(y + tile, height);
    const left = xs[x], right = xs[endX - 1], top = ys[y], bottom = ys[endY - 1];
    let upper = 1, size = 0;
    for (let i = 0; i < count; i++) {
      // Nearest and farthest points on the tile's texel-center rectangle bound
      // this landing's value at every texel, in the original distance metric.
      const dx = Math.max(left - u[i], u[i] - right, 0);
      const dy = Math.max(top - v[i], v[i] - bottom, 0);
      const nearest = base[i] + 1.5 * Math.sqrt(dx * dx + dy * dy);
      if (nearest >= upper) continue;
      lower[size] = nearest;
      candidates[size++] = i;
      const fx = Math.max(right - u[i], u[i] - left);
      const fy = Math.max(bottom - v[i], v[i] - top);
      upper = Math.min(upper, base[i] + 1.5 * Math.sqrt(fx * fx + fy * fy));
    }
    // Retain ties: the landing that established upper may attain it everywhere.
    let kept = 0;
    for (let j = 0; j < size; j++) if (lower[j] <= upper) candidates[kept++] = candidates[j];
    for (let py = y; py < endY; py++) for (let px = x; px < endX; px++) {
      let earliest = 1;
      for (let j = 0; j < kept; j++) {
        const i = candidates[j], dx = xs[px] - u[i], dy = ys[py] - v[i];
        earliest = Math.min(earliest, base[i] + 1.5 * Math.sqrt(dx * dx + dy * dy));
      }
      grid[py * width + px] = Math.round(255 * Math.min(.74, start * .52 + earliest * .63));
    }
  }
  return grid;
}
