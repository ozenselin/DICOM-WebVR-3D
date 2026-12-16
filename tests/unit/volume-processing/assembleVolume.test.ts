import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { scanDicomZip } from '../../../src/features/dicom-import/importPipeline';
import {
  assembleCtVolume,
  type SourceInstance,
} from '../../../src/features/volume-processing/assembleVolume';
import { buildSyntheticSeries, type SyntheticDicomOptions } from '../../fixtures/syntheticDicom';

const SERIES = '2.25.1001';

function instancesOf(
  count: number,
  options: SyntheticDicomOptions = {},
  spacing = 1,
  perSlice?: (i: number) => SyntheticDicomOptions,
): SourceInstance[] {
  const scan = scanDicomZip(zipSync(buildSyntheticSeries(count, options, spacing, perSlice)));
  const instances = scan.instancesBySeries.get(SERIES);
  if (!instances) throw new Error('series not eligible in fixture');
  return instances;
}

/** 3 columns × 4 rows; stored value encodes (slice, x, y) so placement can be checked. */
const encode = (z: number, x: number, y: number) => 1000 + 100 * z + 10 * y + x;
const pixelsFor = (z: number) =>
  Array.from({ length: 12 }, (_, i) => encode(z, i % 3, Math.floor(i / 3)));

describe('assembleCtVolume', () => {
  it('places every pixel at x + columns * (y + rows * z) with z in geometric order', () => {
    // File names are in reverse spatial order; the sort must use IPP.
    const result = assembleCtVolume(
      instancesOf(3, {}, 2.5, (z) => ({ pixelValues: pixelsFor(z) })),
      {
        id: 'vol-1',
        now: () => new Date('2026-01-01T00:00:00Z'),
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { volume } = result;
    expect(volume.id).toBe('vol-1');
    expect(volume.createdAtIso).toBe('2026-01-01T00:00:00.000Z');
    expect(volume.geometry.dimensions).toEqual([3, 4, 3]);
    expect(volume.geometry.spacingMm).toEqual([0.9, 0.9, 2.5]);
    expect(volume.geometry.originLpsMm).toEqual([0, 0, 0]);
    expect(volume.sourceInstanceCount).toBe(3);
    for (let z = 0; z < 3; z += 1)
      for (let y = 0; y < 4; y += 1)
        for (let x = 0; x < 3; x += 1)
          expect(volume.huData[x + 3 * (y + 4 * z)]).toBe(encode(z, x, y) - 1024);
    expect(volume.minimumHu).toBe(encode(0, 0, 0) - 1024);
    expect(volume.maximumHu).toBe(encode(2, 2, 3) - 1024);
  });

  it('applies slope and intercept per slice', () => {
    const result = assembleCtVolume(
      instancesOf(2, { pixelValues: Array<number>(12).fill(100) }, 1, (z) => ({
        rescaleSlope: z === 0 ? '1' : '2',
        rescaleIntercept: z === 0 ? '-1024' : '-1000',
      })),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.volume.huData[0]).toBe(-924);
    expect(result.volume.huData[12]).toBe(-800);
  });

  it('decodes signed pixel data', () => {
    const result = assembleCtVolume(
      instancesOf(2, {
        bitsStored: 16,
        highBit: 15,
        pixelRepresentation: 1,
        rescaleIntercept: '0',
        pixelValues: [-1000, ...Array<number>(11).fill(40)],
      }),
    );
    expect(result.ok && result.volume.minimumHu).toBe(-1000);
    expect(result.ok && result.volume.huData[1]).toBe(40);
  });

  it('does not take spacing from Slice Thickness', () => {
    const result = assembleCtVolume(instancesOf(3, { sliceThickness: '5' }, 1.25));
    expect(result.ok && result.volume.geometry.spacingMm[2]).toBeCloseTo(1.25, 9);
  });

  it('keeps MONOCHROME1 as a display flag without changing HU', () => {
    const result = assembleCtVolume(
      instancesOf(2, {
        photometricInterpretation: 'MONOCHROME1',
        pixelValues: Array<number>(12).fill(1024),
      }),
    );
    expect(result.ok && result.volume.photometricInterpretation).toBe('MONOCHROME1');
    expect(result.ok && result.volume.huData[0]).toBe(0);
  });

  it('fails with a reason when Pixel Data is truncated', () => {
    const result = assembleCtVolume(
      instancesOf(2, {}, 1, (z) => (z === 1 ? { pixelDataByteLength: 8 } : {})),
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toMatch(/Pixel Data holds 8 bytes/);
  });

  it('fails on irregular spacing', () => {
    const result = assembleCtVolume(
      instancesOf(3, {}, 1, (z) => ({ imagePositionPatient: [0, 0, [0, 1, 3][z]] })),
    );
    expect(!result.ok && result.reason).toMatch(/irregular/);
  });

  it('fails on an empty instance list', () => {
    expect(assembleCtVolume([]).ok).toBe(false);
  });
});
