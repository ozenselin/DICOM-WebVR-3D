import { describe, expect, it } from 'vitest';
import {
  decodeSliceToHu,
  decodeStoredValue,
  storedValueToHu,
  type PixelLayout,
} from '../../../src/features/volume-processing/pixelDecode';

function words(values: number[], prefix = 0): Uint8Array {
  const bytes = new Uint8Array(prefix + values.length * 2);
  const view = new DataView(bytes.buffer);
  values.forEach((v, i) => view.setUint16(prefix + i * 2, v & 0xffff, true));
  return bytes;
}

const layout = (overrides: Partial<PixelLayout> = {}): PixelLayout => ({
  rows: 1,
  columns: 2,
  bitsAllocated: 16,
  bitsStored: 12,
  pixelRepresentation: 0,
  ...overrides,
});

describe('decodeStoredValue', () => {
  it('keeps unsigned 12-bit values as-is', () => {
    expect(decodeStoredValue(0, 12, false)).toBe(0);
    expect(decodeStoredValue(4095, 12, false)).toBe(4095);
  });

  it('masks bits above Bits Stored (overlay/garbage bits)', () => {
    expect(decodeStoredValue(0xf123, 12, false)).toBe(0x123);
  });

  it('sign-extends signed 12-in-16 values', () => {
    expect(decodeStoredValue(0x0fff, 12, true)).toBe(-1);
    expect(decodeStoredValue(0x0800, 12, true)).toBe(-2048);
    expect(decodeStoredValue(0x07ff, 12, true)).toBe(2047);
    expect(decodeStoredValue(0xf800, 12, true)).toBe(-2048);
  });

  it('handles full 16-bit signed and unsigned words', () => {
    expect(decodeStoredValue(0xffff, 16, true)).toBe(-1);
    expect(decodeStoredValue(0x8000, 16, true)).toBe(-32768);
    expect(decodeStoredValue(0xffff, 16, false)).toBe(65535);
  });
});

describe('storedValueToHu', () => {
  it('applies HU = stored × slope + intercept', () => {
    expect(storedValueToHu(1024, { slope: 1, intercept: -1024 })).toBe(0);
    expect(storedValueToHu(100, { slope: 2.5, intercept: -10 })).toBe(240);
  });
});

describe('decodeSliceToHu', () => {
  it('reads little-endian words at the Pixel Data offset into the target offset', () => {
    const bytes = words([1024, 2048], 6);
    const target = new Float32Array(5).fill(NaN);
    const range = decodeSliceToHu(bytes, 6, 4, layout(), { slope: 1, intercept: -1024 }, target, 3);
    expect(Array.from(target.slice(3))).toEqual([0, 1024]);
    expect(Number.isNaN(target[0])).toBe(true);
    expect(range).toEqual({ minimumHu: 0, maximumHu: 1024 });
  });

  it('applies signed decoding and rescale per pixel', () => {
    const bytes = words([-1000, 40]);
    const target = new Float32Array(2);
    decodeSliceToHu(
      bytes,
      0,
      4,
      layout({ bitsStored: 16, pixelRepresentation: 1 }),
      { slope: 1, intercept: 0 },
      target,
      0,
    );
    expect(Array.from(target)).toEqual([-1000, 40]);
  });

  it('throws when Pixel Data is shorter than rows × columns × 2 bytes', () => {
    expect(() =>
      decodeSliceToHu(
        words([1]),
        0,
        2,
        layout(),
        { slope: 1, intercept: 0 },
        new Float32Array(2),
        0,
      ),
    ).toThrow(/requires|required/);
  });

  it('rejects Bits Allocated other than 16', () => {
    expect(() =>
      decodeSliceToHu(
        words([1, 2]),
        0,
        4,
        layout({ bitsAllocated: 8 }),
        { slope: 1, intercept: 0 },
        new Float32Array(2),
        0,
      ),
    ).toThrow(/Bits Allocated/);
  });
});
