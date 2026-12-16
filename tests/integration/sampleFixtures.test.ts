// @vitest-environment node
/**
 * M1 acceptance against the local synthetic phantom ZIPs (sample-data/README.md).
 * The ZIPs are not committed; each test is skipped when its file is absent.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inspectDicomZip } from '../../src/features/dicom-import/importPipeline';

const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');
const secondaryZip = resolve(
  process.env.DICOM_SECONDARY_ZIP ?? 'sample-data/CT_CHEST_ABDOMEN_PHANTOM.zip',
);

describe('local synthetic phantom fixtures', () => {
  it.skipIf(!existsSync(primaryZip))(
    'primary head CTA ZIP: 200 instances, one eligible CT series',
    () => {
      const result = inspectDicomZip(new Uint8Array(readFileSync(primaryZip)));

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.dicomFileCount).toBe(200);
      expect(result.value.fileIssues).toEqual([]);
      expect(result.value.series).toHaveLength(1);
      const [series] = result.value.series;
      expect(series).toMatchObject({
        modality: 'CT',
        instanceCount: 200,
        rows: 232,
        columns: 192,
        pixelSpacingMm: [0.9, 0.9],
        transferSyntaxUid: '1.2.840.10008.1.2.1',
        seriesDescription: 'Head CTA arterial phase, axial 0.9 mm',
        eligible: true,
        rejectionReasons: [],
      });
      expect(series.estimatedSliceSpacingMm).toBeCloseTo(1.0, 6);
    },
  );

  it.skipIf(!existsSync(secondaryZip))(
    'secondary chest/abdomen CTA ZIP: 132 instances, one eligible CT series',
    () => {
      const result = inspectDicomZip(new Uint8Array(readFileSync(secondaryZip)));

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.dicomFileCount).toBe(132);
      expect(result.value.series).toHaveLength(1);
      const [series] = result.value.series;
      expect(series).toMatchObject({
        instanceCount: 132,
        rows: 256,
        columns: 256,
        pixelSpacingMm: [1.5, 1.5],
        eligible: true,
      });
      expect(series.estimatedSliceSpacingMm).toBeCloseTo(2.5, 6);
    },
  );
});
