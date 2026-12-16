/**
 * Binary HU band mask with a one-voxel zero border on every side, so that
 * Marching Cubes produces closed surfaces even where a structure touches the
 * edge of the scan. The HU volume is only read.
 */
import type { HuBand } from './thresholdPresets';

export interface PaddedMask {
  /** 1 inside the band, 0 outside; index x + px * (y + py * z) on the padded grid. */
  data: Uint8Array;
  /** Padded dimensions: source dimensions + 2 on each axis. */
  dimensions: [number, number, number];
  /** Number of source voxels in the final mask. */
  insideVoxelCount: number;
  /** Band voxels removed because they touch a voxel at or above `excludeNeighboursAtOrAboveHu`. */
  excludedEdgeVoxelCount: number;
}

export interface MaskOptions {
  /**
   * Partial-volume guard: drop band voxels that have any of their 26
   * neighbours at or above this HU (e.g. the bone threshold). Blurred bone
   * edges pass through intermediate HU values and would otherwise form thin
   * shells around bone inside an arterial band.
   */
  excludeNeighboursAtOrAboveHu?: number;
}

export function buildPaddedMask(
  huData: Float32Array,
  dimensions: readonly [number, number, number],
  band: HuBand,
  options: MaskOptions = {},
): PaddedMask {
  const [nx, ny, nz] = dimensions;
  if (huData.length !== nx * ny * nz) {
    throw new Error(`HU data length ${huData.length} does not match ${nx} × ${ny} × ${nz}.`);
  }
  const px = nx + 2;
  const py = ny + 2;
  const pz = nz + 2;
  const data = new Uint8Array(px * py * pz);
  const { minimumHu, maximumHu } = band;
  const edgeHu = options.excludeNeighboursAtOrAboveHu;
  const sliceSize = nx * ny;
  let inside = 0;
  let excluded = 0;
  let source = 0;
  for (let z = 0; z < nz; z += 1) {
    for (let y = 0; y < ny; y += 1) {
      let target = 1 + px * (y + 1 + py * (z + 1));
      for (let x = 0; x < nx; x += 1) {
        const hu = huData[source];
        if (hu >= minimumHu && hu <= maximumHu) {
          if (edgeHu !== undefined && touchesHu(huData, nx, ny, nz, sliceSize, x, y, z, edgeHu)) {
            excluded += 1;
          } else {
            data[target] = 1;
            inside += 1;
          }
        }
        source += 1;
        target += 1;
      }
    }
  }
  return {
    data,
    dimensions: [px, py, pz],
    insideVoxelCount: inside,
    excludedEdgeVoxelCount: excluded,
  };
}

function touchesHu(
  huData: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  sliceSize: number,
  x: number,
  y: number,
  z: number,
  threshold: number,
): boolean {
  for (let dz = -1; dz <= 1; dz += 1) {
    const zz = z + dz;
    if (zz < 0 || zz >= nz) continue;
    for (let dy = -1; dy <= 1; dy += 1) {
      const yy = y + dy;
      if (yy < 0 || yy >= ny) continue;
      const row = zz * sliceSize + yy * nx;
      for (let dx = -1; dx <= 1; dx += 1) {
        const xx = x + dx;
        if (xx < 0 || xx >= nx || (dx === 0 && dy === 0 && dz === 0)) continue;
        if (huData[row + xx] >= threshold) return true;
      }
    }
  }
  return false;
}

/**
 * Removes 26-connected components smaller than `minimumVoxels` from a padded
 * mask in place (speckle filter). Returns the number of voxels removed and
 * the number of components kept.
 */
export function removeSmallComponents(
  mask: PaddedMask,
  minimumVoxels: number,
): { removedVoxelCount: number; keptComponentCount: number } {
  const { data } = mask;
  const [px, py] = mask.dimensions;
  const plane = px * py;
  const labels = new Int32Array(data.length);
  const stack = new Int32Array(data.length);
  const members: number[] = [];
  let nextLabel = 0;
  let removed = 0;
  let kept = 0;
  for (let start = 0; start < data.length; start += 1) {
    if (data[start] === 0 || labels[start] !== 0) continue;
    nextLabel += 1;
    members.length = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = nextLabel;
    while (top > 0) {
      const index = stack[--top];
      members.push(index);
      // The zero border guarantees neighbours of mask voxels stay in range.
      for (let dz = -plane; dz <= plane; dz += plane) {
        for (let dy = -px; dy <= px; dy += px) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const neighbour = index + dz + dy + dx;
            if (data[neighbour] !== 0 && labels[neighbour] === 0) {
              labels[neighbour] = nextLabel;
              stack[top++] = neighbour;
            }
          }
        }
      }
    }
    if (members.length < minimumVoxels) {
      for (const index of members) data[index] = 0;
      removed += members.length;
    } else {
      kept += 1;
    }
  }
  mask.insideVoxelCount -= removed;
  return { removedVoxelCount: removed, keptComponentCount: kept };
}
