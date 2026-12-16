/**
 * Multi-scale Frangi vesselness (Frangi et al., MICCAI 1998) for bright
 * tubes, evaluated only at candidate voxels.
 *
 * Why: in CT, contrast-filled arteries and thin or partial-volume bone share
 * the same HU range, so a threshold alone cannot tell them apart. Their
 * shape can: across a vessel the intensity falls off in two directions
 * (two strongly negative Hessian eigenvalues), across a bone plate in only
 * one, and inside a blob (enhancing organ, calcification) in all three.
 *
 * Large scales are evaluated on a block-averaged copy of the volume so that
 * wide vessels (aorta, iliacs) cost about as much as narrow ones.
 */
import { blockAverage, gaussianBlur, type Dimensions } from './volumeFilters';

export interface VesselnessOptions {
  /** Gaussian scales (mm). A tube of radius r responds best near σ ≈ r / √2. */
  scalesMm: readonly number[];
  /** Plate-versus-line sensitivity (Frangi α). */
  alpha?: number;
  /** Blob-versus-line sensitivity (Frangi β). */
  beta?: number;
  /**
   * Centredness tolerance: the response is weighted by exp(−ρ² / 2γ²), where
   * ρ = |σ∇I| / |σ²λ_max|. ρ ≈ 0 on a vessel's centre line and large on the
   * flank of a blob or plate, whose curved edge can otherwise mimic a tube.
   * Seeds then grow back out to the full vessel cross-section.
   */
  gamma?: number;
  /** Structure strength (HU, scale-normalised Hessian norm) treated as clearly present (Frangi c). */
  contrastHu?: number;
}

export interface VesselnessResult {
  /** Best response over scales, 0–1, one per candidate. */
  response: Float32Array;
  /** Scale (mm) that gave the best response; 0 where the response is 0. */
  bestScaleMm: Float32Array;
}

export const DEFAULT_VESSEL_SCALES_MM = [0.9, 1.4, 2.2, 3.5, 5.5] as const;

/**
 * @param field scalar volume (HU), index x + nx * (y + ny * z)
 * @param candidates voxel indices to evaluate
 */
