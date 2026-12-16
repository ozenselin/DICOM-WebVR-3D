import { describe, expect, it } from 'vitest';
import { DicomHeaderError, readDicomHeader } from '../../../src/features/dicom-import/dicomHeader';
import { buildSyntheticDicom } from '../../fixtures/syntheticDicom';

describe('readDicomHeader', () => {
  it('reads every required V1 tag from an Explicit VR Little Endian file', () => {
    const header = readDicomHeader(
      buildSyntheticDicom({
        rows: 232,
        columns: 192,
        imagePositionPatient: [-85.95, -97.95, 109.5],
        pixelData: 'none',
      }),
    );

    expect(header).toMatchObject({
      transferSyntaxUid: '1.2.840.10008.1.2.1',
      sopClassUid: '1.2.840.10008.5.1.4.1.1.2',
      sopInstanceUid: '2.25.1001.1',
      seriesInstanceUid: '2.25.1001',
      modality: 'CT',
      seriesDescription: 'Synthetic test series',
      rows: 232,
      columns: 192,
      samplesPerPixel: 1,
      photometricInterpretation: 'MONOCHROME2',
      bitsAllocated: 16,
      bitsStored: 12,
      highBit: 11,
      pixelRepresentation: 0,
      pixelSpacing: [0.9, 0.9],
      imagePositionPatient: [-85.95, -97.95, 109.5],
      imageOrientationPatient: [1, 0, 0, 0, 1, 0],
      sliceThickness: 1,
      rescaleSlope: 1,
      rescaleIntercept: -1024,
      rescaleType: 'HU',
      instanceNumber: 1,
      hasPixelData: false,
      pixelDataEncapsulated: false,
    });
  });

  it('flags native and encapsulated pixel data', () => {
    expect(readDicomHeader(buildSyntheticDicom()).pixelDataEncapsulated).toBe(false);
    expect(readDicomHeader(buildSyntheticDicom()).hasPixelData).toBe(true);
    const compressed = readDicomHeader(
      buildSyntheticDicom({
        transferSyntaxUid: '1.2.840.10008.1.2.4.50',
        pixelData: 'encapsulated',
      }),
    );
    expect(compressed.hasPixelData).toBe(true);
    expect(compressed.pixelDataEncapsulated).toBe(true);
  });

  it('treats malformed or empty decimal components as missing instead of zero', () => {
    const header = readDicomHeader(
      buildSyntheticDicom({ pixelSpacing: '0.9\\', rescaleSlope: 'abc' }),
    );
    expect(header.pixelSpacing).toBeUndefined();
    expect(header.rescaleSlope).toBeUndefined();
  });

  it('never exposes patient-identifying tags', () => {
    const header = readDicomHeader(buildSyntheticDicom({ patientName: 'SYNTHETIC^PERSON' }));
    expect(JSON.stringify(header)).not.toContain('SYNTHETIC^PERSON');
  });

  it('throws DicomHeaderError for a truncated file', () => {
    const truncated = buildSyntheticDicom().slice(0, 150);
    expect(() => readDicomHeader(truncated)).toThrow(DicomHeaderError);
  });
});
