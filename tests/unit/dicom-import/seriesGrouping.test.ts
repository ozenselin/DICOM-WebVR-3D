import { describe, expect, it } from 'vitest';
import type { DicomHeaderFields } from '../../../src/features/dicom-import/dicomHeader';
import {
  groupIntoSeries,
  sanitizeDescription,
  type ParsedInstance,
} from '../../../src/features/dicom-import/seriesGrouping';

/** Header-only fixtures: grouping never touches pixel bytes. */
function header(overrides: Partial<DicomHeaderFields> = {}): DicomHeaderFields {
  return {
    transferSyntaxUid: '1.2.840.10008.1.2.1',
    sopClassUid: '1.2.840.10008.5.1.4.1.1.2',
    sopInstanceUid: '2.25.1.1',
    seriesInstanceUid: '2.25.1',
    modality: 'CT',
    seriesDescription: 'Synthetic CT',
    rows: 232,
    columns: 192,
    samplesPerPixel: 1,
    photometricInterpretation: 'MONOCHROME2',
    bitsAllocated: 16,
    bitsStored: 12,
    highBit: 11,
    pixelRepresentation: 0,
    pixelSpacing: [0.9, 0.9],
    imagePositionPatient: [0, 0, 0],
    imageOrientationPatient: [1, 0, 0, 0, 1, 0],
    rescaleSlope: 1,
    rescaleIntercept: -1024,
    rescaleType: 'HU',
    hasPixelData: true,
    pixelDataEncapsulated: false,
    ...overrides,
  };
}

function series(
  uid: string,
  count: number,
  overrides: (i: number) => Partial<DicomHeaderFields> = () => ({}),
): ParsedInstance[] {
  return Array.from({ length: count }, (_, i) => ({
    entryIndex: i,
    fileName: `IM${i}.dcm`,
    header: {
      ...header({
        seriesInstanceUid: uid,
        sopInstanceUid: `${uid}.${i}`,
        imagePositionPatient: [0, 0, i * 1.0],
        ...overrides(i),
      }),
      seriesInstanceUid: uid,
    },
  }));
}

describe('groupIntoSeries', () => {
  it('summarises an eligible series with dimensions and estimated spacing', () => {
    const [summary] = groupIntoSeries(series('2.25.1', 5));
    expect(summary).toEqual({
      seriesInstanceUid: '2.25.1',
      seriesDescription: 'Synthetic CT',
      modality: 'CT',
      instanceCount: 5,
      rows: 232,
      columns: 192,
      estimatedSliceSpacingMm: 1,
      pixelSpacingMm: [0.9, 0.9],
      transferSyntaxUid: '1.2.840.10008.1.2.1',
      eligible: true,
      rejectionReasons: [],
    });
  });

  it('never merges different Series Instance UIDs', () => {
    const summaries = groupIntoSeries([...series('2.25.1', 3), ...series('2.25.2', 4)]);
    expect(summaries.map((s) => [s.seriesInstanceUid, s.instanceCount])).toEqual([
      ['2.25.2', 4],
      ['2.25.1', 3],
    ]);
  });

  it('lists eligible series before ineligible ones', () => {
    const summaries = groupIntoSeries([
      ...series('2.25.9', 6, () => ({ modality: 'MR' })),
      ...series('2.25.1', 3),
    ]);
    expect(summaries.map((s) => s.eligible)).toEqual([true, false]);
    expect(summaries[1].rejectionReasons).toEqual([
      'Modality MR is not supported; V1 supports CT only.',
    ]);
  });

  it('deduplicates instance-level reasons across the series', () => {
    const [summary] = groupIntoSeries(series('2.25.1', 4, () => ({ rescaleSlope: undefined })));
    expect(summary.eligible).toBe(false);
    expect(summary.rejectionReasons).toEqual([
      'Rescale Slope or Rescale Intercept is missing; values cannot be converted to HU.',
    ]);
  });

  it('rejects mixed dimensions within one series', () => {
    const [summary] = groupIntoSeries(series('2.25.1', 3, (i) => (i === 2 ? { rows: 256 } : {})));
    expect(summary.rejectionReasons).toContain(
      'Instances have different Rows/Columns; V1 requires one consistent image size.',
    );
  });

  it('rejects mixed orientations and pixel spacing within one series', () => {
    const [summary] = groupIntoSeries(
      series('2.25.1', 3, (i) =>
        i === 1 ? { imageOrientationPatient: [0, 1, 0, 0, 0, -1], pixelSpacing: [0.5, 0.5] } : {},
      ),
    );
    expect(summary.rejectionReasons).toEqual(
      expect.arrayContaining([
        'Instances have different Pixel Spacing; V1 requires consistent geometry.',
        'Instances have different Image Orientation Patient; V1 requires one consistent orientation.',
      ]),
    );
  });

  it('rejects duplicate SOP Instance UIDs and coincident slice positions', () => {
    const [duplicates] = groupIntoSeries(series('2.25.1', 3, () => ({ sopInstanceUid: 'same' })));
    expect(duplicates.rejectionReasons).toContain(
      'The series contains duplicate SOP Instance UIDs.',
    );

    const [coincident] = groupIntoSeries(
      series('2.25.1', 3, () => ({ imagePositionPatient: [0, 0, 5] })),
    );
    expect(coincident.estimatedSliceSpacingMm).toBeNull();
    expect(coincident.rejectionReasons[0]).toMatch(/Slice spacing could not be established/);
  });

  it('requires at least two slices', () => {
    const [summary] = groupIntoSeries(series('2.25.1', 1));
    expect(summary.rejectionReasons).toContain('At least 2 slices are required to build a volume.');
  });

  it('accepts volumes above the 15 million voxel cap that can be reduced', () => {
    // 512 × 512 × 150 = 39.3 M voxels, a typical clinical-size series.
    const [summary] = groupIntoSeries(series('2.25.1', 150, () => ({ rows: 512, columns: 512 })));
    expect(summary.eligible).toBe(true);
    expect(summary.rejectionReasons).toEqual([]);
  });

  it('rejects volumes that exceed the cap even at the maximum reduction, before any allocation', () => {
    const [summary] = groupIntoSeries(series('2.25.1', 4, () => ({ rows: 12000, columns: 12000 })));
    expect(summary.eligible).toBe(false);
    expect(summary.rejectionReasons).toContain(
      'The volume has 576,000,000 voxels; even at 4× reduced resolution it exceeds the V1 limit of 15,000,000.',
    );
  });
});

describe('sanitizeDescription', () => {
  it('strips control characters and caps the length', () => {
    expect(sanitizeDescription('Head\u0000CTA\n')).toBe('Head CTA');
    expect(sanitizeDescription('x'.repeat(100))).toHaveLength(64);
    expect(sanitizeDescription(undefined)).toBe('');
  });
});
