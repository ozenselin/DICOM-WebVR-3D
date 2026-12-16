import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  extractZipEntries,
  hasZipSignature,
} from '../../../src/features/dicom-import/zipExtraction';

const text = (value: string) => new TextEncoder().encode(value);

describe('hasZipSignature', () => {
  it('recognises local-file and empty-archive signatures', () => {
    expect(hasZipSignature(zipSync({ 'a.txt': text('a') }))).toBe(true);
    expect(hasZipSignature(zipSync({}))).toBe(true);
  });

  it('rejects a PDF', () => {
    expect(hasZipSignature(text('%PDF-1.7 ...'))).toBe(false);
  });
});

describe('extractZipEntries', () => {
  it('returns file entries with indices and skips directory entries', () => {
    const zip = zipSync({ 'folder/': new Uint8Array(0), 'folder/a.bin': new Uint8Array([1, 2]) });
    const result = extractZipEntries(zip);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entries.map((e) => e.name)).toEqual(['folder/a.bin']);
    expect(result.entries[0].index).toBe(0);
    expect(Array.from(result.entries[0].bytes)).toEqual([1, 2]);
  });

  it('rejects a non-ZIP file with the user-journey message', () => {
    const result = extractZipEntries(text('%PDF-1.7 not a zip'));
    expect(result).toEqual({
      ok: false,
      error: { code: 'not-a-zip', message: 'Choose a ZIP containing supported CT DICOM files.' },
    });
  });

  it('reports a corrupt archive that has a ZIP signature', () => {
    const corrupt = zipSync({ 'a.bin': new Uint8Array(64).fill(7) }).slice(0, 40);
    const result = extractZipEntries(corrupt);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('zip-corrupt');
    expect(result.error.message).toMatch(/try again/);
  });

  it('rejects a ZIP above the compressed size limit before extracting', () => {
    const zip = zipSync({ 'a.bin': new Uint8Array(10) });
    const result = extractZipEntries(zip, { maxZipBytes: 10, maxUncompressedBytes: 1e9 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('zip-too-large');
  });

  it('rejects a ZIP whose entries expand beyond the uncompressed limit', () => {
    const zip = zipSync({ 'big.bin': new Uint8Array(5000) }, { level: 9 });
    const result = extractZipEntries(zip, { maxZipBytes: 1e9, maxUncompressedBytes: 4000 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('zip-uncompressed-too-large');
  });
});
