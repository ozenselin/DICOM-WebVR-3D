/**
 * Taubin λ|μ mesh smoothing (Taubin, SIGGRAPH 1995): alternating Laplacian
 * steps with a positive and a slightly larger negative factor. It removes
 * the small ripples Marching Cubes leaves on gently curved surfaces (voxel
 * aliasing, noise) without the shrinkage of plain Laplacian smoothing, so
 * measured positions and vessel calibres are preserved.
 */

export interface TaubinOptions {
  iterations?: number;
  lambda?: number;
  mu?: number;
}

export const DEFAULT_TAUBIN: Required<TaubinOptions> = { iterations: 10, lambda: 0.5, mu: -0.53 };

/** Smooths `points` (xyz triplets) in place using uniform neighbour weights. */
export function taubinSmooth(
  points: Float32Array,
  triangles: Uint32Array,
  options: TaubinOptions = {},
): void {
  const { iterations, lambda, mu } = { ...DEFAULT_TAUBIN, ...options };
  const vertexCount = points.length / 3;
  if (vertexCount === 0 || iterations <= 0) return;

  // Neighbour lists in CSR form; an edge shared by two triangles is listed
  // twice for each end, which keeps the weights uniform on closed surfaces.
  const degree = new Uint32Array(vertexCount + 1);
  for (let t = 0; t < triangles.length; t += 1) degree[triangles[t] + 1] += 2;
  for (let v = 0; v < vertexCount; v += 1) degree[v + 1] += degree[v];
  const offsets = degree;
  const fill = offsets.slice(0, vertexCount);
  const neighbours = new Uint32Array(offsets[vertexCount]);
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t];
    const b = triangles[t + 1];
    const c = triangles[t + 2];
    neighbours[fill[a]++] = b;
    neighbours[fill[a]++] = c;
    neighbours[fill[b]++] = a;
    neighbours[fill[b]++] = c;
    neighbours[fill[c]++] = a;
    neighbours[fill[c]++] = b;
  }

  const scratch = new Float32Array(points.length);
  for (let it = 0; it < iterations; it += 1) {
    step(points, scratch, offsets, neighbours, lambda);
    step(points, scratch, offsets, neighbours, mu);
  }
}

function step(
  points: Float32Array,
  scratch: Float32Array,
  offsets: Uint32Array,
  neighbours: Uint32Array,
  factor: number,
) {
  const vertexCount = points.length / 3;
  for (let v = 0; v < vertexCount; v += 1) {
    const start = offsets[v];
    const end = offsets[v + 1];
    const p = 3 * v;
    if (end === start) {
      scratch[p] = points[p];
      scratch[p + 1] = points[p + 1];
      scratch[p + 2] = points[p + 2];
      continue;
    }
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let k = start; k < end; k += 1) {
      const q = 3 * neighbours[k];
      sx += points[q];
      sy += points[q + 1];
      sz += points[q + 2];
    }
    const inv = 1 / (end - start);
    scratch[p] = points[p] + factor * (sx * inv - points[p]);
    scratch[p + 1] = points[p + 1] + factor * (sy * inv - points[p + 1]);
    scratch[p + 2] = points[p + 2] + factor * (sz * inv - points[p + 2]);
  }
  points.set(scratch);
}
