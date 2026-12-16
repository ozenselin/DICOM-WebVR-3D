import { describe, expect, it } from 'vitest';
import { isDicomPart10 } from '../../../src/features/dicom-import/part10';
import { buildSyntheticDicom } from '../../fixtures/syntheticDicom';

describe('isDicomPart10', () => {
  it('accepts a file with the 128-byte preamble and DICM marker', () => {
    expect(isDicomPart10(buildSyntheticDicom())).toBe(true);
  });

  it('rejects files shorter than preamble + marker', () => {
    expect(isDicomPart10(new Uint8Array(131))).toBe(false);
  });

  it('rejects text content regardless of file name', () => {
    expect(isDicomPart10(new TextEncoder().encode('README: synthetic phantom '.repeat(10)))).toBe(
      false,
    );
  });

  it('rejects a wrong marker at offset 128', () => {
    const bytes = buildSyntheticDicom();
    bytes[131] = 0x58; // "DICX"
    expect(isDicomPart10(bytes)).toBe(false);
  });
});
