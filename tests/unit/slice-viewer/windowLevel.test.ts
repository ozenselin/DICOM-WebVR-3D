import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WINDOW_LEVEL,
  WINDOW_PRESETS,
  huToGray,
  renderAxialSlice,
} from '../../../src/features/slice-viewer/windowLevel';

describe('huToGray', () => {
  const wl = { window: 400, level: 40 };

  it('maps the window edges and centre linearly', () => {
    expect(huToGray(-160, wl)).toBe(0);
    expect(huToGray(240, wl)).toBe(255);
    expect(huToGray(40, wl)).toBe(128);
  });

  it('clamps outside the window', () => {
    expect(huToGray(-1000, wl)).toBe(0);
    expect(huToGray(3000, wl)).toBe(255);
  });

  it('inverts for MONOCHROME1', () => {
    expect(huToGray(-1000, wl, true)).toBe(255);
  });

  it('guards against a zero window width', () => {
    expect(huToGray(40, { window: 0, level: 40 })).toBeGreaterThanOrEqual(0);
  });

  it('has the documented default and presets', () => {
    expect(DEFAULT_WINDOW_LEVEL).toEqual({ window: 400, level: 40 });
    expect(WINDOW_PRESETS.map((p) => p.label)).toEqual(['Soft tissue', 'Angio', 'Bone', 'Brain']);
  });
});

describe('renderAxialSlice', () => {
  it('renders the requested slice into RGBA without modifying the HU data', () => {
    // 2 × 1 pixels, 2 slices.
    const hu = new Float32Array([-1000, -1000, -160, 240]);
    const before = Array.from(hu);
    const out = new Uint8ClampedArray(8);
    renderAxialSlice(hu, 2, 1, 1, { window: 400, level: 40 }, false, out);
    expect(Array.from(out)).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
    expect(Array.from(hu)).toEqual(before);
  });
});
