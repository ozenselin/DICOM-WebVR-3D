import { describe, expect, it } from 'vitest';
import {
  estimateSliceSpacingMm,
  sliceNormal,
  type ImageOrientation,
  type Vec3,
} from '../../src/utils/sliceGeometry';

const AXIAL: ImageOrientation = [1, 0, 0, 0, 1, 0];

describe('sliceNormal', () => {
  it('is +z (superior in LPS) for a standard axial orientation', () => {
    expect(sliceNormal(AXIAL)).toEqual([0, 0, 1]);
  });

  it('is first × second for a coronal orientation', () => {
    const normal = sliceNormal([1, 0, 0, 0, 0, -1]);
    expect(normal?.[0]).toBeCloseTo(0);
    expect(normal?.[1]).toBeCloseTo(1);
    expect(normal?.[2]).toBeCloseTo(0);
  });

  it('returns null for parallel direction cosines', () => {
    expect(sliceNormal([1, 0, 0, 1, 0, 0])).toBeNull();
  });
});

describe('estimateSliceSpacingMm', () => {
  it('measures spacing along the normal independent of input order', () => {
    const positions: Vec3[] = [
      [-85.95, -97.95, 109.5],
      [-85.95, -97.95, 107.5],
      [-85.95, -97.95, 108.5],
    ];
    expect(estimateSliceSpacingMm(positions, AXIAL)).toBeCloseTo(1.0, 10);
  });

  it('projects positions onto an oblique normal instead of using z alone', () => {
    const c = Math.SQRT1_2;
    // Rotated 45° about x: normal = (0, -c, c). Slices 2 mm apart along it.
    const orientation: ImageOrientation = [1, 0, 0, 0, c, c];
    const normal: Vec3 = [0, -c, c];
    const positions: Vec3[] = [0, 1, 2, 3].map(
      (i) => [0, normal[1] * 2 * i, normal[2] * 2 * i] as Vec3,
    );
    expect(estimateSliceSpacingMm(positions, orientation)).toBeCloseTo(2, 10);
  });

  it('uses the median gap so one irregular gap does not dominate', () => {
    const positions: Vec3[] = [0, 1, 2, 3, 10].map((z) => [0, 0, z] as Vec3);
    expect(estimateSliceSpacingMm(positions, AXIAL)).toBe(1);
  });

  it('returns null for fewer than two slices or coincident positions', () => {
    expect(estimateSliceSpacingMm([[0, 0, 0]], AXIAL)).toBeNull();
    expect(
      estimateSliceSpacingMm(
        [
          [0, 0, 5],
          [0, 0, 5],
          [0, 0, 5],
        ],
        AXIAL,
      ),
    ).toBeNull();
  });
});
