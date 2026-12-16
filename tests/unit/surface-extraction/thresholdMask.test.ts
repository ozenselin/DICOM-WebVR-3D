import { describe, expect, it } from 'vitest';
import {
  buildPaddedMask,
  removeSmallComponents,
} from '../../../src/features/surface-extraction/thresholdMask';

/** Padded index for source voxel (x, y, z). */
const p = (dims: [number, number, number], x: number, y: number, z: number) =>
  x + 1 + dims[0] * (y + 1 + dims[1] * (z + 1));

describe('buildPaddedMask', () => {
  it('marks voxels inside an inclusive band and pads every side with zeros', () => {
    // 3 × 2 × 1 volume
    const hu = new Float32Array([249, 250, 400, 550, 551, Infinity]);
    const mask = buildPaddedMask(hu, [3, 2, 1], { minimumHu: 250, maximumHu: 550 });
    expect(mask.dimensions).toEqual([5, 4, 3]);
    expect(mask.insideVoxelCount).toBe(3);
    const d = mask.dimensions;
    expect([
      mask.data[p(d, 0, 0, 0)],
      mask.data[p(d, 1, 0, 0)],
      mask.data[p(d, 2, 0, 0)],
      mask.data[p(d, 0, 1, 0)],
      mask.data[p(d, 1, 1, 0)],
      mask.data[p(d, 2, 1, 0)],
    ]).toEqual([0, 1, 1, 1, 0, 0]);
    // Border planes are empty.
    const sum = mask.data.reduce((a, b) => a + b, 0);
    expect(sum).toBe(3);
  });

  it('supports an open upper bound', () => {
    const hu = new Float32Array([600, 650, 3000]);
    const mask = buildPaddedMask(hu, [3, 1, 1], { minimumHu: 650, maximumHu: Infinity });
    expect(mask.insideVoxelCount).toBe(2);
  });

  it('excludes band voxels touching a voxel at or above the edge HU (26-neighbourhood)', () => {
    // 4 × 4 × 1 slice: a bone voxel at (0,0); band voxels at (1,1) diagonal and (3,3) far.
    const hu = new Float32Array(16).fill(-1000);
    hu[0] = 700;
    hu[1 + 4 * 1] = 400;
    hu[3 + 4 * 3] = 400;
    const mask = buildPaddedMask(
      hu,
      [4, 4, 1],
      { minimumHu: 250, maximumHu: 550 },
      { excludeNeighboursAtOrAboveHu: 650 },
    );
    expect(mask.insideVoxelCount).toBe(1);
    expect(mask.excludedEdgeVoxelCount).toBe(1);
    expect(mask.data[p(mask.dimensions, 3, 3, 0)]).toBe(1);
    expect(mask.data[p(mask.dimensions, 1, 1, 0)]).toBe(0);
  });

  it('never modifies the HU data', () => {
    const hu = new Float32Array([300, 700]);
    buildPaddedMask(
      hu,
      [2, 1, 1],
      { minimumHu: 250, maximumHu: 550 },
      { excludeNeighboursAtOrAboveHu: 650 },
    );
    expect(Array.from(hu)).toEqual([300, 700]);
  });

  it('rejects mismatched dimensions', () => {
    expect(() =>
      buildPaddedMask(new Float32Array(5), [2, 2, 1], { minimumHu: 0, maximumHu: 1 }),
    ).toThrow();
  });
});

describe('removeSmallComponents', () => {
  it('removes components below the size limit and keeps diagonal neighbours connected', () => {
    // 6 × 6 × 1: a diagonal pair (26-connected, size 2) and an isolated voxel (size 1).
    const hu = new Float32Array(36).fill(-1000);
    hu[0] = 400;
    hu[1 + 6] = 400;
    hu[5 + 6 * 5] = 400;
    const mask = buildPaddedMask(hu, [6, 6, 1], { minimumHu: 250, maximumHu: 550 });
    const result = removeSmallComponents(mask, 2);
    expect(result).toEqual({ removedVoxelCount: 1, keptComponentCount: 1 });
    expect(mask.insideVoxelCount).toBe(2);
    expect(mask.data[p(mask.dimensions, 5, 5, 0)]).toBe(0);
    expect(mask.data[p(mask.dimensions, 1, 1, 0)]).toBe(1);
  });

  it('connects voxels across slices', () => {
    const hu = new Float32Array(2 * 2 * 3).fill(-1000);
    hu[0] = 400; // (0,0,0)
    hu[3 + 4] = 400; // (1,1,1)
    hu[0 + 8] = 400; // (0,0,2)
    const mask = buildPaddedMask(hu, [2, 2, 3], { minimumHu: 250, maximumHu: 550 });
    expect(removeSmallComponents(mask, 3)).toEqual({ removedVoxelCount: 0, keptComponentCount: 1 });
  });
});
