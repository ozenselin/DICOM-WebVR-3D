// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  blockAverage,
  closeAndFillHoles,
  dilateBox,
  erodeBox,
  fillEnclosedHoles,
  gaussianBlur,
  gaussianKernel,
  growWithin,
  radiusInVoxels,
} from '../../../src/features/surface-extraction/volumeFilters';

const idx = (nx: number, ny: number, x: number, y: number, z = 0) => x + nx * (y + ny * z);
const count = (m: Uint8Array) => m.reduce((a, b) => a + b, 0);

describe('gaussianKernel / gaussianBlur', () => {
  it('builds a normalised, symmetric kernel', () => {
    const k = gaussianKernel(1.3);
    expect(k.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(k[0]).toBeCloseTo(k[k.length - 1], 9);
    expect(gaussianKernel(0)).toEqual(Float32Array.of(1));
  });

  it('preserves a constant volume and the total of an impulse away from edges', () => {
    const n = 9;
    const flat = gaussianBlur(new Float32Array(n * n * n).fill(42), [n, n, n], [1, 1, 1]);
    expect(Math.max(...flat)).toBeCloseTo(42, 4);
    expect(Math.min(...flat)).toBeCloseTo(42, 4);
    const impulse = new Float32Array(n * n * n);
    impulse[idx(n, n, 4, 4, 4)] = 1000;
    const blurred = gaussianBlur(impulse, [n, n, n], [0.8, 0.8, 0.8]);
    expect(blurred.reduce((a, b) => a + b, 0)).toBeCloseTo(1000, 1);
    expect(blurred[idx(n, n, 4, 4, 4)]).toBeLessThan(1000);
  });
});

describe('blockAverage', () => {
  it('averages full and partial blocks', () => {
    // 3 × 1 × 1 by factor 2 → [mean(1,3), 5]
    const { data, dimensions } = blockAverage(Float32Array.of(1, 3, 5), [3, 1, 1], [2, 1, 1]);
    expect(dimensions).toEqual([2, 1, 1]);
    expect(Array.from(data)).toEqual([2, 5]);
  });
});

describe('dilateBox / erodeBox', () => {
  it('dilates by a per-axis radius and erosion undoes it for a solid block', () => {
    const [nx, ny, nz] = [7, 7, 3];
    const m = new Uint8Array(nx * ny * nz);
    m[idx(nx, ny, 3, 3, 1)] = 1;
    const d = dilateBox(m, [nx, ny, nz], [2, 1, 0]);
    expect(count(d)).toBe(5 * 3 * 1);
    expect(d[idx(nx, ny, 1, 2, 1)]).toBe(1);
    expect(d[idx(nx, ny, 3, 3, 0)]).toBe(0);
    expect(Array.from(erodeBox(d, [nx, ny, nz], [2, 1, 0]))).toEqual(Array.from(m));
  });
});

describe('growWithin', () => {
  it('grows from seeds through allowed voxels for a limited number of steps', () => {
    const n = 10;
    const region = new Uint8Array(n);
    region[0] = 1;
    const added = growWithin(region, [n, 1, 1], (i) => i !== 6, 4);
    expect(added).toBe(4);
    expect(Array.from(region)).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0]);
    // A blocked voxel stops the growth.
    growWithin(region, [n, 1, 1], (i) => i !== 6, 10);
    expect(region[6]).toBe(0);
    expect(region[7]).toBe(0);
  });
});

describe('fillEnclosedHoles / closeAndFillHoles', () => {
  /** 9 × 9 slice with a square ring of bone around a 5 × 5 interior of `interiorHu`. */
  function ring(interiorHu: number, gap = false) {
    const n = 9;
    const region = new Uint8Array(n * n);
    const hu = new Float32Array(n * n).fill(0);
    for (let y = 1; y <= 7; y += 1)
      for (let x = 1; x <= 7; x += 1) {
        const edge = x === 1 || x === 7 || y === 1 || y === 7;
        if (edge) {
          region[idx(n, n, x, y)] = 1;
          hu[idx(n, n, x, y)] = 900;
        } else hu[idx(n, n, x, y)] = interiorHu;
      }
    if (gap) region[idx(n, n, 4, 1)] = 0;
    return { region, hu, dims: [n, n, 1] as [number, number, number] };
  }

  it('fills marrow (≥ minimum mean HU) inside a closed cortex', () => {
    const { region, hu, dims } = ring(250);
    expect(fillEnclosedHoles(region, hu, dims, 100, 80)).toBe(25);
    expect(region[idx(9, 9, 4, 4)]).toBe(1);
  });

  it('does not fill fluid-like or oversized holes', () => {
    const fluid = ring(20);
    expect(fillEnclosedHoles(fluid.region, fluid.hu, fluid.dims, 100, 80)).toBe(0);
    const big = ring(250);
    expect(fillEnclosedHoles(big.region, big.hu, big.dims, 24, 80)).toBe(0);
  });

  it('does not fill a cortex with a gap, unless the gap is bridged by closing', () => {
    const open = ring(250, true);
    expect(fillEnclosedHoles(open.region, open.hu, open.dims, 100, 80)).toBe(0);
    const bridged = ring(250, true);
    const added = closeAndFillHoles(bridged.region, bridged.hu, bridged.dims, 100, 80, 1);
    expect(added).toBe(26); // the gap voxel plus the 5 × 5 interior
    expect(bridged.region[idx(9, 9, 4, 1)]).toBe(1);
    expect(bridged.region[idx(9, 9, 0, 0)]).toBe(0);
  });
});

describe('radiusInVoxels', () => {
  it('rounds a physical radius per axis with a floor', () => {
    expect(radiusInVoxels(1.5, [0.9, 0.5, 3])).toEqual([2, 3, 1]);
  });
});
