/**
 * The single DICOM LPS → Three.js scene conversion (schema.md §5).
 *
 * Scene axes (right-handed, Y up):
 *   +x = patient Left, +y = Superior, +z = Anterior (towards the default camera).
 * So scene = R · (p − centre) with
 *   R = [[1, 0, 0],
 *        [0, 0, 1],
 *        [0, −1, 0]]   (det = +1: a pure rotation; winding and normals keep their meaning).
 *
 * The default camera sits on +z looking at the face, so the patient's right
 * appears on the viewer's left, as in an anterior radiological view.
 * Mesh arrays stay in LPS; only the model group's matrix applies this.
 */
import { Matrix4 } from 'three';
import type { VolumeGeometry } from '../../types/volume';
import { voxelToLps } from '../../utils/volumeGeometry';

export type Vec3 = [number, number, number];

/** Row-major 3 × 3 rotation from LPS to scene axes. */
export const LPS_TO_SCENE_ROTATION: readonly [Vec3, Vec3, Vec3] = [
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
];

export function lpsToScene(point: readonly number[], centreLps: readonly number[]): Vec3 {
  const x = point[0] - centreLps[0];
  const y = point[1] - centreLps[1];
  const z = point[2] - centreLps[2];
  return [x, z, -y];
}

/** Inverse of lpsToScene (used for picking in later milestones). */
export function sceneToLps(point: readonly number[], centreLps: readonly number[]): Vec3 {
  return [point[0] + centreLps[0], -point[2] + centreLps[1], point[1] + centreLps[2]];
}

/** Matrix4 equivalent of lpsToScene, for the model group. */
export function lpsToSceneMatrix(centreLps: readonly number[]): Matrix4 {
  const [r0, r1, r2] = LPS_TO_SCENE_ROTATION;
  // prettier-ignore
  const rotation = new Matrix4().set(
    r0[0], r0[1], r0[2], 0,
    r1[0], r1[1], r1[2], 0,
    r2[0], r2[1], r2[2], 0,
    0, 0, 0, 1,
  );
  const translation = new Matrix4().makeTranslation(-centreLps[0], -centreLps[1], -centreLps[2]);
  return rotation.multiply(translation);
}

/** LPS positions of the eight outer voxel-centre corners of the volume. */
export function volumeCornersLps(geometry: VolumeGeometry): Vec3[] {
  const [nx, ny, nz] = geometry.dimensions;
  const corners: Vec3[] = [];
  for (const z of [0, nz - 1])
    for (const y of [0, ny - 1])
      for (const x of [0, nx - 1]) corners.push(voxelToLps(geometry, [x, y, z]));
  return corners;
}

export function volumeCentreLps(geometry: VolumeGeometry): Vec3 {
  const [nx, ny, nz] = geometry.dimensions;
  return voxelToLps(geometry, [(nx - 1) / 2, (ny - 1) / 2, (nz - 1) / 2]);
}

/** Scene-space axis-aligned bounds of the volume and the radius of its bounding sphere. */
export function volumeSceneBounds(geometry: VolumeGeometry): {
  min: Vec3;
  max: Vec3;
  radius: number;
} {
  const centre = volumeCentreLps(geometry);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let radius = 0;
  for (const corner of volumeCornersLps(geometry)) {
    const p = lpsToScene(corner, centre);
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], p[axis]);
      max[axis] = Math.max(max[axis], p[axis]);
    }
    radius = Math.max(radius, Math.hypot(...p));
  }
  return { min, max, radius };
}
