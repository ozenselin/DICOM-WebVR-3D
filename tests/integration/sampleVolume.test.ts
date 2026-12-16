// @vitest-environment node
/**
 * M2 acceptance: the reconstructed head CTA volume matches values computed
 * independently with pydicom from the raw Pixel Data (sample-data/README.md).
 * Skipped when the local ZIP is absent (it is never committed).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanDicomZip } from '../../src/features/dicom-import/importPipeline';
import { assembleCtVolume } from '../../src/features/volume-processing/assembleVolume';
import { voxelIndex, voxelToLps } from '../../src/utils/volumeGeometry';

const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');

describe('primary phantom volume reconstruction', () => {
  it.skipIf(!existsSync(primaryZip))('matches the pydicom reference', () => {
    const scan = scanDicomZip(new Uint8Array(readFileSync(primaryZip)));
    expect(scan.result.ok).toBe(true);
    const [instances] = [...scan.instancesBySeries.values()];
    const result = assembleCtVolume(instances);
    if (!result.ok) throw new Error(result.reason);
    const { volume } = result;
    const { geometry } = volume;

    expect(geometry.dimensions).toEqual([192, 232, 200]);
    expect(geometry.spacingMm[0]).toBeCloseTo(0.9, 9);
    expect(geometry.spacingMm[1]).toBeCloseTo(0.9, 9);
    expect(geometry.spacingMm[2]).toBeCloseTo(1.0, 6);
    expect(geometry.originLpsMm).toEqual([-85.95, -97.95, -89.5]);
    expect(geometry.sliceDirectionLps).toEqual([0, 0, 1]);
    const last = voxelToLps(geometry, [0, 0, 199]);
    expect(last[2]).toBeCloseTo(109.5, 6);

    expect(volume.minimumHu).toBe(-1007);
    expect(volume.maximumHu).toBe(1516);

    const hu = (x: number, y: number, z: number) => volume.huData[voxelIndex(geometry, x, y, z)];
    expect(hu(0, 0, 0)).toBe(-995);
    expect(hu(96, 116, 100)).toBe(30);
    expect(hu(96, 116, 0)).toBe(-953);
    expect(hu(50, 60, 150)).toBe(994);
    expect(hu(191, 231, 199)).toBe(-999);
    expect(hu(100, 40, 120)).toBe(39);

    let sum = 0;
    for (const value of volume.huData) sum += value;
    expect(sum).toBe(-4108212864);
    expect(sum / volume.huData.length).toBeCloseTo(-461.1409913793103, 9);

    const sliceSize = 192 * 232;
    const slice100 = volume.huData.subarray(100 * sliceSize, 101 * sliceSize);
    expect(Math.min(...slice100)).toBe(-1005);
    expect(Math.max(...slice100)).toBe(1315);
  });
});
