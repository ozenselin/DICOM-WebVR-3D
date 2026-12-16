import type { SeriesSummary } from './dicom';
import type { CtVolume } from './volume';

/** Import stages reported to the UI; names match AppState.importStatus (schema.md §6). */
export type ImportStage = 'extracting' | 'parsing' | 'validating' | 'building-volume';

export type ImportErrorCode =
  | 'not-a-zip'
  | 'zip-too-large'
  | 'zip-uncompressed-too-large'
  | 'zip-corrupt'
  | 'no-dicom-files'
  | 'dicom-unreadable'
  | 'no-eligible-series'
  | 'volume-assembly-failed';

export interface ImportError {
  code: ImportErrorCode;
  /** Human-readable explanation including how to recover. */
  message: string;
  /** Optional supporting lines, e.g. per-series rejection reasons. */
  details?: string[];
}

/** A ZIP entry that looked like DICOM Part 10 but could not be used. */
export interface FileParseIssue {
  entryIndex: number;
  entryName: string;
  message: string;
}

export interface ZipInspection {
  /** All series found, eligible first. */
  series: SeriesSummary[];
  dicomFileCount: number;
  /** Entries without a DICOM Part 10 marker (README, __MACOSX metadata, etc.). */
  ignoredEntryCount: number;
  fileIssues: FileParseIssue[];
}

export type ImportResult = { ok: true; value: ZipInspection } | { ok: false; error: ImportError };

export type VolumeBuildResult = { ok: true; volume: CtVolume } | { ok: false; error: ImportError };
