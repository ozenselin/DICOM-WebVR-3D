import { describe, expect, it } from 'vitest';
import { readDicomHeader } from '../../../src/features/dicom-import/dicomHeader';
import { validateInstance } from '../../../src/features/dicom-import/instanceValidation';
import { buildSyntheticDicom, type SyntheticDicomOptions } from '../../fixtures/syntheticDicom';

function validate(options: SyntheticDicomOptions = {}) {
  return validateInstance(readDicomHeader(buildSyntheticDicom(options)), 'IM0001.dcm');
}

function reasonsFor(options: SyntheticDicomOptions): string[] {
  const result = validate(options);
  if (result.ok) throw new Error('expected validation to fail');
  return result.reasons;
}

describe('validateInstance', () => {
  it('accepts a supported CT instance and produces typed metadata', () => {
    const result = validate({ imagePositionPatient: [1, 2, 3] });
    expect(result).toEqual({
      ok: true,
      metadata: {
        fileName: 'IM0001.dcm',
        sopInstanceUid: '2.25.1001.1',
        seriesInstanceUid: '2.25.1001',
        modality: 'CT',
        rows: 4,
        columns: 3,
        bitsAllocated: 16,
        bitsStored: 12,
        highBit: 11,
        pixelRepresentation: 0,
        photometricInterpretation: 'MONOCHROME2',
        pixelSpacingMm: [0.9, 0.9],
        imagePositionPatientLps: [1, 2, 3],
        imageOrientationPatient: [1, 0, 0, 0, 1, 0],
        sliceThicknessMm: 1,
        rescaleSlope: 1,
        rescaleIntercept: -1024,
        rescaleType: 'HU',
        transferSyntaxUid: '1.2.840.10008.1.2.1',
        instanceNumber: 1,
      },
    });
  });

  it('accepts MONOCHROME1, signed pixels, and an absent Rescale Type', () => {
    const result = validate({
      photometricInterpretation: 'MONOCHROME1',
      pixelRepresentation: 1,
      bitsStored: 16,
      highBit: 15,
      rescaleType: null,
    });
    expect(result.ok).toBe(true);
  });

  it('rejects non-CT modalities with a CT-only explanation', () => {
    expect(reasonsFor({ modality: 'MR' })).toContain(
      'Modality MR is not supported; V1 supports CT only.',
    );
  });

  it('rejects compressed transfer syntaxes and encapsulated pixel data', () => {
    const reasons = reasonsFor({
      transferSyntaxUid: '1.2.840.10008.1.2.4.50',
      pixelData: 'encapsulated',
    });
    expect(reasons).toContain(
      'Transfer syntax 1.2.840.10008.1.2.4.50 is not supported; V1 supports uncompressed Explicit VR Little Endian (1.2.840.10008.1.2.1).',
    );
    expect(reasons).toContain(
      'Pixel Data is encapsulated (compressed); V1 reads only native pixel data.',
    );
  });

  it('rejects enhanced/multi-frame CT', () => {
    expect(reasonsFor({ sopClassUid: '1.2.840.10008.5.1.4.1.1.2.1' })[0]).toMatch(
      /classic single-frame CT Image Storage/,
    );
    expect(reasonsFor({ numberOfFrames: 10 })).toContain(
      'Multi-frame images are not supported; V1 supports single-frame CT slices.',
    );
  });

  it('refuses to call values HU when rescale metadata is missing or not HU', () => {
    expect(reasonsFor({ rescaleSlope: null })).toContain(
      'Rescale Slope or Rescale Intercept is missing; values cannot be converted to HU.',
    );
    expect(reasonsFor({ rescaleSlope: '0' })).toContain(
      'Rescale Slope is zero; values cannot be converted to HU.',
    );
    expect(reasonsFor({ rescaleType: 'US' })).toContain(
      'Rescale Type US does not indicate Hounsfield Units; V1 requires HU.',
    );
  });

  it('rejects missing geometry needed for slice ordering', () => {
    expect(reasonsFor({ imagePositionPatient: null })[0]).toMatch(/Image Position Patient/);
    expect(reasonsFor({ imageOrientationPatient: null })[0]).toMatch(/Image Orientation Patient/);
    expect(reasonsFor({ pixelSpacing: null })[0]).toMatch(/Pixel Spacing/);
  });

  it('rejects an orientation whose vectors are not orthonormal', () => {
    expect(reasonsFor({ imageOrientationPatient: '1\\0\\0\\1\\0\\0' })[0]).toMatch(
      /orthogonal unit vectors/,
    );
  });

  it('rejects unsupported pixel layouts', () => {
    expect(reasonsFor({ bitsAllocated: 8, bitsStored: 8, highBit: 7 })).toContain(
      'Bits Allocated 8 is not supported; V1 supports 16-bit integer pixels.',
    );
    expect(reasonsFor({ highBit: 15 })).toContain(
      'High Bit must equal Bits Stored − 1 for supported pixel layouts.',
    );
    expect(reasonsFor({ photometricInterpretation: 'RGB', samplesPerPixel: 3 })).toEqual(
      expect.arrayContaining([
        'Only single-sample (grayscale) pixel data is supported.',
        'Photometric Interpretation RGB is not supported; V1 supports MONOCHROME1 or MONOCHROME2.',
      ]),
    );
  });

  it('rejects an instance without pixel data', () => {
    expect(reasonsFor({ pixelData: 'none' })).toContain('Pixel Data is missing.');
  });
});