export function computeVesselness(
  field: Float32Array,
  dimensions: Dimensions,
  spacingMm: readonly [number, number, number],
  candidates: Int32Array,
  options: VesselnessOptions,
): VesselnessResult {
  const alpha = options.alpha ?? 0.5;
  const beta = options.beta ?? 0.5;
  const gamma = options.gamma ?? 0.5;
  const c = options.contrastHu ?? 80;
  const response = new Float32Array(candidates.length);
  const bestScaleMm = new Float32Array(candidates.length);
  if (candidates.length === 0) return { response, bestScaleMm };

  // Work on the candidates' bounding box plus a margin wide enough for the largest kernel.
  const [nx, ny] = dimensions;
  const plane = nx * ny;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const index of candidates) {
    const z = Math.floor(index / plane);
    const y = Math.floor((index - z * plane) / nx);
    const x = index - z * plane - y * nx;
    const p = [x, y, z];
    for (let a = 0; a < 3; a += 1) {
      if (p[a] < lo[a]) lo[a] = p[a];
      if (p[a] > hi[a]) hi[a] = p[a];
    }
  }
  const maxScale = Math.max(...options.scalesMm);
  const origin = [0, 0, 0];
  const size = [0, 0, 0];
  for (let a = 0; a < 3; a += 1) {
    const margin = Math.ceil((3 * maxScale) / spacingMm[a]) + 2;
    origin[a] = Math.max(0, lo[a] - margin);
    size[a] = Math.min(dimensions[a] - 1, hi[a] + margin) - origin[a] + 1;
  }
  const crop = cropVolume(field, dimensions, origin, size);
  const cropDims = size as unknown as [number, number, number];
  const local = new Int32Array(candidates.length * 3);
  candidates.forEach((index, i) => {
    const z = Math.floor(index / plane);
    const y = Math.floor((index - z * plane) / nx);
    const x = index - z * plane - y * nx;
    local[3 * i] = x - origin[0];
    local[3 * i + 1] = y - origin[1];
    local[3 * i + 2] = z - origin[2];
  });

  const lambdas = new Float64Array(3);
  for (const sigma of options.scalesMm) {
    // Coarsen so that σ spans at least ~1.2 voxels on each axis.
    const factor = spacingMm.map((s) => Math.max(1, Math.floor(sigma / (1.2 * s)))) as [
      number,
      number,
      number,
    ];
    const coarse =
      factor[0] * factor[1] * factor[2] === 1
        ? { data: crop, dimensions: cropDims }
        : blockAverage(crop, cropDims, factor);
    const spacing = spacingMm.map((s, a) => s * factor[a]) as [number, number, number];
    const blurred = gaussianBlur(
      coarse.data,
      coarse.dimensions,
      spacing.map((s) => sigma / s) as [number, number, number],
    );
    const [cx, cy, cz] = coarse.dimensions;
    const sxx = 1 / (spacing[0] * spacing[0]);
    const syy = 1 / (spacing[1] * spacing[1]);
    const szz = 1 / (spacing[2] * spacing[2]);
    const sxy = 1 / (4 * spacing[0] * spacing[1]);
    const sxz = 1 / (4 * spacing[0] * spacing[2]);
    const syz = 1 / (4 * spacing[1] * spacing[2]);
    const norm = sigma * sigma;
    const at = (x: number, y: number, z: number) => blurred[x + cx * (y + cy * z)];

    const h = new Float64Array(9);
    const gx = sigma / (2 * spacing[0]);
    const gy = sigma / (2 * spacing[1]);
    const gz = sigma / (2 * spacing[2]);
    // Second derivatives (scale-normalised) at a coarse voxel, accumulated with weight w.
    const addHessian = (x: number, y: number, z: number, w: number) => {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(cx - 1, x + 1);
      const ym = Math.max(0, y - 1);
      const yp = Math.min(cy - 1, y + 1);
      const zm = Math.max(0, z - 1);
      const zp = Math.min(cz - 1, z + 1);
      const v = at(x, y, z);
      const k = w * norm;
      h[0] += (at(xp, y, z) - 2 * v + at(xm, y, z)) * sxx * k;
      h[1] += (at(x, yp, z) - 2 * v + at(x, ym, z)) * syy * k;
      h[2] += (at(x, y, zp) - 2 * v + at(x, y, zm)) * szz * k;
      h[3] += (at(xp, yp, z) - at(xp, ym, z) - at(xm, yp, z) + at(xm, ym, z)) * sxy * k;
      h[4] += (at(xp, y, zp) - at(xp, y, zm) - at(xm, y, zp) + at(xm, y, zm)) * sxz * k;
      h[5] += (at(x, yp, zp) - at(x, yp, zm) - at(x, ym, zp) + at(x, ym, zm)) * syz * k;
      // Scale-normalised gradient (σ · ∂I).
      h[6] += (at(xp, y, z) - at(xm, y, z)) * gx * w;
      h[7] += (at(x, yp, z) - at(x, ym, z)) * gy * w;
      h[8] += (at(x, y, zp) - at(x, y, zm)) * gz * w;
    };

    for (let i = 0; i < candidates.length; i += 1) {
      // Fractional position on the coarse grid (block centres); trilinear
      // interpolation of the Hessian avoids blocky responses at large scales.
      const ux = clampCoord((local[3 * i] - (factor[0] - 1) / 2) / factor[0], cx);
      const uy = clampCoord((local[3 * i + 1] - (factor[1] - 1) / 2) / factor[1], cy);
      const uz = clampCoord((local[3 * i + 2] - (factor[2] - 1) / 2) / factor[2], cz);
      const x0 = Math.floor(ux);
      const y0 = Math.floor(uy);
      const z0 = Math.floor(uz);
      const fx = ux - x0;
      const fy = uy - y0;
      const fz = uz - z0;
      h.fill(0);
      for (let dz = 0; dz <= 1; dz += 1) {
        const wz = dz ? fz : 1 - fz;
        if (wz === 0) continue;
        for (let dy = 0; dy <= 1; dy += 1) {
          const wy = dy ? fy : 1 - fy;
          if (wy === 0) continue;
          for (let dx = 0; dx <= 1; dx += 1) {
            const wx = dx ? fx : 1 - fx;
            if (wx === 0) continue;
            addHessian(
              Math.min(cx - 1, x0 + dx),
              Math.min(cy - 1, y0 + dy),
              Math.min(cz - 1, z0 + dz),
              wx * wy * wz,
            );
          }
        }
      }
      const [hxx, hyy, hzz, hxy, hxz, hyz] = h;
      symmetricEigenvalues(hxx, hyy, hzz, hxy, hxz, hyz, lambdas);
      const strongest = Math.max(Math.abs(lambdas[0]), Math.abs(lambdas[2]));
      const offCentre = Math.hypot(h[6], h[7], h[8]) / (strongest + 1e-6);
      const value =
        frangiBrightTube(lambdas, alpha, beta, c) *
        Math.exp((-offCentre * offCentre) / (2 * gamma * gamma));
      if (value > response[i]) {
        response[i] = value;
        bestScaleMm[i] = sigma;
      }
    }
  }
  return { response, bestScaleMm };
}

