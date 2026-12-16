import { unzipSync } from 'fflate';
import type { ImportError } from '../../types/import';
import { MAX_UNCOMPRESSED_ZIP_BYTES, MAX_ZIP_BYTES } from '../../utils/limits';

export interface ZipEntry {
  /** Position in the archive's file list (directories excluded). */
  index: number;
  name: string;
  bytes: Uint8Array;
}

export interface ZipLimits {
  maxZipBytes: number;
  maxUncompressedBytes: number;
}

export type ZipExtractionResult =
  { ok: true; entries: ZipEntry[] } | { ok: false; error: ImportError };

const DEFAULT_LIMITS: ZipLimits = {
  maxZipBytes: MAX_ZIP_BYTES,
  maxUncompressedBytes: MAX_UNCOMPRESSED_ZIP_BYTES,
};

const MEGABYTE = 1024 * 1024;

/** Local file header (PK\x03\x04) or empty-archive end record (PK\x05\x06). */
export function hasZipSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  return (bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06);
}

/**
 * Extracts all file entries from a ZIP. Directory entries are skipped; every
 * other entry is returned so callers can classify it by content, not by name.
 */
export function extractZipEntries(
  zipBytes: Uint8Array,
  limits: ZipLimits = DEFAULT_LIMITS,
): ZipExtractionResult {
  if (zipBytes.length > limits.maxZipBytes) {
    return failure(
      'zip-too-large',
      `The ZIP is ${formatMegabytes(zipBytes.length)}, which exceeds the V1 limit of ${formatMegabytes(limits.maxZipBytes)}. Choose a smaller CT series.`,
    );
  }
  if (!hasZipSignature(zipBytes)) {
    return failure('not-a-zip', 'Choose a ZIP containing supported CT DICOM files.');
  }

  let declaredUncompressedBytes = 0;
  let uncompressedLimitExceeded = false;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zipBytes, {
      filter: (file) => {
        if (file.name.endsWith('/')) return false;
        declaredUncompressedBytes += file.originalSize;
        if (declaredUncompressedBytes > limits.maxUncompressedBytes) {
          uncompressedLimitExceeded = true;
          return false;
        }
        return true;
      },
    });
  } catch {
    return failure(
      'zip-corrupt',
      'The ZIP could not be extracted. It may be damaged or incomplete. Re-create or re-download the ZIP and try again.',
    );
  }

  if (uncompressedLimitExceeded) {
    return failure(
      'zip-uncompressed-too-large',
      `The ZIP expands to more than ${formatMegabytes(limits.maxUncompressedBytes)}, which exceeds the V1 limit. Choose a smaller CT series.`,
    );
  }

  const entries = Object.entries(files).map(([name, bytes], index) => ({ index, name, bytes }));
  return { ok: true, entries };
}

function failure(code: ImportError['code'], message: string): ZipExtractionResult {
  return { ok: false, error: { code, message } };
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}
