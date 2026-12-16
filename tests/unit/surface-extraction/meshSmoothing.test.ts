// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { extractLocalSurface } from '../../../src/features/surface-extraction/marchingCubes';
import { taubinSmooth } from '../../../src/features/surface-extraction/meshSmoothing';
import { buildPaddedMask } from '../../../src/features/surface-extraction/thresholdMask';
import { sphereVolume } from '../../fixtures/syntheticVolume';

function radii(points: Float32Array, centre: number) {
  const r: number[] = [];
  for (let i = 0; i < points.length; i += 3)
    r.push(Math.hypot(points[i] - centre, points[i + 1] - centre, points[i + 2] - centre));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / r.length);
  return { mean, sd };
}

describe('taubinSmooth', () => {
  it('removes voxel staircase ripples without shrinking a sphere', () => {
    const n = 24;
    const surface = extractLocalSurface(
      buildPaddedMask(sphereVolume(n, 8), [n, n, n], { minimumHu: 250, maximumHu: 550 }),
      [1, 1, 1],
    );
    const centre = 12.5; // padded-grid centre in the local frame
    const before = radii(surface.points, centre);
    taubinSmooth(surface.points, surface.triangles);
    const after = radii(surface.points, centre);
    expect(after.sd).toBeLessThan(0.6 * before.sd);
    expect(Math.abs(after.mean - before.mean)).toBeLessThan(0.15);
  });

  it('leaves empty meshes alone', () => {
    const points = new Float32Array(0);
    taubinSmooth(points, new Uint32Array(0));
    expect(points.length).toBe(0);
  });
});
