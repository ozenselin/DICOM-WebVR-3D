import * as dicomParserModule from 'dicom-parser';
import type { DataSet } from 'dicom-parser';

type DicomParserApi = typeof dicomParserModule;

/*
 * dicom-parser ships a UMD bundle while its typings declare only named exports.
 * Bundlers (Vite) expose the named exports, but native Node ESM (Vitest) exposes
 * the whole API only as `default`. Resolve both shapes once, here.
 */
const api: DicomParserApi =
  (dicomParserModule as unknown as { default?: DicomParserApi }).default ?? dicomParserModule;

export function parseDicomDataSet(bytes: Uint8Array): DataSet {
  return api.parseDicom(bytes);
}

export type { DataSet };
