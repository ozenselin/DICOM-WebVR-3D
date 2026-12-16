import type { FileParseIssue, ImportResult, ImportStage } from '../../types/import';
import type { SeriesSummary } from '../../types/dicom';
import { DicomHeaderError, readDicomHeader } from './dicomHeader';
import { isDicomPart10 } from './part10';
import { groupIntoSeries, type ParsedInstance } from './seriesGrouping';
import { extractZipEntries, type ZipLimits } from './zipExtraction';

export interface InspectOptions {
  onStage?: (stage: ImportStage) => void;
  limits?: ZipLimits;
}

/**
 * Stage A + B of the import pipeline (TRD §6): extract the ZIP, keep entries
 * that are DICOM Part 10 by content, read their headers, and summarise each
 * series with its V1 eligibility. Pixel decoding happens later (M2).
 */
export function inspectDicomZip(zipBytes: Uint8Array, options: InspectOptions = {}): ImportResult {
  const { onStage, limits } = options;

  onStage?.('extracting');
  const extraction = extractZipEntries(zipBytes, limits);
  if (!extraction.ok) return extraction;

  onStage?.('parsing');
  const instances: ParsedInstance[] = [];
  const fileIssues: FileParseIssue[] = [];
  let ignoredEntryCount = 0;
  let dicomFileCount = 0;

  for (const entry of extraction.entries) {
    if (!isDicomPart10(entry.bytes)) {
      ignoredEntryCount += 1;
      continue;
    }
    dicomFileCount += 1;
    try {
      const header = readDicomHeader(entry.bytes);
      const { seriesInstanceUid } = header;
      if (!seriesInstanceUid) {
        fileIssues.push(issue(entry.index, entry.name, 'Series Instance UID is missing.'));
        continue;
      }
      instances.push({
        entryIndex: entry.index,
        fileName: entry.name,
        header: { ...header, seriesInstanceUid },
      });
    } catch (error) {
      if (!(error instanceof DicomHeaderError)) throw error;
      fileIssues.push(issue(entry.index, entry.name, error.message));
    }
  }

  if (dicomFileCount === 0) {
    return {
      ok: false,
      error: {
        code: 'no-dicom-files',
        message:
          'No DICOM files were found in this ZIP. Choose a ZIP containing DICOM Part 10 CT files.',
      },
    };
  }
  if (instances.length === 0) {
    return {
      ok: false,
      error: {
        code: 'dicom-unreadable',
        message: 'DICOM files were found, but none could be read. The files may be damaged.',
        details: fileIssues.map((fileIssue) => `${fileIssue.entryName}: ${fileIssue.message}`),
      },
    };
  }

  onStage?.('validating');
  const series = groupIntoSeries(instances);
  if (!series.some((summary) => summary.eligible)) {
    return {
      ok: false,
      error: {
        code: 'no-eligible-series',
        message:
          'No supported CT series was found. V1 supports classic single-frame CT in uncompressed Explicit VR Little Endian, one series at a time.',
        details: series.flatMap(describeRejection),
      },
    };
  }

  return { ok: true, value: { series, dicomFileCount, ignoredEntryCount, fileIssues } };
}

function issue(entryIndex: number, entryName: string, message: string): FileParseIssue {
  return { entryIndex, entryName, message };
}

function describeRejection(summary: SeriesSummary): string[] {
  const label = summary.seriesDescription || `Series …${summary.seriesInstanceUid.slice(-8)}`;
  return summary.rejectionReasons.map((reason) => `${label}: ${reason}`);
}
