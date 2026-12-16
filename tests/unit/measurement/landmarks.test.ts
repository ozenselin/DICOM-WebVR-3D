import { describe, expect, it } from 'vitest';
import {
  createLandmark,
  distanceMm,
  measurementForSelection,
  nextLandmarkLabel,
  sanitizeLandmarkLabel,
  toggleSelection,
} from '../../../src/features/measurement/landmarks';
import type { Landmark } from '../../../src/types/annotations';
import type { VolumeGeometry } from '../../../src/types/volume';
import { axialGeometry } from '../../fixtures/syntheticVolume';

const at = (geometry: VolumeGeometry, x: number, y: number, z: number, id: string) => {
  const landmark = createLandmark(geometry, z, x, y, id, {
    id,
    now: () => new Date('2026-01-01T00:00:00Z'),
  });
  if (!landmark) throw new Error('outside volume');
  return landmark;
};

describe('createLandmark', () => {
  const geometry = axialGeometry([192, 232, 200], [0.9, 0.9, 1], [-85.95, -97.95, -89.5]);

  it('maps pixel column/row and slice through the volume affine to LPS mm', () => {
    const landmark = at(geometry, 10, 20, 100, 'A');
    expect(landmark).toMatchObject({ sliceIndex: 100, pixelColumn: 10, pixelRow: 20 });
    expect(landmark.worldLpsMm[0]).toBeCloseTo(-85.95 + 10 * 0.9, 9);
    expect(landmark.worldLpsMm[1]).toBeCloseTo(-97.95 + 20 * 0.9, 9);
    expect(landmark.worldLpsMm[2]).toBeCloseTo(-89.5 + 100, 9);
  });

  it('maps through an oblique orientation', () => {
    const c = Math.SQRT1_2;
    const oblique: VolumeGeometry = {
      ...axialGeometry([4, 4, 4], [1, 2, 3], [0, 0, 0]),
      rowAxisLps: [0, c, c],
      sliceDirectionLps: [0, -c, c],
    };
    const p = at(oblique, 1, 1, 1, 'A').worldLpsMm;
    // x·1·(1,0,0) + y·2·(0,c,c) + z·3·(0,−c,c)
    expect(p[0]).toBeCloseTo(1, 9);
    expect(p[1]).toBeCloseTo(2 * c - 3 * c, 9);
    expect(p[2]).toBeCloseTo(2 * c + 3 * c, 9);
  });

  it('rejects positions outside the volume or non-integer pixels', () => {
    expect(createLandmark(geometry, 200, 0, 0, 'x')).toBeNull();
    expect(createLandmark(geometry, 0, 192, 0, 'x')).toBeNull();
    expect(createLandmark(geometry, 0, -1, 0, 'x')).toBeNull();
    expect(createLandmark(geometry, 0, 1.5, 0, 'x')).toBeNull();
  });
});

describe('distance', () => {
  it('uses physical spacing, not pixel counts', () => {
    const geometry = axialGeometry([10, 10, 10], [0.9, 0.9, 2.5]);
    const a = at(geometry, 0, 0, 0, 'A');
    const b = at(geometry, 3, 4, 0, 'B');
    expect(distanceMm(a.worldLpsMm, b.worldLpsMm)).toBeCloseTo(4.5, 9); // 2.7, 3.6
    const c = at(geometry, 0, 0, 2, 'C');
    expect(distanceMm(a.worldLpsMm, c.worldLpsMm)).toBeCloseTo(5, 9);
  });

  it('is the same for the same two voxels in any orientation of the volume axes', () => {
    const axial = axialGeometry([10, 10, 10], [0.5, 0.8, 1.5], [3, -2, 7]);
    const c = Math.SQRT1_2;
    const rotated: VolumeGeometry = {
      ...axial,
      columnAxisLps: [c, c, 0],
      rowAxisLps: [-c, c, 0],
      sliceDirectionLps: [0, 0, 1],
    };
    const d1 = distanceMm(at(axial, 1, 2, 3, 'A').worldLpsMm, at(axial, 7, 5, 9, 'B').worldLpsMm);
    const d2 = distanceMm(
      at(rotated, 1, 2, 3, 'A').worldLpsMm,
      at(rotated, 7, 5, 9, 'B').worldLpsMm,
    );
    expect(d2).toBeCloseTo(d1, 9);
    expect(d1).toBeCloseTo(Math.hypot(6 * 0.5, 3 * 0.8, 6 * 1.5), 9);
  });
});

describe('labels and selection', () => {
  const named = (labels: string[]) =>
    labels.map((label, i) => ({ label, id: String(i) }) as Landmark);

  it('labels Point A…Z, reusing gaps, then numbers', () => {
    expect(nextLandmarkLabel([])).toBe('Point A');
    expect(nextLandmarkLabel(named(['Point A', 'Point C']))).toBe('Point B');
    const all = named(Array.from({ length: 26 }, (_, i) => `Point ${String.fromCharCode(65 + i)}`));
    expect(nextLandmarkLabel(all)).toBe('Point 27');
  });

  it('sanitises labels', () => {
    expect(sanitizeLandmarkLabel('  Left   MCA  ', 'Point A')).toBe('Left MCA');
    expect(sanitizeLandmarkLabel('   ', 'Point A')).toBe('Point A');
    expect(sanitizeLandmarkLabel('x'.repeat(40), 'P')).toHaveLength(24);
  });

  it('keeps the newest two selections', () => {
    let s = toggleSelection([null, null], 'a');
    expect(s).toEqual(['a', null]);
    s = toggleSelection(s, 'b');
    expect(s).toEqual(['a', 'b']);
    s = toggleSelection(s, 'c');
    expect(s).toEqual(['b', 'c']);
    s = toggleSelection(s, 'b');
    expect(s).toEqual(['c', null]);
  });

  it('measures only two distinct, existing landmarks', () => {
    const geometry = axialGeometry([10, 10, 10]);
    const a = at(geometry, 0, 0, 0, 'A');
    const b = at(geometry, 0, 3, 4, 'B');
    expect(measurementForSelection([a, b], ['A', 'B'])).toEqual({
      id: 'A→B',
      startLandmarkId: 'A',
      endLandmarkId: 'B',
      distanceMm: 5,
      method: 'euclidean-world-coordinate',
    });
    expect(measurementForSelection([a, b], ['A', null])).toBeNull();
    expect(measurementForSelection([a], ['A', 'B'])).toBeNull();
  });
});