function clampCoord(u: number, n: number) {
  return u < 0 ? 0 : u > n - 1 ? n - 1 : u;
}

function cropVolume(
  data: Float32Array,
  [nx, ny]: Dimensions,
  origin: number[],
  size: number[],
): Float32Array {
  const [sx, sy, sz] = size;
  const out = new Float32Array(sx * sy * sz);
  let o = 0;
  for (let z = 0; z < sz; z += 1) {
    for (let y = 0; y < sy; y += 1) {
      const row = origin[0] + nx * (origin[1] + y + ny * (origin[2] + z));
      out.set(data.subarray(row, row + sx), o);
      o += sx;
    }
  }
  return out;
}

/**
 * Frangi response for bright tubular structures given eigenvalues (any
 * order). 0 unless the two largest-magnitude eigenvalues are negative.
 */
export function frangiBrightTube(
  eigenvalues: ArrayLike<number>,
  alpha: number,
  beta: number,
  c: number,
): number {
  let a = eigenvalues[0];
  let b = eigenvalues[1];
  let d = eigenvalues[2];
  // Sort by magnitude: |l1| ≤ |l2| ≤ |l3|.
  if (Math.abs(a) > Math.abs(b)) [a, b] = [b, a];
  if (Math.abs(b) > Math.abs(d)) [b, d] = [d, b];
  if (Math.abs(a) > Math.abs(b)) [a, b] = [b, a];
  const l1 = a;
  const l2 = b;
  const l3 = d;
  if (l2 >= 0 || l3 >= 0) return 0;
  const ra = Math.abs(l2) / Math.abs(l3);
  const rb = Math.abs(l1) / Math.sqrt(Math.abs(l2 * l3));
  const s2 = l1 * l1 + l2 * l2 + l3 * l3;
  return (
    (1 - Math.exp((-ra * ra) / (2 * alpha * alpha))) *
    Math.exp((-rb * rb) / (2 * beta * beta)) *
    (1 - Math.exp(-s2 / (2 * c * c)))
  );
}

/**
 * Eigenvalues of the symmetric matrix [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]]
 * (closed-form trigonometric solution), written to `out` in descending order.
 */
export function symmetricEigenvalues(
  xx: number,
  yy: number,
  zz: number,
  xy: number,
  xz: number,
  yz: number,
  out: Float64Array | number[],
): void {
  const p1 = xy * xy + xz * xz + yz * yz;
  if (p1 === 0) {
    const values = [xx, yy, zz].sort((m, n) => n - m);
    out[0] = values[0];
    out[1] = values[1];
    out[2] = values[2];
    return;
  }
  const q = (xx + yy + zz) / 3;
  const p2 = (xx - q) ** 2 + (yy - q) ** 2 + (zz - q) ** 2 + 2 * p1;
  const p = Math.sqrt(p2 / 6);
  const bxx = (xx - q) / p;
  const byy = (yy - q) / p;
  const bzz = (zz - q) / p;
  const bxy = xy / p;
  const bxz = xz / p;
  const byz = yz / p;
  const det =
    bxx * (byy * bzz - byz * byz) - bxy * (bxy * bzz - byz * bxz) + bxz * (bxy * byz - byy * bxz);
  const r = Math.min(1, Math.max(-1, det / 2));
  const phi = Math.acos(r) / 3;
  const e1 = q + 2 * p * Math.cos(phi);
  const e3 = q + 2 * p * Math.cos(phi + (2 * Math.PI) / 3);
  out[0] = e1;
  out[1] = 3 * q - e1 - e3;
  out[2] = e3;
}
