/**
 * Landmark and measurement types (schema.md §2). Coordinates are DICOM LPS mm.
 */

export interface Landmark {
  id: string;
  label: string;
  sliceIndex: number;
  pixelColumn: number;
  pixelRow: number;
  worldLpsMm: [number, number, number];
  createdAtIso: string;
}

/**
 * Derived from the two selected landmarks whenever it is shown (never stored),
 * so it cannot go stale when a landmark is renamed or deleted.
 */
export interface DistanceMeasurement {
  id: string;
  startLandmarkId: string;
  endLandmarkId: string;
  distanceMm: number;
  method: 'euclidean-world-coordinate';
}
