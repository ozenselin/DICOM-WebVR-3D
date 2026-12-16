/**
 * HU band presets (TRD §6 Stage D). Teaching values, not validated tissue
 * classifiers; always adjustable. The iso-surface is taken at the lower
 * bound, so it sits between voxels where the HU crosses it.
 *
 * - Arteries: contrast-filled blood (≈ 150–600 HU in CTA) that is tube-shaped
 *   and not part of, or touching, bone.
 * - Bone: ≥ 400 HU tissue connected to dense bone (≥ 650 HU), so thin bone
 *   (orbit, sinus walls) is kept while free contrast-filled vessels are not.
 */

export type ThresholdPresetId = 'bone' | 'arteries' | 'custom';

export interface ThresholdPreset {
  id: ThresholdPresetId;
  label: string;
  minimumHu: number;
  /** Inclusive upper bound. `Infinity` means "up to the volume maximum". */
  maximumHu: number;
  /** Mirrors the structure colour tokens in src/styles/tokens.css (used by Three.js materials). */
  colorHex: string;
}

export const THRESHOLD_PRESETS: Record<ThresholdPresetId, ThresholdPreset> = {
  arteries: {
    id: 'arteries',
    label: 'Arteries',
    minimumHu: 150,
    maximumHu: 650,
    colorHex: '#df788a',
  },
  bone: { id: 'bone', label: 'Bone', minimumHu: 400, maximumHu: Infinity, colorHex: '#dde5ee' },
  custom: { id: 'custom', label: 'Custom', minimumHu: 100, maximumHu: 300, colorHex: '#55c6d6' },
};

export const PRESET_ORDER: readonly ThresholdPresetId[] = ['arteries', 'bone', 'custom'];

export interface HuBand {
  minimumHu: number;
  maximumHu: number;
}

/** Returns a reason the band is unusable, or null. */
export function validateHuBand({ minimumHu, maximumHu }: HuBand): string | null {
  if (Number.isNaN(minimumHu) || Number.isNaN(maximumHu)) return 'Enter numeric HU bounds.';
  if (!Number.isFinite(minimumHu)) return 'The lower HU bound must be a finite number.';
  if (minimumHu > maximumHu) return 'The lower HU bound must not exceed the upper bound.';
  return null;
}

/** Smoothed HU at or above which tissue is certainly bone (cortical bone). */
export const DENSE_BONE_HU = 650;
/** Smoothed HU down to which tissue connected to dense bone still counts as bone. */
export const ATTACHED_BONE_HU = 400;
/** How far (mm, through connected voxels) bone may extend from dense bone. */
export const BONE_REACH_MM = 6;
/** Partial-volume margin (mm) around bone that the bone exclusion also removes. */
export const BONE_MARGIN_MM = 1.5;
export const DEFAULT_MINIMUM_COMPONENT_VOXELS = 50;

/** Editable threshold controls (schema.md §6 `threshold`). */
export interface ThresholdSettings extends HuBand {
  presetId: ThresholdPresetId;
  /** Exclude bone (dense bone plus attached ≥ ATTACHED_BONE_HU tissue) and a partial-volume margin. */
  excludeBoneEdges: boolean;
  /** Keep only tube-shaped structures (multi-scale vesselness). */
  tubularOnly: boolean;
  /** Keep only band voxels connected to dense bone (≥ DENSE_BONE_HU) within BONE_REACH_MM. */
  requireDenseBone: boolean;
  /** Remove connected specks smaller than this many voxels; 0 disables. */
  minimumComponentVoxels: number;
}

export function thresholdSettingsFor(presetId: ThresholdPresetId): ThresholdSettings {
  const preset = THRESHOLD_PRESETS[presetId];
  return {
    presetId,
    minimumHu: preset.minimumHu,
    maximumHu: preset.maximumHu,
    excludeBoneEdges: presetId === 'arteries',
    tubularOnly: presetId === 'arteries',
    requireDenseBone: presetId === 'bone',
    minimumComponentVoxels: DEFAULT_MINIMUM_COMPONENT_VOXELS,
  };
}

export const DEFAULT_THRESHOLD: ThresholdSettings = thresholdSettingsFor('arteries');
