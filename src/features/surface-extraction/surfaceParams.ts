/**
 * Surface-extraction parameters, results and small helpers shared by the UI
 * and the surface worker. Deliberately free of vtk.js so the main bundle
 * does not include it.
 */
import type { SurfaceMesh } from '../../types/mesh';
import type { VolumeGeometry } from '../../types/volume';
import {
  THRESHOLD_PRESETS,
  type ThresholdPresetId,
  type ThresholdSettings,
} from './thresholdPresets';

export type SurfaceStage =
  'building-mask' | 'shape-filter' | 'filtering' | 'marching-cubes' | 'building-mesh';

export const SURFACE_STAGES: readonly SurfaceStage[] = [
  'building-mask',
  'shape-filter',
  'filtering',
  'marching-cubes',
  'building-mesh',
];

export interface SurfaceRequestParams {
  presetId: ThresholdPresetId;
  label: string;
  colorHex: string;
  minimumHu: number;
  /** Inclusive; `Infinity` for no upper limit. */
  maximumHu: number;
  /** Remove bone (dense and attached) plus a partial-volume margin from the band. */
  excludeBone: boolean;
  /** Keep only tube-shaped structures (vesselness). */
  tubularOnly: boolean;
  /** Keep only band voxels connected to dense bone. */
  requireDenseBone: boolean;
  /** Remove connected components smaller than this; 0 disables. */
  minimumComponentVoxels: number;
}

export interface SurfaceVolumeInput {
  id: string;
  geometry: VolumeGeometry;
  huData: Float32Array;
}

export type SurfaceFailureKind = 'invalid-band' | 'empty-mask' | 'failed';

export type SurfaceExtractionResult =
  { ok: true; mesh: SurfaceMesh } | { ok: false; kind: SurfaceFailureKind; message: string };

export function formatBand({ minimumHu, maximumHu }: { minimumHu: number; maximumHu: number }) {
  return Number.isFinite(maximumHu)
    ? `${minimumHu} to ${maximumHu} HU`
    : `${minimumHu} HU and above`;
}

export function toSurfaceParams(settings: ThresholdSettings): SurfaceRequestParams {
  const preset = THRESHOLD_PRESETS[settings.presetId];
  return {
    presetId: settings.presetId,
    label: preset.label,
    colorHex: preset.colorHex,
    minimumHu: settings.minimumHu,
    maximumHu: settings.maximumHu,
    excludeBone: settings.excludeBoneEdges,
    tubularOnly: settings.tubularOnly,
    requireDenseBone: settings.requireDenseBone,
    minimumComponentVoxels: Math.max(0, Math.floor(settings.minimumComponentVoxels)),
  };
}
