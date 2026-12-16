/**
 * Stage D (TRD §6): HU band mask → optional partial-volume and speck filters
 * → vtk.js Marching Cubes → validated LPS SurfaceMesh. Pure and synchronous;
 * runs inside the surface worker. Imports vtk.js: never import this module
 * from main-thread code (use ./surfaceParams for types and helpers).
 */
import { extractLocalSurface } from './marchingCubes';
import { buildMeshArrays } from './surfaceMesh';
import { buildPaddedMask, removeSmallComponents } from './thresholdMask';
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
  options.onStage?.('building-mask');
  const mask = buildPaddedMask(volume.huData, geometry.dimensions, params, {
    excludeNeighboursAtOrAboveHu: params.excludeNeighboursAtOrAboveHu ?? undefined,
  });

  options.onStage?.('filtering');
  if (params.minimumComponentVoxels > 1) removeSmallComponents(mask, params.minimumComponentVoxels);

  if (mask.insideVoxelCount === 0) {
    return {
      ok: false,
      kind: 'empty-mask',
      message: `No voxels remain in ${formatBand(params)}${params.excludeNeighboursAtOrAboveHu !== null || params.minimumComponentVoxels > 1 ? ' after filtering' : ''}. Widen the HU range and try again.`,
    };
  }

  options.onStage?.('marching-cubes');
  const local = extractLocalSurface(mask, geometry.spacingMm);
  if (local.triangles.length === 0) {
    return { ok: false, kind: 'empty-mask', message: `${formatBand(params)} produced no surface.` };
  }

  options.onStage?.('building-mesh');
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
