/**
 * DICOM domain types (schema.md §2). Field names are a shared contract across
 * features; change them only together with schema.md.
 */

export type Modality = 'CT';
export type TransferSyntax = '1.2.840.10008.1.2.1'; // Explicit VR Little Endian

/** Metadata of one instance that has passed every V1 instance-level check. */
export interface DicomInstanceMetadata {
  fileName: string;
  sopInstanceUid: string;
  seriesInstanceUid: string;
  modality: Modality;
  rows: number;
  columns: number;
  bitsAllocated: number;
  bitsStored: number;
  highBit: number;
  pixelRepresentation: 0 | 1;
  photometricInterpretation: 'MONOCHROME1' | 'MONOCHROME2';
  pixelSpacingMm: [rowSpacing: number, columnSpacing: number];
  imagePositionPatientLps: [number, number, number];
  imageOrientationPatient: [number, number, number, number, number, number];
  sliceThicknessMm?: number;
  rescaleSlope: number;
  rescaleIntercept: number;
  rescaleType?: string;
  transferSyntaxUid: TransferSyntax;
  instanceNumber?: number;
}

/**
 * One group of instances sharing a Series Instance UID. Ineligible series are
 * summarised too so the importer can explain why they were rejected, which is
 * why `modality` and `transferSyntaxUid` are plain strings here.
 */
export interface SeriesSummary {
  seriesInstanceUid: string;
  seriesDescription: string;
  modality: string;
  instanceCount: number;
  rows: number;
  columns: number;
  /** Median centre-to-centre spacing along the slice normal; null when it cannot be established. */
  estimatedSliceSpacingMm: number | null;
  pixelSpacingMm: [number, number];
  transferSyntaxUid: string;
  eligible: boolean;
  rejectionReasons: string[];
}
