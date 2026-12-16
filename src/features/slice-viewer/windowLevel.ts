/**
 * Display-only grayscale mapping. Reads the quantitative HU volume and writes
 * a separate RGBA buffer; the HU data itself is never modified (rules.md §4).
 */

export interface WindowLevel {
  /** Window width in HU (> 0). */
  window: number;
  /** Window centre (level) in HU. */
  level: number;
}

export interface WindowPreset extends WindowLevel {
  id: string;
  label: string;
}

/** Common CT display windows. Teaching presets for viewing, not tissue classifiers. */
export const WINDOW_PRESETS: readonly WindowPreset[] = [
  { id: 'soft-tissue', label: 'Soft tissue', window: 400, level: 40 },
  { id: 'angio', label: 'Angio', window: 600, level: 150 },
  { id: 'bone', label: 'Bone', window: 1800, level: 400 },
  { id: 'brain', label: 'Brain', window: 80, level: 40 },
];

export const DEFAULT_WINDOW_LEVEL: WindowLevel = { window: 400, level: 40 };
export const MIN_WINDOW_WIDTH = 1;

/** Maps one HU value to an 8-bit gray level with linear windowing and clamping. */
export function huToGray(hu: number, { window, level }: WindowLevel, invert = false): number {
  const width = Math.max(window, MIN_WINDOW_WIDTH);
  const lower = level - width / 2;
  const normalized = Math.min(1, Math.max(0, (hu - lower) / width));
  const gray = Math.round(normalized * 255);
  return invert ? 255 - gray : gray;
}

/**
 * Renders axial slice `z` of an HU volume into an RGBA buffer of
 * columns × rows pixels. `invert` implements MONOCHROME1 display.
 */
export function renderAxialSlice(
  huData: Float32Array,
  columns: number,
  rows: number,
  z: number,
  windowLevel: WindowLevel,
  invert: boolean,
  out: Uint8ClampedArray,
): void {
  const sliceSize = columns * rows;
  const start = z * sliceSize;
  for (let i = 0; i < sliceSize; i += 1) {
    const gray = huToGray(huData[start + i], windowLevel, invert);
    const o = i * 4;
    out[o] = gray;
    out[o + 1] = gray;
    out[o + 2] = gray;
    out[o + 3] = 255;
  }
}
