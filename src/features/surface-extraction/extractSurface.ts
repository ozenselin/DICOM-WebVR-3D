/**
 * Stage D (TRD §6): smoothed HU band → bone / shape / speck filters
 * (structureMask.ts) → iso field → vtk.js Marching Cubes → validated LPS
 * SurfaceMesh. Pure and synchronous;
 * runs inside the surface worker. Imports vtk.js: never import this module
 * from main-thread code (use ./surfaceParams for types and helpers).
 */
import { extractLocalSurface } from './marchingCubes';
import { taubinSmooth } from './meshSmoothing';
import { buildMeshArrays } from './surfaceMesh';
import { buildStructureMask } from './structureMask';
import { buildIsoField } from './thresholdMask';
import {
  formatBand,
  type SurfaceExtractionResult,
  type SurfaceRequestParams,
  type SurfaceStage,
  type SurfaceVolumeInput,
} from './surfaceParams';
import { validateHuBand } from './thresholdPresets';

export function extractSurface(
  volume: SurfaceVolumeInput,
  params: SurfaceRequestParams,
  options: { id?: string; now?: () => Date; onStage?: (stage: SurfaceStage) => void } = {},
): SurfaceExtractionResult {
  const bandProblem = validateHuBand(params);
  if (bandProblem) return { ok: false, kind: 'invalid-band', message: bandProblem };

  const { geometry } = volume;
  const { mask, fieldHu, stats } = buildStructureMask(
    volume.huData,
    geometry,
    params,
    options.onStage,
  );

  if (mask.insideVoxelCount === 0) {
    const filtered =
      params.excludeBone ||
      params.tubularOnly ||
      params.requireDenseBone ||
      params.minimumComponentVoxels > 1;
    const contrastHint =
      params.tubularOnly && stats.bandVoxelCount - stats.boneExcludedVoxelCount < 1000
        ? ' Arteries are only bright on contrast-enhanced CT (CTA); on a scan without contrast, blood is about 40 HU like the tissue around it and cannot be separated by HU.'
        : '';
    return {
      ok: false,
      kind: 'empty-mask',
      message: `No voxels remain in ${formatBand(params)}${filtered ? ' after filtering' : ''}. Widen the HU range and try again.${contrastHint}`,
    };
  }

  options.onStage?.('marching-cubes');
  const field = buildIsoField(fieldHu, mask, params.minimumHu);
  const local = extractLocalSurface(
    { data: field, dimensions: mask.dimensions },
    geometry.spacingMm,
    params.minimumHu,
  );
  if (local.triangles.length === 0) {
    return { ok: false, kind: 'empty-mask', message: `${formatBand(params)} produced no surface.` };
  }

  options.onStage?.('building-mesh');
  taubinSmooth(local.points, local.triangles);
  let arrays;
  try {
    arrays = buildMeshArrays(local, geometry);
  } catch (error) {
    return {
      ok: false,
      kind: 'failed',
      message: `The surface failed validation: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  }

  const [sx, sy, sz] = geometry.spacingMm;
  return {
    ok: true,
    mesh: {
      id: options.id ?? crypto.randomUUID(),
      sourceVolumeId: volume.id,
      presetId: params.presetId,
      label: params.label,
      colorHex: params.colorHex,
      minimumHu: params.minimumHu,
      maximumHu: params.maximumHu,
      ...arrays,
      maskVoxelCount: mask.insideVoxelCount,
      maskVolumeMm3: mask.insideVoxelCount * sx * sy * sz,
      createdAtIso: (options.now?.() ?? new Date()).toISOString(),
    },
  };
}
