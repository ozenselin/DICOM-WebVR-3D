import { describe, expect, it } from 'vitest';
import type { ImageOrientation, Vec3 } from '../../src/utils/sliceGeometry';
import {
  buildVolumeGeometry,
  orderSlices,
  voxelIndex,
  voxelToLps,
} from '../../src/utils/volumeGeometry';

const AXIAL: ImageOrientation = [1, 0, 0, 0, 1, 0];
const slice = (name: string, ipp: Vec3) => ({ name, imagePositionPatientLps: ipp });

describe('orderSlices', () => {
  it('sorts by position along the normal, regardless of input order', () => {
    const result = orderSlices(
      [slice('c', [0, 0, 2]), slice('a', [0, 0, 0]), slice('b', [0, 0, 1])],
      AXIAL,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.sorted.map((s) => s.name)).toEqual(['a', 'b', 'c']);
    expect(result.normal).toEqual([0, 0, 1]);
    expect(result.sliceSpacingMm).toBeCloseTo(1, 9);
  });

  it('derives spacing from positions (not Slice Thickness) with negative Z values', () => {
    const result = orderSlices(
      [slice('top', [0, 0, -87]), slice('bottom', [0, 0, -89.5]), slice('mid', [0, 0, -88.25])],
      AXIAL,
    );
    expect(result.ok && result.sorted.map((s) => s.name)).toEqual(['bottom', 'mid', 'top']);
    expect(result.ok && result.sliceSpacingMm).toBeCloseTo(1.25, 9);
  });

  it('sorts along an oblique normal', () => {
    const c = Math.SQRT1_2;
    // first = x, second = (0, c, c) → normal = (0, -c, c)
    const oblique: ImageOrientation = [1, 0, 0, 0, c, c];
    const n: Vec3 = [0, -c, c];
    const at = (k: number): Vec3 => [0, n[1] * k * 2, n[2] * k * 2];
    const result = orderSlices(
      [slice('k2', at(2)), slice('k0', at(0)), slice('k1', at(1))],
      oblique,
    );
    expect(result.ok && result.sorted.map((s) => s.name)).toEqual(['k0', 'k1', 'k2']);
    expect(result.ok && result.sliceSpacingMm).toBeCloseTo(2, 9);
  });

  it('rejects fewer than two slices', () => {
    expect(orderSlices([slice('a', [0, 0, 0])], AXIAL).ok).toBe(false);
  });

  it('rejects duplicate positions', () => {
    const result = orderSlices([slice('a', [0, 0, 0]), slice('b', [0, 0, 0])], AXIAL);
    expect(!result.ok && result.reason).toMatch(/same position/);
  });

  it('rejects irregular gaps', () => {
    const result = orderSlices(
      [slice('a', [0, 0, 0]), slice('b', [0, 0, 1]), slice('c', [0, 0, 2]), slice('d', [0, 0, 4])],
      AXIAL,
    );
    expect(!result.ok && result.reason).toMatch(/irregular/);
  });

  it('tolerates sub-tolerance rounding in gaps', () => {
    const result = orderSlices(
      [slice('a', [0, 0, 0]), slice('b', [0, 0, 1.0004]), slice('c', [0, 0, 2])],
      AXIAL,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects sheared stacks whose origins drift in-plane', () => {
    const result = orderSlices(
      [slice('a', [0, 0, 0]), slice('b', [0.5, 0, 1]), slice('c', [1, 0, 2])],
      AXIAL,
    );
    expect(!result.ok && result.reason).toMatch(/sheared|tilted/);
  });

  it('rejects a degenerate orientation', () => {
    const result = orderSlices([slice('a', [0, 0, 0]), slice('b', [0, 0, 1])], [1, 0, 0, 1, 0, 0]);
    expect(result.ok).toBe(false);
  });
});

describe('buildVolumeGeometry / voxelToLps', () => {
  const geometry = buildVolumeGeometry({
    rows: 4,
    columns: 3,
    sliceCount: 5,
    pixelSpacingMm: [0.8, 0.5], // [row spacing, column spacing]
    sliceSpacingMm: 2,
    orientation: AXIAL,
    normal: [0, 0, 1],
    originLpsMm: [-10, -20, -30],
  });

  it('orders dimensions and spacing as [columns, rows, slices]', () => {
    expect(geometry.dimensions).toEqual([3, 4, 5]);
    expect(geometry.spacingMm).toEqual([0.5, 0.8, 2]);
    expect(geometry.columnAxisLps).toEqual([1, 0, 0]);
    expect(geometry.rowAxisLps).toEqual([0, 1, 0]);
  });

  it('maps voxel centres to LPS using column spacing along the first IOP vector', () => {
    expect(voxelToLps(geometry, [0, 0, 0])).toEqual([-10, -20, -30]);
    expect(voxelToLps(geometry, [2, 0, 0])).toEqual([-9, -20, -30]);
    expect(voxelToLps(geometry, [0, 3, 0])).toEqual([-10, -20 + 2.4000000000000004, -30]);
    expect(voxelToLps(geometry, [0, 0, 4])).toEqual([-10, -20, -22]);
  });

  it('maps an oblique orientation', () => {
    const c = Math.SQRT1_2;
    const oblique = buildVolumeGeometry({
      rows: 2,
      columns: 2,
      sliceCount: 2,
      pixelSpacingMm: [1, 1],
      sliceSpacingMm: 1,
      orientation: [1, 0, 0, 0, c, c],
      normal: [0, -c, c],
      originLpsMm: [0, 0, 0],
    });
    const p = voxelToLps(oblique, [0, 1, 1]);
    expect(p[0]).toBeCloseTo(0, 9);
    expect(p[1]).toBeCloseTo(0, 9);
    expect(p[2]).toBeCloseTo(2 * c, 9);
  });

  it('uses the x + columns * (y + rows * z) index convention', () => {
    expect(voxelIndex(geometry, 0, 0, 0)).toBe(0);
    expect(voxelIndex(geometry, 1, 0, 0)).toBe(1);
    expect(voxelIndex(geometry, 0, 1, 0)).toBe(3);
    expect(voxelIndex(geometry, 0, 0, 1)).toBe(12);
    expect(voxelIndex(geometry, 2, 3, 4)).toBe(59);
  });
});
