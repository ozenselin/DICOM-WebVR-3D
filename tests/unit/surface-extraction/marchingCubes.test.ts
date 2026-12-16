// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  extractLocalSurface,
  unpackTriangles,
} from '../../../src/features/surface-extraction/marchingCubes';
import { computeVertexNormals } from '../../../src/features/surface-extraction/surfaceMesh';
import { buildPaddedMask } from '../../../src/features/surface-extraction/thresholdMask';
import { edgeUseCounts, sphereVolume } from '../../fixtures/syntheticVolume';

const BAND = { minimumHu: 250, maximumHu: 550 };

describe('unpackTriangles', () => {
  it('unpacks vtk [3, a, b, c, …] cells into a flat index list', () => {
    expect(Array.from(unpackTriangles([3, 0, 1, 2, 3, 2, 1, 3]))).toEqual([0, 1, 2, 2, 1, 3]);
  });

  it('rejects non-triangle cells', () => {
    expect(() => unpackTriangles([4, 0, 1, 2, 3])).toThrow(/triangle/);
  });
});

describe('extractLocalSurface (vtk.js ImageMarchingCubes)', () => {
  it('produces a closed genus-0 surface for a sphere with outward normals', () => {
    const n = 20;
    const mask = buildPaddedMask(sphereVolume(n, 6), [n, n, n], BAND);
    const surface = extractLocalSurface(mask, [1, 1, 1]);
    const vertices = surface.points.length / 3;
    const triangles = surface.triangles.length / 3;

    expect(triangles).toBeGreaterThan(0);
    // Every edge shared by exactly two triangles → closed; Euler V − E + F = 2 → genus 0.
    const edges = edgeUseCounts(surface.triangles);
    expect([...edges.values()].every((count) => count === 2)).toBe(true);
    expect(vertices - edges.size + triangles).toBe(2);

    // Local frame: padded grid point i ↔ source voxel i − 1, so the centre is at 10.5.
    const normals = computeVertexNormals(surface.points, surface.triangles);
    for (let i = 0; i < surface.points.length; i += 3) {
      const d = [
        surface.points[i] - 10.5,
        surface.points[i + 1] - 10.5,
        surface.points[i + 2] - 10.5,
      ];
      expect(d[0] * normals[i] + d[1] * normals[i + 1] + d[2] * normals[i + 2]).toBeGreaterThan(0);
    }
  });

  it('closes surfaces of structures touching the volume edge (zero padding)', () => {
    const n = 6;
    const hu = new Float32Array(n * n * n).fill(400); // everything inside the band
    const surface = extractLocalSurface(buildPaddedMask(hu, [n, n, n], BAND), [1, 1, 1]);
    const edges = edgeUseCounts(surface.triangles);
    expect([...edges.values()].every((count) => count === 2)).toBe(true);
  });

  it('scales points by spacing', () => {
    const n = 4;
    const hu = new Float32Array(n * n * n).fill(-1000);
    hu[1 + n * (1 + n * 1)] = 400; // single voxel at (1,1,1)
    const surface = extractLocalSurface(buildPaddedMask(hu, [n, n, n], BAND), [0.5, 2, 3]);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < surface.points.length; i += 3) {
      minX = Math.min(minX, surface.points[i]);
      maxX = Math.max(maxX, surface.points[i]);
      minZ = Math.min(minZ, surface.points[i + 2]);
      maxZ = Math.max(maxZ, surface.points[i + 2]);
    }
    // Padded index 2 ± half a voxel at the 0.5 iso-level.
    expect(minX).toBeCloseTo(0.75, 6);
    expect(maxX).toBeCloseTo(1.25, 6);
    expect(minZ).toBeCloseTo(4.5, 6);
    expect(maxZ).toBeCloseTo(7.5, 6);
  });
});
