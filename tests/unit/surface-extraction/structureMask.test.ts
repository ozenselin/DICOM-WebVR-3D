// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildStructureMask } from '../../../src/features/surface-extraction/structureMask';
import { extractSurface } from '../../../src/features/surface-extraction/extractSurface';
import { toSurfaceParams } from '../../../src/features/surface-extraction/surfaceParams';
import { thresholdSettingsFor } from '../../../src/features/surface-extraction/thresholdPresets';
import { axialGeometry } from '../../fixtures/syntheticVolume';

/**
 * 40 × 40 × 30 synthetic CTA-like scene (1 mm voxels), soft tissue 40 HU:
 * - a contrast-filled vessel (350 HU, radius 2 mm) along x, free in tissue;
 * - a dense bone block (1000 HU) with a 2-voxel blurred edge ramp (500 HU),
 *   i.e. the partial-volume shell that falls in the arterial HU range;
 * - a thin bone plate (450 HU) attached to the block;
 * - an enhancing organ-like blob (300 HU, radius 6 mm).
 */
function scene() {
  const [nx, ny, nz] = [40, 40, 30];
  const hu = new Float32Array(nx * ny * nz).fill(40);
  const at = (x: number, y: number, z: number) => x + nx * (y + ny * z);
  for (let z = 0; z < nz; z += 1)
    for (let y = 0; y < ny; y += 1)
      for (let x = 0; x < nx; x += 1) {
        const i = at(x, y, z);
        if (Math.hypot(y - 8, z - 8) <= 2) hu[i] = 350; // vessel
        const inBlockX = x >= 4 && x <= 15;
        const inBlockY = y >= 26 && y <= 35;
        const inBlockZ = z >= 18 && z <= 27;
        if (inBlockX && inBlockY && inBlockZ) {
          const edge = x < 6 || x > 13 || y < 28 || y > 33 || z < 20 || z > 25;
          hu[i] = edge ? 500 : 1000;
        }
        if (x >= 16 && x <= 30 && y >= 26 && y <= 35 && z === 22) hu[i] = 450; // plate
        if (Math.hypot(x - 30, y - 12, z - 20) <= 6) hu[i] = 300; // organ-like blob
      }
  return {
    dims: [nx, ny, nz] as [number, number, number],
    hu,
    at,
    geometry: axialGeometry([nx, ny, nz], [1, 1, 1]),
  };
}

describe('buildStructureMask', () => {
  const { hu, geometry } = scene();
  const inside = (
    mask: ReturnType<typeof buildStructureMask>['mask'],
    x: number,
    y: number,
    z: number,
  ) => mask.data[x + 1 + mask.dimensions[0] * (y + 1 + mask.dimensions[1] * (z + 1))];

  it('Arteries keep the free vessel and drop bone edges, thin bone and blobs', () => {
    const { mask, stats } = buildStructureMask(
      hu,
      geometry,
      toSurfaceParams(thresholdSettingsFor('arteries')),
    );
    expect(inside(mask, 20, 8, 8)).toBe(1); // vessel
    expect(inside(mask, 5, 30, 22)).toBe(0); // bone edge ramp
    expect(inside(mask, 24, 30, 22)).toBe(0); // attached thin plate
    expect(inside(mask, 30, 12, 20)).toBe(0); // organ-like blob
    expect(stats.boneExcludedVoxelCount).toBeGreaterThan(0);
    expect(stats.nonTubularRemovedVoxelCount).toBeGreaterThan(0);
  });

  it('a plain band (filters off) cannot tell them apart', () => {
    const { mask } = buildStructureMask(hu, geometry, {
      ...toSurfaceParams(thresholdSettingsFor('arteries')),
      excludeBone: false,
      tubularOnly: false,
      minimumComponentVoxels: 0,
    });
    expect(inside(mask, 20, 8, 8)).toBe(1);
    expect(inside(mask, 5, 30, 22)).toBe(1);
    expect(inside(mask, 24, 30, 22)).toBe(1);
    expect(inside(mask, 30, 12, 20)).toBe(1);
  });

  it('Bone keeps dense bone and attached thin bone but not the free vessel', () => {
    const vesselBright = Float32Array.from(hu, (v) => (v === 350 ? 450 : v)); // vessel ≥ bone band
    const { mask } = buildStructureMask(
      vesselBright,
      geometry,
      toSurfaceParams(thresholdSettingsFor('bone')),
    );
    expect(inside(mask, 10, 30, 22)).toBe(1); // dense core
    expect(inside(mask, 5, 30, 22)).toBe(1); // edge ramp
    expect(inside(mask, 19, 30, 22)).toBe(1); // plate within reach
    expect(inside(mask, 30, 30, 22)).toBe(0); // plate beyond reach (> 6 mm)
    expect(inside(mask, 20, 8, 8)).toBe(0); // contrast vessel
  });

  it('Bone fills enclosed marrow', () => {
    const [nx, ny, nz] = [20, 20, 6];
    const marrow = new Float32Array(nx * ny * nz).fill(40);
    for (let z = 0; z < nz; z += 1)
      for (let y = 4; y <= 15; y += 1)
        for (let x = 4; x <= 15; x += 1) {
          const cortex = x === 4 || x === 15 || y === 4 || y === 15;
          marrow[x + nx * (y + ny * z)] = cortex ? 900 : 250;
        }
    const { mask, stats } = buildStructureMask(
      marrow,
      axialGeometry([nx, ny, nz], [1, 1, 1]),
      toSurfaceParams(thresholdSettingsFor('bone')),
    );
    expect(stats.filledVoxelCount).toBe(10 * 10 * nz);
    expect(mask.data[10 + 1 + (nx + 2) * (10 + 1 + (ny + 2) * 3)]).toBe(1);
  });

  it('never modifies the HU data', () => {
    const copy = Float32Array.from(hu);
    buildStructureMask(hu, geometry, toSurfaceParams(thresholdSettingsFor('arteries')));
    expect(hu).toEqual(copy);
  });
});

describe('extractSurface with the Arteries preset', () => {
  it('explains that arteries need contrast when nothing is in the band', () => {
    const n = 12;
    const result = extractSurface(
      { id: 'v', geometry: axialGeometry([n, n, n]), huData: new Float32Array(n * n * n).fill(40) },
      toSurfaceParams(thresholdSettingsFor('arteries')),
    );
    expect(result).toMatchObject({ ok: false, kind: 'empty-mask' });
    expect(!result.ok && result.message).toMatch(/contrast-enhanced CT/);
  });
});
