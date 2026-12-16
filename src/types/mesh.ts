/**
 * Surface mesh types (schema.md §2). Positions are DICOM LPS millimetres; the
 * LPS → scene conversion happens once, in the 3D viewer's geometry utility.
 */
import type { ThresholdPresetId } from '../features/surface-extraction/thresholdPresets';

export interface SurfaceMesh {
  id: string;
  sourceVolumeId: string;
  presetId: ThresholdPresetId;
  label: string;
  colorHex: string;
  minimumHu: number;
  /** Inclusive; `Infinity` for an open-ended band such as Bone. */
  maximumHu: number;
  /** xyz triplets, LPS mm. */
  positions: Float32Array;
  indices: Uint32Array | Uint16Array;
  /** Unit vertex normals pointing out of the masked region. */
  normals: Float32Array;
  vertexCount: number;
  triangleCount: number;
  boundsMm: {
    min: [number, number, number];
    max: [number, number, number];
  };
  /** Source voxels inside the HU band, and their physical volume. */
  maskVoxelCount: number;
  maskVolumeMm3: number;
  createdAtIso: string;
}
