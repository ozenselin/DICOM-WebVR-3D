/**
 * Slice-normal and slice-position helpers (schema.md §5). Pure functions in
 * DICOM LPS millimetres; no rendering-space conversion happens here.
 */

export type Vec3 = [number, number, number];
export type ImageOrientation = [number, number, number, number, number, number];

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vectorLength(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

/** Returns the unit vector, or null for a (near-)zero vector. */
export function normalize(a: Vec3): Vec3 | null {
  const length = vectorLength(a);
  if (length < 1e-9) return null;
  return [a[0] / length, a[1] / length, a[2] / length];
}

/**
 * Slice normal n = normalize(first × second), where first and second are the
 * two Image Orientation Patient direction-cosine triplets.
 */
export function sliceNormal(orientation: ImageOrientation): Vec3 | null {
  const first: Vec3 = [orientation[0], orientation[1], orientation[2]];
  const second: Vec3 = [orientation[3], orientation[4], orientation[5]];
  return normalize(cross(first, second));
}

/**
 * Median centre-to-centre distance between adjacent slices, measured along
 * the slice normal. Returns null with fewer than two positions, a degenerate
 * orientation, or coincident positions (median gap of zero).
 */
export function estimateSliceSpacingMm(
  positions: readonly Vec3[],
  orientation: ImageOrientation,
): number | null {
  if (positions.length < 2) return null;
  const normal = sliceNormal(orientation);
  if (!normal) return null;

  const projected = positions.map((position) => dot(position, normal)).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < projected.length; i += 1) {
    gaps.push(projected[i] - projected[i - 1]);
  }
  const spacing = median(gaps);
  return spacing > 1e-6 ? spacing : null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
