import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { scanDicomZip } from '../../../src/features/dicom-import/importPipeline';
import { assembleCtVolume } from '../../../src/features/volume-processing/assembleVolume';
import {
  downsampleGeometry,
  planDownsampling,
} from '../../../src/features/volume-processing/downsampling';
import { voxelToLps } from '../../../src/utils/volumeGeometry';
import { axialGeometry } from '../../fixtures/syntheticVolume';
import { buildSyntheticSeries, type SyntheticDicomOptions } from '../../fixtures/syntheticDicom';

describe('planDownsampling', () => {
  it('keeps full resolution when the volume fits', () => {
    expect(planDownsampling(192, 232, 200)).toEqual({
      factorXY: 1,
      factorZ: 1,
      dimensions: [192, 232, 200],
    });
  });

  it('halves the image plane of a 512 × 512 × 150 series (39.3 M → 9.8 M voxels)', () => {
    expect(planDownsampling(512, 512, 150)).toEqual({
      factorXY: 2,
      factorZ: 1,
      dimensions: [256, 256, 150],
    });
  });

  it('reduces the slice count only when in-plane reduction alone is not enough', () => {
    // 4 × 4 × 8 = 128 voxels; in-plane factor 2 → 2 × 2 × 8 = 32 > 20; then slices: 2 × 2 × 4 = 16.
    expect(planDownsampling(4, 4, 8, 20)).toEqual({
      factorXY: 2,
      factorZ: 2,
      dimensions: [2, 2, 4],
    });
  });

  it('drops incomplete edge blocks and returns null when nothing fits', () => {
    expect(planDownsampling(5, 5, 2, 10)?.dimensions).toEqual([2, 2, 2]);
    expect(planDownsampling(12000, 12000, 4)).toBeNull();
  });
});

describe('downsampleGeometry', () => {
  it('scales spacing and moves the origin to the centre of the first block', () => {
    const source = axialGeometry([4, 4, 4], [0.5, 0.5, 1]);
    const reduced = downsampleGeometry(source, { factorXY: 2, factorZ: 2, dimensions: [2, 2, 2] });
    expect(reduced.dimensions).toEqual([2, 2, 2]);
    expect(reduced.spacingMm).toEqual([1, 1, 2]);
    // Output voxel (X, Y, Z) is the mean of source voxels 2X…2X+1, so its centre is at source 2X + 0.5.
    for (const [x, y, z] of [
      [0, 0, 0],
      [1, 0, 1],
      [1, 1, 1],
    ] as const) {
      const expected = voxelToLps(source, [2 * x + 0.5, 2 * y + 0.5, 2 * z + 0.5]);
      voxelToLps(reduced, [x, y, z]).forEach((v, i) => expect(v).toBeCloseTo(expected[i], 9));
    }
  });
});

describe('assembleCtVolume with downsampling', () => {
  const SERIES = '2.25.1001';
  /** 4 columns × 4 rows; stored value encodes (slice, x, y). */
  const encode = (z: number, x: number, y: number) => 1000 + 100 * z + 10 * y + x;
  const pixelsFor = (z: number) =>
    Array.from({ length: 16 }, (_, i) => encode(z, i % 4, Math.floor(i / 4)));

  function instances(count: number, options: SyntheticDicomOptions = {}) {
    const scan = scanDicomZip(
      zipSync(
        buildSyntheticSeries(count, { rows: 4, columns: 4, ...options }, 2, (z) => ({
          pixelValues: pixelsFor(z),
        })),
      ),
    );
    const found = scan.instancesBySeries.get(SERIES);
    if (!found) throw new Error('series not eligible in fixture');
    return found;
  }

  it('averages 2 × 2 blocks in-plane and records the reduction', () => {
    const result = assembleCtVolume(instances(3), { maxVoxels: 12 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { volume } = result;
    expect(volume.geometry.dimensions).toEqual([2, 2, 3]);
    expect(volume.geometry.spacingMm).toEqual([1.8, 1.8, 2]);
    expect(volume.geometry.originLpsMm[0]).toBeCloseTo(0.45, 9);
    expect(volume.geometry.originLpsMm[1]).toBeCloseTo(0.45, 9);
    expect(volume.geometry.originLpsMm[2]).toBeCloseTo(0, 9);
    expect(volume.downsampling).toEqual({
      factorXY: 2,
      factorZ: 1,
      sourceDimensions: [4, 4, 3],
      sourceSpacingMm: [0.9, 0.9, 2],
    });
    for (let z = 0; z < 3; z += 1)
      for (let y = 0; y < 2; y += 1)
        for (let x = 0; x < 2; x += 1) {
          // Mean of the four source pixels: encode is linear, so it equals the block centre value.
          const expected = encode(z, 2 * x + 0.5, 2 * y + 0.5) - 1024;
          expect(volume.huData[x + 2 * (y + 2 * z)]).toBeCloseTo(expected, 4);
        }
    expect(volume.minimumHu).toBeCloseTo(encode(0, 0.5, 0.5) - 1024, 4);
    expect(volume.maximumHu).toBeCloseTo(encode(2, 2.5, 2.5) - 1024, 4);
  });

  it('also averages pairs of slices when needed, dropping an incomplete last pair', () => {
    const result = assembleCtVolume(instances(5), { maxVoxels: 8 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { volume } = result;
    expect(volume.geometry.dimensions).toEqual([2, 2, 2]);
    expect(volume.geometry.spacingMm).toEqual([1.8, 1.8, 4]);
    expect(volume.geometry.originLpsMm[2]).toBeCloseTo(1, 9);
    expect(volume.downsampling?.factorZ).toBe(2);
    expect(volume.huData[0]).toBeCloseTo(encode(0.5, 0.5, 0.5) - 1024, 4);
    expect(volume.huData[3 + 0]).toBeCloseTo(encode(0.5, 1 * 2 + 0.5, 1 * 2 + 0.5) - 1024, 4);
    expect(volume.huData[4 * 1]).toBeCloseTo(encode(2.5, 0.5, 0.5) - 1024, 4);
  });

  it('leaves volumes that fit untouched', () => {
    const result = assembleCtVolume(instances(3));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.volume.downsampling).toBeUndefined();
    expect(result.volume.geometry.dimensions).toEqual([4, 4, 3]);
    expect(result.volume.huData[5]).toBe(encode(0, 1, 1) - 1024);
  });
});
