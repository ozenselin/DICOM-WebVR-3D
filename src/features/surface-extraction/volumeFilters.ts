/**
 * Small, dependency-free 3D filters used by surface extraction (TRD §6
 * Stage D). All volumes use the CtVolume index convention
 * `x + nx * (y + ny * z)`; inputs are only read.
 */

export type Dimensions = readonly [number, number, number];

/** First index of the `line`-th line running along `axis`. */
function lineStart(line: number, [nx, ny]: Dimensions, axis: 0 | 1 | 2): number {
  if (axis === 0) return line * nx;
  if (axis === 1) {
    const x = line % nx;
    const z = Math.floor(line / nx);
    return x + nx * ny * z;
  }
  return line; // axis 2: lines are indexed by x + nx * y
}

/** Separable Gaussian blur with per-axis σ in voxels (clamped edges). */
export function gaussianBlur(
  data: Float32Array,
  dimensions: Dimensions,
  sigmaVoxels: readonly [number, number, number],
): Float32Array {
  let src = Float32Array.from(data);
  let dst = new Float32Array(data.length);
  for (const axis of [0, 1, 2] as const) {
    const kernel = gaussianKernel(sigmaVoxels[axis]);
    convolveAlong(src, dst, dimensions, axis, kernel);
    [src, dst] = [dst, src];
  }
  return src;
}

export function gaussianKernel(sigma: number): Float32Array {
  if (!(sigma > 0)) return Float32Array.of(1);
  const radius = Math.max(1, Math.ceil(3 * sigma));
  const kernel = new Float32Array(2 * radius + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i += 1) {
    const w = Math.exp((-i * i) / (2 * sigma * sigma));
    kernel[i + radius] = w;
    sum += w;
  }
  for (let i = 0; i < kernel.length; i += 1) kernel[i] /= sum;
  return kernel;
}

function convolveAlong(
  src: Float32Array,
  dst: Float32Array,
  dims: Dimensions,
  axis: 0 | 1 | 2,
  kernel: Float32Array,
) {
  const [nx, ny, nz] = dims;
  const n = dims[axis];
  const stride = axis === 0 ? 1 : axis === 1 ? nx : nx * ny;
  const radius = (kernel.length - 1) / 2;
  const lines = (nx * ny * nz) / n;
  const line = new Float32Array(n + 2 * radius);
  for (let l = 0; l < lines; l += 1) {
    const start = lineStart(l, dims, axis);
    for (let i = 0; i < n; i += 1) line[i + radius] = src[start + i * stride];
    for (let i = 0; i < radius; i += 1) {
      line[i] = line[radius];
      line[n + radius + i] = line[n + radius - 1];
    }
    for (let i = 0; i < n; i += 1) {
      let acc = 0;
      for (let k = 0; k < kernel.length; k += 1) acc += kernel[k] * line[i + k];
      dst[start + i * stride] = acc;
    }
  }
}

/**
 * Block-averages a volume by an integer factor per axis (partial blocks at
 * the far edges average what they contain). Returns the reduced volume and
 * its dimensions.
 */
export function blockAverage(
  data: Float32Array,
  [nx, ny, nz]: Dimensions,
  [fx, fy, fz]: readonly [number, number, number],
): { data: Float32Array; dimensions: [number, number, number] } {
  const mx = Math.ceil(nx / fx);
  const my = Math.ceil(ny / fy);
  const mz = Math.ceil(nz / fz);
  const sum = new Float32Array(mx * my * mz);
  const count = new Uint16Array(mx * my * mz);
  let i = 0;
  for (let z = 0; z < nz; z += 1) {
    const bz = Math.floor(z / fz) * mx * my;
    for (let y = 0; y < ny; y += 1) {
      const by = bz + Math.floor(y / fy) * mx;
      for (let x = 0; x < nx; x += 1) {
        const b = by + Math.floor(x / fx);
        sum[b] += data[i];
        count[b] += 1;
        i += 1;
      }
    }
  }
  for (let b = 0; b < sum.length; b += 1) sum[b] /= count[b];
  return { data: sum, dimensions: [mx, my, mz] };
}

/** Box (Chebyshev) dilation of a 0/1 mask by a per-axis radius in voxels. Returns a new mask. */
export function dilateBox(
  mask: Uint8Array,
  dimensions: Dimensions,
  radius: readonly [number, number, number],
  outsideIsSet = false,
): Uint8Array {
  let src = Uint8Array.from(mask);
  let dst = new Uint8Array(mask.length);
  for (const axis of [0, 1, 2] as const) {
    const r = radius[axis];
    if (r <= 0) continue;
    dilateAlong(src, dst, dimensions, axis, r, outsideIsSet);
    [src, dst] = [dst, src];
  }
  return src;
}

function dilateAlong(
  src: Uint8Array,
  dst: Uint8Array,
  dims: Dimensions,
  axis: 0 | 1 | 2,
  r: number,
  outsideIsSet: boolean,
) {
  const [nx, ny, nz] = dims;
  const n = dims[axis];
  const stride = axis === 0 ? 1 : axis === 1 ? nx : nx * ny;
  const lines = (nx * ny * nz) / n;
  for (let l = 0; l < lines; l += 1) {
    const start = lineStart(l, dims, axis);
    // Distance (in samples) since the last set sample, scanning forwards then backwards.
    // Outside the volume counts as set when eroding (erosion = dilated complement).
    const outside = outsideIsSet ? 0 : Infinity;
    let since = outside;
    for (let i = 0; i < n; i += 1) {
      const idx = start + i * stride;
      since = src[idx] ? 0 : since + 1;
      dst[idx] = since <= r ? 1 : 0;
    }
    since = outside;
    for (let i = n - 1; i >= 0; i -= 1) {
      const idx = start + i * stride;
      since = src[idx] ? 0 : since + 1;
      if (since <= r) dst[idx] = 1;
    }
  }
}

