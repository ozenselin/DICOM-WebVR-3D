/**
 * Visual clipping plane (PRD FR-10): a cutaway of the rendered surfaces, not
 * a capped cross-section. Defined in patient terms — an anatomical axis, the
 * side to remove and an offset from the volume centre — then converted once
 * into the scene through the LPS → scene rotation.
 */
import type { VolumeGeometry } from '../../types/volume';
import { lpsToScene, volumeCentreLps, volumeCornersLps, type Vec3 } from './sceneCoordinates';

export type ClippingAxis = 'axial' | 'coronal' | 'sagittal';
export type ClippingSide = 'positive' | 'negative';

export interface ClippingSettings {
  enabled: boolean;
  axis: ClippingAxis;
  /** Which side of the plane is cut away: the positive axis direction (S / A / L) or the opposite. */
  removeSide: ClippingSide;
  /** Plane position along the positive axis direction, mm from the volume centre. */
  offsetMm: number;
}

/** Positive direction of each axis in LPS. Coronal positive is Anterior (−P). */
export const AXIS_DIRECTION_LPS: Record<ClippingAxis, Vec3> = {
  axial: [0, 0, 1],
  coronal: [0, -1, 0],
  sagittal: [1, 0, 0],
};

export const AXIS_LABEL: Record<ClippingAxis, string> = {
  axial: 'Axial',
  coronal: 'Coronal',
  sagittal: 'Sagittal',
};

export const SIDE_LABEL: Record<ClippingAxis, Record<ClippingSide, string>> = {
  axial: { positive: 'Superior', negative: 'Inferior' },
  coronal: { positive: 'Anterior', negative: 'Posterior' },
  sagittal: { positive: 'Left', negative: 'Right' },
};

/** Coronal cut removing the anterior half: reveals the interior from the default anterior camera. */
export const DEFAULT_CLIPPING: ClippingSettings = {
  enabled: false,
  axis: 'coronal',
  removeSide: 'positive',
  offsetMm: 0,
};

/** Offsets (mm from the centre) at which the plane touches the outermost voxel centres. */
export function clippingRangeMm(
  geometry: VolumeGeometry,
  axis: ClippingAxis,
): { min: number; max: number } {
  const centre = volumeCentreLps(geometry);
  const d = AXIS_DIRECTION_LPS[axis];
  let min = Infinity;
  let max = -Infinity;
  for (const corner of volumeCornersLps(geometry)) {
    const along =
      (corner[0] - centre[0]) * d[0] +
      (corner[1] - centre[1]) * d[1] +
      (corner[2] - centre[2]) * d[2];
    min = Math.min(min, along);
    max = Math.max(max, along);
  }
  return { min, max };
}

/**
 * Scene-space plane in Three.js form (normal · p + constant ≥ 0 is kept).
 * The kept normal points away from the removed side.
 */
export function clippingPlaneInScene(settings: ClippingSettings): {
  normal: Vec3;
  constant: number;
} {
  const axis = AXIS_DIRECTION_LPS[settings.axis];
  const sign = settings.removeSide === 'positive' ? -1 : 1;
  const keptLps: Vec3 = [axis[0] * sign, axis[1] * sign, axis[2] * sign];
  const pointLps: Vec3 = [
    axis[0] * settings.offsetMm,
    axis[1] * settings.offsetMm,
    axis[2] * settings.offsetMm,
  ];
  // Centre-relative vectors: lpsToScene with a zero centre is the pure rotation.
  const normal = lpsToScene(keptLps, [0, 0, 0]).map((v) => v + 0) as Vec3;
  const point = lpsToScene(pointLps, [0, 0, 0]);
  const constant = -(normal[0] * point[0] + normal[1] * point[1] + normal[2] * point[2]) + 0;
  return { normal, constant };
}

/** True if an LPS point is kept (not cut away) by the clipping settings. */
export function isKeptByClipping(
  settings: ClippingSettings,
  pointLps: readonly number[],
  geometry: VolumeGeometry,
): boolean {
  if (!settings.enabled) return true;
  const { normal, constant } = clippingPlaneInScene(settings);
  const p = lpsToScene(pointLps, volumeCentreLps(geometry));
  return normal[0] * p[0] + normal[1] * p[1] + normal[2] * p[2] + constant >= 0;
}
