/**
 * Masks on a grid with a one-voxel zero border on every side, so that
 * Marching Cubes produces closed surfaces even where a structure touches the
 * edge of the scan, and the scalar field the iso-surface is taken from.
 * The HU volume is only read.
 */
import type { HuBand } from './thresholdPresets';
import { gaussianBlur } from './volumeFilters';

export interface PaddedMask {
  /** 1 inside the band, 0 outside; index x + px * (y + py * z) on the padded grid. */
  data: Uint8Array;
  /** Padded dimensions: source dimensions + 2 on each axis. */
  dimensions: [number, number, number];
  /** Number of source voxels in the final mask. */
  insideVoxelCount: number;
}

/** Copies an unpadded 0/1 mask into a grid with a one-voxel zero border. */
export function padMask(
  inside: Uint8Array,
  dimensions: readonly [number, number, number],
): PaddedMask {
  const [nx, ny, nz] = dimensions;
  if (inside.length !== nx * ny * nz) {
    throw new Error(`Mask length ${inside.length} does not match ${nx} × ${ny} × ${nz}.`);
  }
  const px = nx + 2;
  const py = ny + 2;
  const data = new Uint8Array(px * py * (nz + 2));
  let count = 0;
  let source = 0;
  for (let z = 0; z < nz; z += 1) {
    for (let y = 0; y < ny; y += 1) {
      let target = 1 + px * (y + 1 + py * (z + 1));
      for (let x = 0; x < nx; x += 1) {
        if (inside[source]) {
          data[target] = 1;
          count += 1;
        }
        source += 1;
        target += 1;
      }
    }
  }
  return { data, dimensions: [px, py, nz + 2], insideVoxelCount: count };
}

/** Plain HU band mask (inclusive bounds), padded. */
export function buildPaddedMask(
  huData: Float32Array,
  dimensions: readonly [number, number, number],
  band: HuBand,
): PaddedMask {
  const [nx, ny, nz] = dimensions;
  if (huData.length !== nx * ny * nz) {
    throw new Error(`HU data length ${huData.length} does not match ${nx} × ${ny} × ${nz}.`);
  }
  const inside = new Uint8Array(huData.length);
  for (let i = 0; i < huData.length; i += 1) {
    const hu = huData[i];
    if (hu >= band.minimumHu && hu <= band.maximumHu) inside[i] = 1;
  }
  return padMask(inside, dimensions);
}

/**
 * Scalar field for the iso-surface, on the padded grid.
 *
 * Mask voxels lie above the contour and every other voxel below it, so the
 * surface encloses exactly the mask. Where the mask boundary is a natural
 * HU edge, the field keeps the HU values and Marching Cubes places the
 * surface between voxels (no binary-mask staircase). Where a filter cut a
 * structure (voxels in the HU range but excluded), the field follows a
 * blurred indicator of the excluded voxels instead, so cuts come out as
 * rounded ends rather than voxel-aligned blocks.
 */
export function buildIsoField(
  fieldHu: Float32Array,
  mask: PaddedMask,
  contourHu: number,
): Float32Array {
  const [px, py, pz] = mask.dimensions;
  const nx = px - 2;
  const ny = py - 2;
  const nz = pz - 2;
  const total = px * py * pz;
  // Excluded voxels: at or above the contour but not in the mask.
  const excluded = new Float32Array(total);
  let anyExcluded = false;
  let source = 0;
  for (let z = 0; z < nz; z += 1) {
    for (let y = 0; y < ny; y += 1) {
      let target = 1 + px * (y + 1 + py * (z + 1));
      for (let x = 0; x < nx; x += 1) {
        if (!mask.data[target] && fieldHu[source] >= contourHu) {
          excluded[target] = 1;
          anyExcluded = true;
        }
        source += 1;
        target += 1;
      }
    }
  }
  const nearExcluded = anyExcluded
    ? gaussianBlur(excluded, mask.dimensions, [CUT_BLUR_VOXELS, CUT_BLUR_VOXELS, CUT_BLUR_VOXELS])
    : excluded;

  const field = new Float32Array(total).fill(contourHu - CUT_FIELD_HU / 2);
  source = 0;
  for (let z = 0; z < nz; z += 1) {
    for (let y = 0; y < ny; y += 1) {
      let target = 1 + px * (y + 1 + py * (z + 1));
      for (let x = 0; x < nx; x += 1) {
        const above = fieldHu[source] - contourHu;
        const cut = CUT_FIELD_HU * (0.5 - nearExcluded[target]);
        if (mask.data[target]) {
          // Strictly above the contour, so no vertex lands exactly on a voxel.
          field[target] = contourHu + Math.max(0.01, Math.min(above, cut));
        } else if (excluded[target]) {
          field[target] = contourHu + Math.min(-1, cut);
        } else {
          field[target] = contourHu + above;
        }
        source += 1;
        target += 1;
      }
    }
  }
  return field;
}

/** σ (voxels) of the blur that rounds filter cuts. */
const CUT_BLUR_VOXELS = 1;
/** Field range (HU) the cut indicator spans; larger than typical edge contrast near the contour. */
const CUT_FIELD_HU = 400;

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