/**
 * Geodesic growth: marks every voxel reachable from a seed voxel through
 * `allowed` voxels in at most `steps` 26-connected steps (seeds included).
 * `region` is updated in place; returns the number of voxels added.
 */
export function growWithin(
  region: Uint8Array,
  dimensions: Dimensions,
  allowed: (index: number) => boolean,
  steps: number,
): number {
  const [nx, ny, nz] = dimensions;
  const plane = nx * ny;
  let frontier: number[] = [];
  for (let i = 0; i < region.length; i += 1) if (region[i]) frontier.push(i);
  let added = 0;
  for (let step = 0; step < steps && frontier.length > 0; step += 1) {
    const next: number[] = [];
    for (const index of frontier) {
      const z = Math.floor(index / plane);
      const rest = index - z * plane;
      const y = Math.floor(rest / nx);
      const x = rest - y * nx;
      for (let dz = -1; dz <= 1; dz += 1) {
        const zz = z + dz;
        if (zz < 0 || zz >= nz) continue;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = y + dy;
          if (yy < 0 || yy >= ny) continue;
          const row = zz * plane + yy * nx;
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx;
            if (xx < 0 || xx >= nx) continue;
            const neighbour = row + xx;
            if (region[neighbour] || !allowed(neighbour)) continue;
            region[neighbour] = 1;
            next.push(neighbour);
            added += 1;
          }
        }
      }
    }
    frontier = next;
  }
  return added;
}

/** Number of voxels a physical radius covers on each axis (at least `minimum`). */
export function radiusInVoxels(
  radiusMm: number,
  spacingMm: readonly [number, number, number],
  minimum = 1,
): [number, number, number] {
  return spacingMm.map((s) => Math.max(minimum, Math.round(radiusMm / s))) as [
    number,
    number,
    number,
  ];
}

/**
 * Fills enclosed holes of a 0/1 mask slice by slice (axial planes): a
 * 4-connected background region that does not touch the slice border is
 * filled when it is at most `maxAreaVoxels` large and its mean HU is at
 * least `minimumMeanHu`. This closes the cancellous interior of vertebrae
 * and ribs (bone marrow, ≈ 100–400 HU) without filling the brain inside the
 * skull (too large) or the spinal canal and foramina (fluid, ≈ 0–40 HU).
 * Updates `region` in place; returns the number of voxels filled.
 */
export function fillEnclosedHoles(
  region: Uint8Array,
  huData: Float32Array,
  [nx, ny, nz]: Dimensions,
  maxAreaVoxels: number,
  minimumMeanHu: number,
): number {
  const plane = nx * ny;
  const seen = new Uint8Array(plane);
  const stack = new Int32Array(plane);
  const members = new Int32Array(plane);
  let filled = 0;
  for (let z = 0; z < nz; z += 1) {
    const base = z * plane;
    seen.fill(0);
    for (let start = 0; start < plane; start += 1) {
      if (seen[start] || region[base + start]) continue;
      let top = 0;
      let count = 0;
      let sum = 0;
      let touchesBorder = false;
      stack[top++] = start;
      seen[start] = 1;
      while (top > 0) {
        const p = stack[--top];
        if (count < plane) members[count] = p;
        count += 1;
        sum += huData[base + p];
        const y = Math.floor(p / nx);
        const x = p - y * nx;
        if (x === 0 || y === 0 || x === nx - 1 || y === ny - 1) touchesBorder = true;
        if (x > 0) visit(p - 1);
        if (x < nx - 1) visit(p + 1);
        if (y > 0) visit(p - nx);
        if (y < ny - 1) visit(p + nx);
      }
      if (!touchesBorder && count <= maxAreaVoxels && sum / count >= minimumMeanHu) {
        for (let m = 0; m < count; m += 1) region[base + members[m]] = 1;
        filled += count;
      }
      function visit(q: number) {
        if (!seen[q] && !region[base + q]) {
          seen[q] = 1;
          stack[top++] = q;
        }
      }
    }
  }
  return filled;
}

/** Box erosion (complement of the dilated complement; outside the volume is background). */
export function erodeBox(
  mask: Uint8Array,
  dimensions: Dimensions,
  radius: readonly [number, number, number],
): Uint8Array {
  const complement = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i += 1) complement[i] = mask[i] ? 0 : 1;
  const grown = dilateBox(complement, dimensions, radius, true);
  for (let i = 0; i < mask.length; i += 1) grown[i] = grown[i] ? 0 : 1;
  return grown;
}

/**
 * Like fillEnclosedHoles, but first bridges cortical gaps up to
 * `gapRadius` voxels wide in-plane (morphological closing), so a cortex
 * broken up by partial volume still encloses its marrow. Updates `region`
 * in place; returns the number of voxels added.
 */
export function closeAndFillHoles(
  region: Uint8Array,
  huData: Float32Array,
  dimensions: Dimensions,
  maxAreaVoxels: number,
  minimumMeanHu: number,
  gapRadius = 1,
): number {
  const r: [number, number, number] = [gapRadius, gapRadius, 0];
  const dilated = dilateBox(region, dimensions, r);
  fillEnclosedHoles(dilated, huData, dimensions, maxAreaVoxels, minimumMeanHu);
  const closed = erodeBox(dilated, dimensions, r);
  let added = 0;
  for (let i = 0; i < region.length; i += 1) {
    if (closed[i] && !region[i]) {
      region[i] = 1;
      added += 1;
    }
  }
  return added;
}
