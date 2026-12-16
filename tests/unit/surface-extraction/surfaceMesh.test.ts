import { describe, expect, it } from 'vitest';
import {
  buildMeshArrays,
  computeBounds,
  isLeftHanded,
  localToLps,
  validateMesh,
} from '../../../src/features/surface-extraction/surfaceMesh';
import { voxelToLps } from '../../../src/utils/volumeGeometry';
import { axialGeometry } from '../../fixtures/syntheticVolume';

describe('localToLps', () => {
  it('maps padded local points onto the same LPS position as voxelToLps', () => {
    const c = Math.SQRT1_2;
    const geometry = {
      ...axialGeometry([4, 4, 4], [0.5, 0.8, 2], [-10, 20, -30]),
      rowAxisLps: [0, c, c] as [number, number, number],
      sliceDirectionLps: [0, -c, c] as [number, number, number],
    };
    // Padded grid point (3, 2, 4) ↔ source voxel (2, 1, 3).
    const local = new Float32Array([3 * 0.5, 2 * 0.8, 4 * 2]);
    const lps = localToLps(local, geometry);
    const expected = voxelToLps(geometry, [2, 1, 3]);
    expect(lps[0]).toBeCloseTo(expected[0], 5);
    expect(lps[1]).toBeCloseTo(expected[1], 5);
    expect(lps[2]).toBeCloseTo(expected[2], 5);
  });
});

describe('isLeftHanded', () => {
  it('is false for column × row = slice direction and true when mirrored', () => {
    const geometry = axialGeometry([2, 2, 2]);
    expect(isLeftHanded(geometry)).toBe(false);
    expect(isLeftHanded({ ...geometry, sliceDirectionLps: [0, 0, -1] })).toBe(true);
  });
});

describe('validateMesh', () => {
  it('rejects empty meshes, out-of-range indices and non-finite positions', () => {
    const tri = new Uint32Array([0, 1, 2]);
    const ok = new Float32Array(9);
    expect(() => validateMesh(new Float32Array(0), tri)).toThrow(/vertices/);
    expect(() => validateMesh(ok, new Uint32Array(0))).toThrow(/triangles/);
    expect(() => validateMesh(ok, new Uint32Array([0, 1, 3]))).toThrow(/out of range/);
    expect(() => validateMesh(new Float32Array([0, 0, 0, 1, 0, 0, NaN, 0, 0]), tri)).toThrow(
      /non-finite/,
    );
    expect(() => validateMesh(ok, tri)).not.toThrow();
  });
});

describe('buildMeshArrays', () => {
  const local = {
    points: new Float32Array([1, 1, 1, 2, 1, 1, 1, 2, 1]),
    triangles: new Uint32Array([0, 1, 2]),
  };

  it('uses 16-bit indices for small meshes and computes bounds and normals', () => {
    const arrays = buildMeshArrays(local, axialGeometry([3, 3, 3]));
    expect(arrays.indices).toBeInstanceOf(Uint16Array);
    expect(arrays.vertexCount).toBe(3);
    expect(arrays.triangleCount).toBe(1);
    expect(arrays.boundsMm).toEqual({ min: [0, 0, 0], max: [1, 1, 0] });
    expect(Array.from(arrays.normals.slice(0, 3))).toEqual([0, 0, 1]);
  });

  it('flips winding for a left-handed frame so normals keep pointing the same way physically', () => {
    const mirrored = {
      ...axialGeometry([3, 3, 3]),
      sliceDirectionLps: [0, 0, -1] as [number, number, number],
    };
    const arrays = buildMeshArrays(local, mirrored);
    expect(Array.from(arrays.indices)).toEqual([0, 2, 1]);
    expect(Array.from(arrays.normals.slice(0, 3), (v) => v + 0)).toEqual([0, 0, -1]);
  });
});

describe('computeBounds', () => {
  it('returns per-axis min and max', () => {
    expect(computeBounds(new Float32Array([1, -2, 3, -1, 5, 0]))).toEqual({
      min: [-1, -2, 0],
      max: [1, 5, 3],
    });
  });
});
