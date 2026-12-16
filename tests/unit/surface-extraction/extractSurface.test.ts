// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { extractSurface } from '../../../src/features/surface-extraction/extractSurface';
import {
  formatBand,
  toSurfaceParams,
  type SurfaceRequestParams,
  type SurfaceStage,
} from '../../../src/features/surface-extraction/surfaceParams';
import { thresholdSettingsFor } from '../../../src/features/surface-extraction/thresholdPresets';
import { axialGeometry, sphereVolume } from '../../fixtures/syntheticVolume';

const params = (overrides: Partial<SurfaceRequestParams> = {}): SurfaceRequestParams => ({
  presetId: 'arteries',
  label: 'Arteries',
  colorHex: '#df788a',
  minimumHu: 250,
  maximumHu: 550,
  excludeBone: false,
  tubularOnly: false,
  requireDenseBone: false,
  minimumComponentVoxels: 0,
  ...overrides,
});

const n = 16;
const volume = {
  id: 'vol-1',
  geometry: axialGeometry([n, n, n], [0.5, 0.5, 2], [-10, -20, -30]),
  huData: sphereVolume(n, 5),
};

describe('extractSurface', () => {
  it('returns an LPS mesh whose bounds match the sphere in physical space', () => {
    const stages: SurfaceStage[] = [];
    const result = extractSurface(volume, params(), {
      id: 'mesh-1',
      now: () => new Date('2026-01-01T00:00:00Z'),
      onStage: (stage) => stages.push(stage),
    });
    expect(stages).toEqual(['building-mask', 'filtering', 'marching-cubes', 'building-mesh']);
    if (!result.ok) throw new Error(result.message);
    const { mesh } = result;
    expect(mesh).toMatchObject({
      id: 'mesh-1',
      sourceVolumeId: 'vol-1',
      presetId: 'arteries',
      createdAtIso: '2026-01-01T00:00:00.000Z',
    });
    expect(mesh.triangleCount).toBeGreaterThan(0);
    expect(mesh.positions.length).toBe(mesh.vertexCount * 3);
    expect(mesh.normals.length).toBe(mesh.vertexCount * 3);
    expect(mesh.indices.length).toBe(mesh.triangleCount * 3);

    // Sphere centre (voxel 7.5) → LPS origin + 7.5 × spacing.
    const centre = [-10 + 7.5 * 0.5, -20 + 7.5 * 0.5, -30 + 7.5 * 2];
    for (let axis = 0; axis < 3; axis += 1) {
      const mid = (mesh.boundsMm.min[axis] + mesh.boundsMm.max[axis]) / 2;
      expect(mid).toBeCloseTo(centre[axis], 3);
    }
    // The iso-surface sits where HU crosses the 250 HU contour between an inside
    // (400) and outside (−1000) voxel: 150/1400 of a voxel beyond the last inside
    // centre. Inside centres span 9 voxels along z → (9 + 2 × 0.107) × 2 mm ≈ 18.4 mm.
    const extentZ = mesh.boundsMm.max[2] - mesh.boundsMm.min[2];
    expect(extentZ).toBeGreaterThan(18);
    expect(extentZ).toBeLessThan(19.5);
    expect(mesh.maskVolumeMm3).toBeCloseTo(mesh.maskVoxelCount * 0.5 * 0.5 * 2, 6);
  });

  it('reports an empty mask without throwing', () => {
    const result = extractSurface(volume, params({ minimumHu: 2000, maximumHu: 3000 }));
    expect(result).toMatchObject({ ok: false, kind: 'empty-mask' });
    expect(!result.ok && result.message).toMatch(/2000 to 3000 HU/);
  });

  it('reports a mask emptied by filtering', () => {
    const result = extractSurface(volume, params({ minimumComponentVoxels: 100_000 }));
    expect(!result.ok && result.message).toMatch(/after filtering/);
  });

  it('rejects an inverted band', () => {
    expect(extractSurface(volume, params({ minimumHu: 600, maximumHu: 500 }))).toMatchObject({
      ok: false,
      kind: 'invalid-band',
    });
  });
});

describe('toSurfaceParams / formatBand', () => {
  it('maps settings to worker parameters', () => {
    expect(toSurfaceParams(thresholdSettingsFor('arteries'))).toEqual({
      presetId: 'arteries',
      label: 'Arteries',
      colorHex: '#df788a',
      minimumHu: 150,
      maximumHu: 650,
      excludeBone: true,
      tubularOnly: true,
      requireDenseBone: false,
      minimumComponentVoxels: 50,
    });
    expect(toSurfaceParams(thresholdSettingsFor('bone'))).toMatchObject({
      minimumHu: 400,
      maximumHu: Infinity,
      excludeBone: false,
      tubularOnly: false,
      requireDenseBone: true,
    });
  });

  it('formats open and closed bands', () => {
    expect(formatBand({ minimumHu: 250, maximumHu: 550 })).toBe('250 to 550 HU');
    expect(formatBand({ minimumHu: 650, maximumHu: Infinity })).toBe('650 HU and above');
  });
});
