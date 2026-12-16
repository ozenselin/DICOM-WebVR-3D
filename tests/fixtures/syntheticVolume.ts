/**
 * Small synthetic HU volumes for surface-extraction tests. No real data.
 */
import type { VolumeGeometry } from '../../src/types/volume';

export function axialGeometry(
  dimensions: [number, number, number],
  spacingMm: [number, number, number] = [1, 1, 1],
  originLpsMm: [number, number, number] = [0, 0, 0],
): VolumeGeometry {
  return {
    dimensions,
    spacingMm,
    originLpsMm,
    columnAxisLps: [1, 0, 0],
    rowAxisLps: [0, 1, 0],
    sliceDirectionLps: [0, 0, 1],
    indexConvention: 'x + columns * (y + rows * z)',
    coordinateSystem: 'DICOM-LPS',
  };
}

/** Fills voxels whose centre lies within `radius` (voxels) of `centre` with `insideHu`. */
export function sphereVolume(
  n: number,
  radius: number,
  insideHu = 400,
  outsideHu = -1000,
  centre: [number, number, number] = [(n - 1) / 2, (n - 1) / 2, (n - 1) / 2],
): Float32Array {
  const hu = new Float32Array(n * n * n).fill(outsideHu);
  for (let z = 0; z < n; z += 1)
    for (let y = 0; y < n; y += 1)
      for (let x = 0; x < n; x += 1)
        if (Math.hypot(x - centre[0], y - centre[1], z - centre[2]) < radius)
          hu[x + n * (y + n * z)] = insideHu;
  return hu;
}

/** Counts how many triangles use each undirected edge. */
export function edgeUseCounts(triangles: ArrayLike<number>): Map<string, number> {
  const counts = new Map<string, number>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (const [a, b] of [
      [triangles[t], triangles[t + 1]],
      [triangles[t + 1], triangles[t + 2]],
      [triangles[t + 2], triangles[t]],
    ]) {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}
