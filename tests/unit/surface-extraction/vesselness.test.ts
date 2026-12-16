// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  computeVesselness,
  frangiBrightTube,
  symmetricEigenvalues,
} from '../../../src/features/surface-extraction/vesselness';

describe('symmetricEigenvalues', () => {
  it('matches known eigenvalues (descending)', () => {
    const out = new Float64Array(3);
    symmetricEigenvalues(2, 3, 9, 0, 0, 4, out); // blocks [2] and [[3,4],[4,9]] → 11, 2, 1
    expect(Array.from(out).map((v) => Number(v.toFixed(9)))).toEqual([11, 2, 1]);
    symmetricEigenvalues(5, -1, 3, 0, 0, 0, out);
    expect(Array.from(out)).toEqual([5, 3, -1]);
  });

  it('preserves trace and determinant for a dense matrix', () => {
    const out = new Float64Array(3);
    const [xx, yy, zz, xy, xz, yz] = [4, -2, 1, 1.5, -0.7, 2.2];
    symmetricEigenvalues(xx, yy, zz, xy, xz, yz, out);
    const det = xx * (yy * zz - yz * yz) - xy * (xy * zz - yz * xz) + xz * (xy * yz - yy * xz);
    expect(out[0] + out[1] + out[2]).toBeCloseTo(xx + yy + zz, 9);
    expect(out[0] * out[1] * out[2]).toBeCloseTo(det, 9);
  });
});

describe('frangiBrightTube', () => {
  const f = (l: number[]) => frangiBrightTube(l, 0.5, 0.5, 100);
  it('responds to bright tubes but not to plates, blobs or dark structures', () => {
    const tube = f([-1, -300, -300]);
    expect(tube).toBeGreaterThan(0.8);
    expect(f([-1, -2, -300])).toBeLessThan(0.05 * tube); // plate
    expect(f([-300, -300, -300])).toBeLessThan(0.2 * tube); // blob
    expect(f([1, 300, 300])).toBe(0); // dark tube
    expect(f([-1, -3, -3])).toBeLessThan(0.01); // too faint
  });
});

describe('computeVesselness', () => {
  /** 24³ volume (1 mm) with a bright tube along x and a bright plate, both 300 HU over 0. */
  function phantom() {
    const n = 24;
    const hu = new Float32Array(n * n * n);
    const at = (x: number, y: number, z: number) => x + n * (y + n * z);
    for (let z = 0; z < n; z += 1)
      for (let y = 0; y < n; y += 1)
        for (let x = 0; x < n; x += 1) {
          if (Math.hypot(y - 6, z - 12) <= 1.6) hu[at(x, y, z)] = 300; // tube, radius ≈ 1.6 mm
          if (y >= 16 && y <= 18) hu[at(x, y, z)] = 300; // plate, 3 mm thick
        }
    return { n, hu, at };
  }

  it('separates a tube from a plate of the same HU', () => {
    const { n, hu, at } = phantom();
    const tubeCentre = at(12, 6, 12);
    const plateCentre = at(12, 17, 12);
    const { response, bestScaleMm } = computeVesselness(
      hu,
      [n, n, n],
      [1, 1, 1],
      Int32Array.of(tubeCentre, plateCentre),
      { scalesMm: [0.9, 1.4, 2.2], contrastHu: 120 },
    );
    expect(response[0]).toBeGreaterThan(0.3);
    expect(response[1]).toBeLessThan(0.05);
    expect([0.9, 1.4, 2.2].map(Math.fround)).toContain(bestScaleMm[0]);
  });

  it('evaluates coarse scales on a block-averaged copy with similar results', () => {
    const { n, hu, at } = phantom();
    // σ = 2.2 mm on 0.5 mm voxels → block factor 3; the tube still responds.
    const { response } = computeVesselness(
      hu,
      [n, n, n],
      [0.5, 0.5, 0.5],
      Int32Array.of(at(12, 6, 12)),
      {
        scalesMm: [1.1],
      },
    );
    expect(response[0]).toBeGreaterThan(0.3);
  });

  it('returns empty results for no candidates', () => {
    const { n, hu } = phantom();
    const result = computeVesselness(hu, [n, n, n], [1, 1, 1], new Int32Array(0), {
      scalesMm: [1],
    });
    expect(result.response.length).toBe(0);
  });
});
