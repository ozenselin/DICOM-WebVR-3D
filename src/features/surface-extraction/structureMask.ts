/**
 * Stage D mask construction (TRD §6): HU band, then the optional
 * anatomy-aware filters that make the presets look like what they are named:
 *
 * - requireDenseBone (Bone): keep band voxels reachable from dense bone
 *   (≥ DENSE_BONE_HU) within BONE_REACH_MM through band voxels. Thin bone
 *   whose HU is lowered by partial volume is kept; free contrast-filled
 *   vessels, which never reach cortical density, are not. Enclosed marrow
 *   (vertebral bodies, ribs) is filled so only the outer cortex shows.
 * - excludeBone (Arteries): remove that bone, plus a BONE_MARGIN_MM margin,
 *   because the blurred edge of bone and the marrow inside it pass through
 *   the arterial HU range.
 * - tubularOnly (Arteries): keep tube-shaped structures (multi-scale Frangi
 *   vesselness), which rejects enhancing organs, sheets and specks.
 * - minimumComponentVoxels: drop small disconnected pieces.
 */
import type { VolumeGeometry } from '../../types/volume';
import type { SurfaceRequestParams } from './surfaceParams';
import { padMask, removeSmallComponents, type PaddedMask } from './thresholdMask';
import { ATTACHED_BONE_HU, BONE_MARGIN_MM, BONE_REACH_MM, DENSE_BONE_HU } from './thresholdPresets';
import { computeVesselness, DEFAULT_VESSEL_SCALES_MM } from './vesselness';
import {
  closeAndFillHoles,
  dilateBox,
  fillEnclosedHoles,
  growWithin,
  radiusInVoxels,
} from './volumeFilters';

/** Largest enclosed region (mm², per axial slice) filled as bone marrow (lumbar vertebral body ≈ 1500). */
export const MAX_MARROW_AREA_MM2 = 2500;
/** Mean HU an enclosed region needs to count as marrow rather than fluid (spinal canal, foramina). */
export const MARROW_MINIMUM_MEAN_HU = 80;

/** Vesselness (0–1) above which a voxel seeds a vessel. */
export const VESSEL_SEED_RESPONSE = 0.08;
/**
 * Frangi structure-strength scale (HU). Tuned on both CC0 phantoms: at 80
 * the arterial-phase renal cortex still seeds vessels; at 150 small
 * cerebral branches start to drop out.
 */
export const VESSEL_CONTRAST_HU = 120;
/**
 * Frangi β (blob suppression). Below the usual 0.5 because a uniform blob
 * (an enhancing kidney or heart chamber) still scores ≈ 0.12 at 0.5, above
 * the seed level; tubes are unaffected since their smallest eigenvalue ≈ 0.
 */
export const VESSEL_BLOB_BETA = 0.35;

export interface StructureMaskStats {
  /** Voxels in the HU band. */
  bandVoxelCount: number;
  /** Band voxels removed as bone or bone edge (excludeBone). */
  boneExcludedVoxelCount: number;
  /** Band voxels removed as not connected to dense bone (requireDenseBone). */
  detachedRemovedVoxelCount: number;
  /** Band voxels removed as not tube-shaped (tubularOnly). */
  nonTubularRemovedVoxelCount: number;
  /** Enclosed marrow voxels added to bone (requireDenseBone). */
  filledVoxelCount: number;
  /** Voxels removed by the speck filter. */
  speckRemovedVoxelCount: number;
}

export interface StructureMask {
  mask: PaddedMask;
  /** HU (unpadded) the iso-surface is taken from. */
  fieldHu: Float32Array;
  stats: StructureMaskStats;
}

type MaskStage = 'building-mask' | 'shape-filter' | 'filtering';

