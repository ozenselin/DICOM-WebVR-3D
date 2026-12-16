import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { inspectDicomZip } from '../../../src/features/dicom-import/importPipeline';
import type { ImportStage } from '../../../src/types/import';
import { buildSyntheticDicom, buildSyntheticSeries } from '../../fixtures/syntheticDicom';

const text = (value: string) => new TextEncoder().encode(value);

/** Mimics a macOS Finder ZIP: README plus AppleDouble metadata entries. */
function withFinderClutter(files: Record<string, Uint8Array>): Record<string, Uint8Array> {
  const clutter: Record<string, Uint8Array> = {
    'SERIES/README.txt': text('Synthetic phantom (no patient). CC0.'),
    '__MACOSX/._SERIES': new Uint8Array(312).fill(5),
  };
  for (const name of Object.keys(files)) {
    clutter[`__MACOSX/${name.replace('SERIES/', 'SERIES/._')}`] = new Uint8Array(312).fill(5);
  }
  return { ...files, ...clutter };
}

describe('inspectDicomZip', () => {
  it('finds one eligible series in a Finder-style ZIP, ignoring non-DICOM entries by content', () => {
    const zip = zipSync(withFinderClutter(buildSyntheticSeries(6)));
    const stages: ImportStage[] = [];
    const result = inspectDicomZip(zip, { onStage: (stage) => stages.push(stage) });

    expect(stages).toEqual(['extracting', 'parsing', 'validating']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.dicomFileCount).toBe(6);
    expect(result.value.ignoredEntryCount).toBe(8); // README + folder metadata + 6 AppleDouble
    expect(result.value.fileIssues).toEqual([]);
    expect(result.value.series).toHaveLength(1);
    expect(result.value.series[0]).toMatchObject({
      instanceCount: 6,
      eligible: true,
      estimatedSliceSpacingMm: 1,
    });
  });

  it('keeps two series separate and reports both', () => {
    const zip = zipSync({
      ...buildSyntheticSeries(3, { seriesInstanceUid: '2.25.10' }),
      ...Object.fromEntries(
        Object.entries(buildSyntheticSeries(2, { seriesInstanceUid: '2.25.20' })).map(
          ([name, bytes]) => [name.replace('SERIES/', 'OTHER/'), bytes],
        ),
      ),
    });
    const result = inspectDicomZip(zip);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.series.map((s) => s.instanceCount)).toEqual([3, 2]);
  });

  it('returns a CT-only error for an MR-only ZIP', () => {
    const zip = zipSync(buildSyntheticSeries(3, { modality: 'MR', seriesDescription: 'Brain MR' }));
    const result = inspectDicomZip(zip);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('no-eligible-series');
    expect(result.error.details).toEqual([
      'Brain MR: Modality MR is not supported; V1 supports CT only.',
    ]);
  });

  it('explains an unsupported compressed transfer syntax', () => {
    const zip = zipSync(
      buildSyntheticSeries(3, {
        transferSyntaxUid: '1.2.840.10008.1.2.4.50',
        pixelData: 'encapsulated',
      }),
    );
    const result = inspectDicomZip(zip);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.details?.join('\n')).toContain('Transfer syntax 1.2.840.10008.1.2.4.50');
  });

  it('reports a ZIP with no DICOM Part 10 files', () => {
    const result = inspectDicomZip(zipSync({ 'notes.txt': text('hello'), 'image.dcm': text('x') }));
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'no-dicom-files',
        message:
          'No DICOM files were found in this ZIP. Choose a ZIP containing DICOM Part 10 CT files.',
      },
    });
  });

  it('records unreadable DICOM files by entry index without failing the readable series', () => {
    const files = buildSyntheticSeries(3);
    files['SERIES/BROKEN.dcm'] = buildSyntheticDicom().slice(0, 150);
    const result = inspectDicomZip(zipSync(files));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fileIssues).toHaveLength(1);
    expect(result.value.fileIssues[0]).toMatchObject({
      entryIndex: 3,
      entryName: 'SERIES/BROKEN.dcm',
    });
  });

  it('fails when every DICOM file is unreadable', () => {
    const result = inspectDicomZip(zipSync({ 'A.dcm': buildSyntheticDicom().slice(0, 150) }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('dicom-unreadable');
  });

  it('passes ZIP-level errors through unchanged', () => {
    const result = inspectDicomZip(text('%PDF-1.7'));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('not-a-zip');
  });

  it('does not propagate patient-identifying tags into the result', () => {
    const zip = zipSync(buildSyntheticSeries(3, { patientName: 'SYNTHETIC^IDENTITY' }));
    expect(JSON.stringify(inspectDicomZip(zip))).not.toContain('SYNTHETIC^IDENTITY');
  });
});
