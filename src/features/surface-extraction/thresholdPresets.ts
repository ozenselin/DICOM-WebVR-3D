/**
 * HU band presets (TRD §6 Stage D). Initial teaching values for the supplied
 * synthetic phantoms, not validated tissue classifiers; always adjustable.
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
    minimumHu: 250,
    maximumHu: 550,
    colorHex: '#df788a',
  },
  bone: { id: 'bone', label: 'Bone', minimumHu: 650, maximumHu: Infinity, colorHex: '#dde5ee' },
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

/** HU at which the optional partial-volume guard treats a neighbour as bone. */
export const BONE_EDGE_HU = THRESHOLD_PRESETS.bone.minimumHu;
export const DEFAULT_MINIMUM_COMPONENT_VOXELS = 50;

/** Editable threshold controls (schema.md §6 `threshold`). */
export interface ThresholdSettings extends HuBand {
  presetId: ThresholdPresetId;
  /** Exclude band voxels touching ≥ BONE_EDGE_HU (partial-volume bone edges). */
  excludeBoneEdges: boolean;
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
    minimumComponentVoxels: DEFAULT_MINIMUM_COMPONENT_VOXELS,
  };
}

export const DEFAULT_THRESHOLD: ThresholdSettings = thresholdSettingsFor('arteries');