export function buildStructureMask(
  huData: Float32Array,
  geometry: Pick<VolumeGeometry, 'dimensions' | 'spacingMm'>,
  params: Pick<
    SurfaceRequestParams,
    | 'minimumHu'
    | 'maximumHu'
    | 'excludeBone'
    | 'tubularOnly'
    | 'requireDenseBone'
    | 'minimumComponentVoxels'
  >,
  onStage?: (stage: MaskStage) => void,
): StructureMask {
  const { dimensions, spacingMm } = geometry;
  const [nx, ny, nz] = dimensions;
  const total = nx * ny * nz;
  if (huData.length !== total) {
    throw new Error(`HU data length ${huData.length} does not match ${nx} × ${ny} × ${nz}.`);
  }
  onStage?.('building-mask');
  // Thresholds and the iso-surface use the original HU: smoothing would
  // erase thin cortical bone at coarse slice spacing. Marching Cubes'
  // interpolation already places the surface between voxels.
  const fieldHu = huData;
  const { minimumHu, maximumHu } = params;
  const inside = new Uint8Array(total);
  let bandVoxelCount = 0;
  for (let i = 0; i < total; i += 1) {
    const hu = fieldHu[i];
    if (hu >= minimumHu && hu <= maximumHu) {
      inside[i] = 1;
      bandVoxelCount += 1;
    }
  }
  const stats: StructureMaskStats = {
    bandVoxelCount,
    boneExcludedVoxelCount: 0,
    detachedRemovedVoxelCount: 0,
    nonTubularRemovedVoxelCount: 0,
    filledVoxelCount: 0,
    speckRemovedVoxelCount: 0,
  };
  const reachSteps = Math.max(1, Math.round(BONE_REACH_MM / Math.min(...spacingMm)));
  const holeAreaVoxels = Math.floor(MAX_MARROW_AREA_MM2 / (spacingMm[0] * spacingMm[1]));

  if (params.requireDenseBone) {
    const attached = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) {
      if (inside[i] && fieldHu[i] >= DENSE_BONE_HU) attached[i] = 1;
    }
    growWithin(attached, dimensions, (i) => inside[i] === 1, reachSteps);
    stats.detachedRemovedVoxelCount = keepOnly(inside, attached);
    // Close marrow cavities so the bone surface is the outer cortex only.
    stats.filledVoxelCount = closeAndFillHoles(
      inside,
      fieldHu,
      dimensions,
      holeAreaVoxels,
      MARROW_MINIMUM_MEAN_HU,
    );
  }

  let boneZone: Uint8Array | null = null;
  if (params.excludeBone) {
    const bone = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) if (fieldHu[i] >= DENSE_BONE_HU) bone[i] = 1;
    growWithin(bone, dimensions, (i) => fieldHu[i] >= ATTACHED_BONE_HU, reachSteps);
    boneZone = dilateBox(bone, dimensions, radiusInVoxels(BONE_MARGIN_MM, spacingMm));
    // The margin also bridges small cortical gaps, so marrow inside is enclosed and filled.
    fillEnclosedHoles(boneZone, fieldHu, dimensions, holeAreaVoxels, MARROW_MINIMUM_MEAN_HU);
    for (let i = 0; i < total; i += 1) {
      if (inside[i] && boneZone[i]) {
        inside[i] = 0;
        stats.boneExcludedVoxelCount += 1;
      }
    }
  }

  if (params.tubularOnly) {
    onStage?.('shape-filter');
    stats.nonTubularRemovedVoxelCount = keepTubular(
      inside,
      fieldHu,
      boneZone,
      dimensions,
      spacingMm,
      minimumHu,
    );
  }

  onStage?.('filtering');
  const mask = padMask(inside, dimensions);
  if (params.minimumComponentVoxels > 1) {
    stats.speckRemovedVoxelCount = removeSmallComponents(
      mask,
      params.minimumComponentVoxels,
    ).removedVoxelCount;
  }
  return { mask, fieldHu, stats };
}

/** Clears `inside` voxels not in `keep`; returns how many were cleared. */
function keepOnly(inside: Uint8Array, keep: Uint8Array): number {
  let removed = 0;
  for (let i = 0; i < inside.length; i += 1) {
    if (inside[i] && !keep[i]) {
      inside[i] = 0;
      removed += 1;
    }
  }
  return removed;
}

/**
 * Keeps the parts of `inside` around tube-shaped seeds: each seed grows
 * through `inside` by about its best scale, so a vessel keeps its full
 * cross-section while sheets and blobs without seeds disappear.
 */
function keepTubular(
  inside: Uint8Array,
  fieldHu: Float32Array,
  boneZone: Uint8Array | null,
  dimensions: readonly [number, number, number],
  spacingMm: readonly [number, number, number],
  minimumHu: number,
): number {
  let count = 0;
  for (let i = 0; i < inside.length; i += 1) count += inside[i];
  if (count === 0) return 0;
  const candidates = new Int32Array(count);
  for (let i = 0, c = 0; i < inside.length; i += 1) if (inside[i]) candidates[c++] = i;

  // Bone is replaced by soft-tissue-like values so it neither creates nor masks vessel responses.
  let field = fieldHu;
  if (boneZone) {
    field = Float32Array.from(fieldHu);
    const background = minimumHu - 100;
    for (let i = 0; i < field.length; i += 1) {
      if (boneZone[i] && field[i] > background) field[i] = background;
    }
  }
  const scales = DEFAULT_VESSEL_SCALES_MM;
  const { response, bestScaleMm } = computeVesselness(field, dimensions, spacingMm, candidates, {
    scalesMm: scales,
    contrastHu: VESSEL_CONTRAST_HU,
    beta: VESSEL_BLOB_BETA,
  });

  const keep = new Uint8Array(inside.length);
  const minSpacing = Math.min(...spacingMm);
  for (const sigma of scales) {
    const seeds = new Uint8Array(inside.length);
    let any = false;
    for (let c = 0; c < candidates.length; c += 1) {
      if (response[c] > VESSEL_SEED_RESPONSE && bestScaleMm[c] === Math.fround(sigma)) {
        seeds[candidates[c]] = 1;
        any = true;
      }
    }
    if (!any) continue;
    growWithin(
      seeds,
      dimensions,
      (i) => inside[i] === 1,
      Math.max(1, Math.round(sigma / minSpacing)),
    );
    for (let i = 0; i < keep.length; i += 1) if (seeds[i]) keep[i] = 1;
  }
  return keepOnly(inside, keep);
}
