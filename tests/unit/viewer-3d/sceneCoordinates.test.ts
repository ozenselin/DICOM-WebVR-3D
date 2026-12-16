import { Matrix3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  LPS_TO_SCENE_ROTATION,
  lpsToScene,
  sceneToLps,
  volumeCentreLps,
  volumeSceneBounds,
} from '../../../src/features/viewer-3d/sceneCoordinates';
import { lpsToSceneMatrix } from '../../../src/features/viewer-3d/sceneMatrix';
import { axialGeometry } from '../../fixtures/syntheticVolume';

const origin = [0, 0, 0];

describe('LPS → scene conversion', () => {
  it('is a proper rotation (orthonormal, determinant +1)', () => {
    const [[a, b, c], [d, e, f], [g, h, i]] = LPS_TO_SCENE_ROTATION;
    const m = new Matrix3().set(a, b, c, d, e, f, g, h, i);
    expect(m.determinant()).toBe(1);
    const product = m.clone().multiply(m.clone().transpose());
    expect(product.equals(new Matrix3().identity())).toBe(true);
  });

  it('maps patient Left → +x, Superior → +y, Anterior (−P) → +z', () => {
    expect(lpsToScene([1, 0, 0], origin)).toEqual([1, 0, -0]);
    expect(lpsToScene([0, 0, 1], origin)).toEqual([0, 1, -0]);
    expect(lpsToScene([0, -1, 0], origin)).toEqual([0, 0, 1]);
  });

  it('subtracts the centre first', () => {
    expect(lpsToScene([11, 22, 33], [10, 20, 30])).toEqual([1, 3, -2]);
  });

  it('sceneToLps inverts lpsToScene', () => {
    const centre = [-85.95, -97.95, 10];
    const p = [12.5, -40.25, 77];
    const back = sceneToLps(lpsToScene(p, centre), centre);
    back.forEach((v, i) => expect(v).toBeCloseTo(p[i], 9));
  });

  it('the Matrix4 agrees with the function', () => {
    const centre = [5, -7, 9];
    const matrix = lpsToSceneMatrix(centre);
    for (const p of [
      [0, 0, 0],
      [10, -3, 2],
      [-55, 88, -90],
    ]) {
      const v = new Vector3(p[0], p[1], p[2]).applyMatrix4(matrix);
      const expected = lpsToScene(p, centre);
      expect(v.x).toBeCloseTo(expected[0], 9);
      expect(v.y).toBeCloseTo(expected[1], 9);
      expect(v.z).toBeCloseTo(expected[2], 9);
    }
  });
});

describe('volume framing', () => {
  const geometry = axialGeometry([11, 21, 5], [1, 0.5, 2], [-5, -5, -4]);

  it('centres on the middle voxel', () => {
    expect(volumeCentreLps(geometry)).toEqual([0, 0, 0]);
  });

  it('gives scene bounds and bounding radius of the voxel-centre box', () => {
    const bounds = volumeSceneBounds(geometry);
    // LPS half-extents: x 5, y 5, z 4 → scene x ±5, y (S) ±4, z (A) ±5.
    expect(bounds.min).toEqual([-5, -4, -5]);
    expect(bounds.max).toEqual([5, 4, 5]);
    expect(bounds.radius).toBeCloseTo(Math.hypot(5, 5, 4), 9);
  });
});
