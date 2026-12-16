import type { VolumeDownsampling, VolumeGeometry } from '../../types/volume';
import { MAX_DOWNSAMPLE_FACTOR, MAX_VOXELS } from '../../utils/limits';
import { voxelToLps } from '../../utils/volumeGeometry';

/**
 * Large series (e.g. 512 × 512 × 150 = 39 M voxels) are reduced to fit
 * MAX_VOXELS by averaging blocks of `factorXY × factorXY` pixels in the image
 * plane, and, only if that is not enough, `factorZ` consecutive slices. In-plane
 * reduction is tried first because CT pixels are usually finer than the slice
 * interval. Incomplete edge blocks are dropped, so every output voxel is the
 * mean of exactly factorXY² × factorZ source voxels (HU stays quantitative).
 */
export interface DownsamplePlan {
  factorXY: number;
  factorZ: number;
  dimensions: [x: number, y: number, z: number];
}

/** Returns the smallest reduction that fits MAX_VOXELS, or null if none within the factor cap. */
export function planDownsampling(
  columns: number,
  rows: number,
  slices: number,
  maxVoxels: number = MAX_VOXELS,
  maxFactor: number = MAX_DOWNSAMPLE_FACTOR,
): DownsamplePlan | null {
  for (let factorZ = 1; factorZ <= maxFactor; factorZ += 1) {
    for (let factorXY = 1; factorXY <= maxFactor; factorXY += 1) {
      const dimensions: [number, number, number] = [
        Math.floor(columns / factorXY),
        Math.floor(rows / factorXY),
        Math.floor(slices / factorZ),
      ];
      if (dimensions.some((d) => d < 2)) continue;
      if (dimensions[0] * dimensions[1] * dimensions[2] <= maxVoxels) {
        return { factorXY, factorZ, dimensions };
      }
    }
  }
  return null;
}

/**
 * Geometry of the reduced volume. Output voxel (X, Y, Z) covers source voxels
 * X·f … X·f + f − 1 (and likewise for Y, Z), so its centre lies at source index
 * X·f + (f − 1)/2. The origin moves to that centre of block (0, 0, 0) and the
 * spacing grows by f; axes are unchanged, so LPS positions remain exact.
 */
export function downsampleGeometry(source: VolumeGeometry, plan: DownsamplePlan): VolumeGeometry {
  const { factorXY: f, factorZ: fz } = plan;
  const [sx, sy, sz] = source.spacingMm;
  return {
    ...source,
    dimensions: [...plan.dimensions],
    spacingMm: [sx * f, sy * f, sz * fz],
    originLpsMm: voxelToLps(source, [(f - 1) / 2, (f - 1) / 2, (fz - 1) / 2]),
  };
}

export function describeDownsampling(
  source: VolumeGeometry,
  plan: DownsamplePlan,
): VolumeDownsampling {
  return {
    factorXY: plan.factorXY,
    factorZ: plan.factorZ,
    sourceDimensions: [...source.dimensions],
    sourceSpacingMm: [...source.spacingMm],
  };
}

/**
 * Adds one decoded source slice (HU, `columns × rows`, row-major) into the
 * accumulator of the output slice it belongs to. Pixels of incomplete edge
 * blocks are skipped.
 */
export function accumulateSlice(
  sourceSlice: Float32Array,
  columns: number,
  plan: DownsamplePlan,
  accumulator: Float64Array,
): void {
  const f = plan.factorXY;
  const [outColumns, outRows] = plan.dimensions;
  for (let y = 0; y < outRows * f; y += 1) {
    const sourceRow = y * columns;
    const outRow = Math.floor(y / f) * outColumns;
    for (let x = 0; x < outColumns * f; x += 1) {
      accumulator[outRow + Math.floor(x / f)] += sourceSlice[sourceRow + x];
    }
  }
}
