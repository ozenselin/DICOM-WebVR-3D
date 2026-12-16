/**
 * The single place where DICOM slice geometry becomes volume geometry
 * (rules.md §3, schema.md §5). Everything here is DICOM LPS millimetres.
 *
 * Conventions:
 * - x = column index i, y = row index j, z = sorted slice index k.
 * - Slices are sorted ascending by their position projected on the slice
 *   normal n = normalize(first × second), so +z runs along +n.
 * - P(i, j, k) = origin + i·Δcol·first + j·Δrow·second + k·Δslice·n, where
 *   first/second are the IOP triplets and PixelSpacing = [Δrow, Δcol].
 */
import type { VolumeGeometry } from '../types/volume';
import { dot, sliceNormal, type ImageOrientation, type Vec3 } from './sliceGeometry';

/** Relative and absolute tolerance for slice gaps that must match the median spacing. */
const GAP_RELATIVE_TOLERANCE = 0.01;
const GAP_ABSOLUTE_TOLERANCE_MM = 0.001;
/** Maximum in-plane drift of slice origins off the normal line (gantry tilt / shear). */
const IN_PLANE_TOLERANCE_MM = 0.01;

export interface SliceForSorting {
  imagePositionPatientLps: Vec3;
}

export type SliceOrderResult<T> =
  { ok: true; sorted: T[]; normal: Vec3; sliceSpacingMm: number } | { ok: false; reason: string };

/**
 * Sorts slices by IPP projected onto the slice normal and verifies that they
 * form a regular, unsheared stack. Never uses file names or Instance Number.
 */
export function orderSlices<T extends SliceForSorting>(
  slices: readonly T[],
  orientation: ImageOrientation,
): SliceOrderResult<T> {
  if (slices.length < 2) {
    return { ok: false, reason: 'At least 2 slices are required to establish slice order.' };
  }
  const normal = sliceNormal(orientation);
  if (!normal) {
    return {
      ok: false,
      reason:
        'Image Orientation Patient does not define a slice normal; slice order cannot be established.',
    };
  }

  const withPosition = slices.map((slice) => ({
    slice,
    along: dot(slice.imagePositionPatientLps, normal),
  }));
  withPosition.sort((a, b) => a.along - b.along);

  const gaps = withPosition.slice(1).map((entry, i) => entry.along - withPosition[i].along);
  if (gaps.some((gap) => gap <= GAP_ABSOLUTE_TOLERANCE_MM)) {
    return {
      ok: false,
      reason: 'Two or more slices share the same position; slice order cannot be established.',
    };
  }
  const spacing = median(gaps);
  const tolerance = Math.max(GAP_ABSOLUTE_TOLERANCE_MM, spacing * GAP_RELATIVE_TOLERANCE);
  const irregular = gaps.find((gap) => Math.abs(gap - spacing) > tolerance);
  if (irregular !== undefined) {
    return {
      ok: false,
      reason: `Slice spacing is irregular (found a ${irregular.toFixed(3)} mm gap where ${spacing.toFixed(3)} mm was expected); V1 requires evenly spaced slices.`,
    };
  }

  const origin = withPosition[0].slice.imagePositionPatientLps;
  for (const { slice, along } of withPosition) {
    const offset = subtract(slice.imagePositionPatientLps, origin);
    const alongOffset = along - withPosition[0].along;
    const inPlane = subtract(offset, scale(normal, alongOffset));
    if (Math.hypot(...inPlane) > IN_PLANE_TOLERANCE_MM) {
      return {
        ok: false,
        reason:
          'Slice origins are not aligned along the slice normal (sheared or tilted stack); V1 does not support this geometry.',
      };
    }
  }

  return {
    ok: true,
    sorted: withPosition.map((entry) => entry.slice),
    normal,
    sliceSpacingMm: spacing,
  };
}

export interface GeometryInput {
  rows: number;
  columns: number;
  sliceCount: number;
  /** DICOM Pixel Spacing order: [row spacing (between rows), column spacing (between columns)]. */
  pixelSpacingMm: [number, number];
  sliceSpacingMm: number;
  orientation: ImageOrientation;
  normal: Vec3;
  /** IPP of the first slice after sorting. */
  originLpsMm: Vec3;
}

export function buildVolumeGeometry(input: GeometryInput): VolumeGeometry {
  const [rowSpacing, columnSpacing] = input.pixelSpacingMm;
  const o = input.orientation;
  return {
    dimensions: [input.columns, input.rows, input.sliceCount],
    spacingMm: [columnSpacing, rowSpacing, input.sliceSpacingMm],
    originLpsMm: [...input.originLpsMm],
    columnAxisLps: [o[0], o[1], o[2]],
    rowAxisLps: [o[3], o[4], o[5]],
    sliceDirectionLps: [...input.normal],
    indexConvention: 'x + columns * (y + rows * z)',
    coordinateSystem: 'DICOM-LPS',
  };
}

/** Physical LPS position (mm) of the centre of voxel (x, y, z). Accepts fractional indices. */
export function voxelToLps(
  geometry: VolumeGeometry,
  voxel: readonly [number, number, number],
): Vec3 {
  const [x, y, z] = voxel;
  const [sx, sy, sz] = geometry.spacingMm;
  const c = geometry.columnAxisLps;
  const r = geometry.rowAxisLps;
  const n = geometry.sliceDirectionLps;
  const o = geometry.originLpsMm;
  return [
    o[0] + x * sx * c[0] + y * sy * r[0] + z * sz * n[0],
    o[1] + x * sx * c[1] + y * sy * r[1] + z * sz * n[1],
    o[2] + x * sx * c[2] + y * sy * r[2] + z * sz * n[2],
  ];
}

/** Flat index of voxel (x, y, z) under the documented index convention. */
export function voxelIndex(geometry: VolumeGeometry, x: number, y: number, z: number): number {
  const [columns, rows] = geometry.dimensions;
  return x + columns * (y + rows * z);
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(a: Vec3, factor: number): Vec3 {
  return [a[0] * factor, a[1] * factor, a[2] * factor];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
