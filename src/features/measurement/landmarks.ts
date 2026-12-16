/**
 * Manual landmarks and landmark distance (PRD FR-11, FR-12). Positions come
 * from the axial pixel + slice through the volume affine (voxelToLps); the
 * distance is the straight-line Euclidean distance in LPS millimetres, so it
 * never depends on the camera or on scene units.
 */
import type { DistanceMeasurement, Landmark } from '../../types/annotations';
import type { VolumeGeometry } from '../../types/volume';
import { voxelToLps } from '../../utils/volumeGeometry';

export const MAX_LANDMARK_LABEL_LENGTH = 24;

/** `Point A` … `Point Z`, then `Point 27`, … — the first label not already in use. */
export function nextLandmarkLabel(existing: readonly Landmark[]): string {
  const used = new Set(existing.map((l) => l.label));
  for (let i = 0; ; i += 1) {
    const label = i < 26 ? `Point ${String.fromCharCode(65 + i)}` : `Point ${i + 1}`;
    if (!used.has(label)) return label;
  }
}

/** Trims, collapses whitespace and caps the length; falls back when empty. */
export function sanitizeLandmarkLabel(label: string, fallback: string): string {
  const clean = label.replace(/\s+/g, ' ').trim().slice(0, MAX_LANDMARK_LABEL_LENGTH);
  return clean === '' ? fallback : clean;
}

/** Creates a landmark at the centre of voxel (column, row, sliceIndex); null if outside the volume. */
export function createLandmark(
  geometry: VolumeGeometry,
  sliceIndex: number,
  pixelColumn: number,
  pixelRow: number,
  label: string,
  options: { id?: string; now?: () => Date } = {},
): Landmark | null {
  const [columns, rows, slices] = geometry.dimensions;
  const valid =
    Number.isInteger(sliceIndex) &&
    Number.isInteger(pixelColumn) &&
    Number.isInteger(pixelRow) &&
    sliceIndex >= 0 &&
    sliceIndex < slices &&
    pixelColumn >= 0 &&
    pixelColumn < columns &&
    pixelRow >= 0 &&
    pixelRow < rows;
  if (!valid) return null;
  return {
    id: options.id ?? crypto.randomUUID(),
    label,
    sliceIndex,
    pixelColumn,
    pixelRow,
    worldLpsMm: voxelToLps(geometry, [pixelColumn, pixelRow, sliceIndex]),
    createdAtIso: (options.now?.() ?? new Date()).toISOString(),
  };
}

export function distanceMm(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** The measurement between the two selected landmarks, or null unless exactly two valid ones are selected. */
export function measurementForSelection(
  landmarks: readonly Landmark[],
  selected: readonly [string | null, string | null],
): DistanceMeasurement | null {
  const [startId, endId] = selected;
  const start = landmarks.find((l) => l.id === startId);
  const end = landmarks.find((l) => l.id === endId);
  if (!start || !end || start.id === end.id) return null;
  const value = distanceMm(start.worldLpsMm, end.worldLpsMm);
  if (!Number.isFinite(value) || value < 0) return null;
  return {
    id: `${start.id}→${end.id}`,
    startLandmarkId: start.id,
    endLandmarkId: end.id,
    distanceMm: value,
    method: 'euclidean-world-coordinate',
  };
}

/**
 * Toggles a landmark in the two-slot selection. Selecting a third landmark
 * drops the oldest selection, so the newest two are always measured.
 */
export function toggleSelection(
  selected: readonly [string | null, string | null],
  id: string,
): [string | null, string | null] {
  const [first, second] = selected;
  if (first === id) return [second, null];
  if (second === id) return [first, null];
  if (first === null) return [id, null];
  if (second === null) return [first, id];
  return [second, id];
}

export function formatLps(p: readonly number[]): string {
  return p.map((v) => v.toFixed(1)).join(', ');
}
