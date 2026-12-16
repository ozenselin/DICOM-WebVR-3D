import { TAG } from './dicomConstants';
import { parseDicomDataSet, type DataSet } from './dicomParserAdapter';

/**
 * Header fields read from one Part 10 file, before any V1 validation.
 * Every field is optional because real files may omit or corrupt any tag.
 * Patient-identifying tags are deliberately never read.
 */
export interface DicomHeaderFields {
  transferSyntaxUid?: string;
  sopClassUid?: string;
  sopInstanceUid?: string;
  seriesInstanceUid?: string;
  modality?: string;
  seriesDescription?: string;
  rows?: number;
  columns?: number;
  samplesPerPixel?: number;
  photometricInterpretation?: string;
  numberOfFrames?: number;
  bitsAllocated?: number;
  bitsStored?: number;
  highBit?: number;
  pixelRepresentation?: number;
  pixelSpacing?: number[];
  imagePositionPatient?: number[];
  imageOrientationPatient?: number[];
  sliceThickness?: number;
  rescaleSlope?: number;
  rescaleIntercept?: number;
  rescaleType?: string;
  instanceNumber?: number;
  hasPixelData: boolean;
  pixelDataEncapsulated: boolean;
  /** Byte offset and length of native Pixel Data within the file, when present. */
  pixelDataOffset?: number;
  pixelDataLength?: number;
}

export class DicomHeaderError extends Error {
  override name = 'DicomHeaderError';
}

const MAX_REASON_LENGTH = 160;

/** Parses a Part 10 file's header. Throws DicomHeaderError if the bytes cannot be parsed. */
export function readDicomHeader(bytes: Uint8Array): DicomHeaderFields {
  let dataSet: DataSet;
  try {
    dataSet = parseDicomDataSet(bytes);
  } catch (cause) {
    // dicom-parser throws strings or Errors describing the structural problem; no tag values.
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new DicomHeaderError(
      `The DICOM header could not be parsed (${reason.slice(0, MAX_REASON_LENGTH)}).`,
    );
  }

  const pixelData = dataSet.elements[TAG.pixelData];
  return {
    transferSyntaxUid: text(dataSet, TAG.transferSyntaxUid),
    sopClassUid: text(dataSet, TAG.sopClassUid),
    sopInstanceUid: text(dataSet, TAG.sopInstanceUid),
    seriesInstanceUid: text(dataSet, TAG.seriesInstanceUid),
    modality: text(dataSet, TAG.modality),
    seriesDescription: text(dataSet, TAG.seriesDescription),
    rows: dataSet.uint16(TAG.rows),
    columns: dataSet.uint16(TAG.columns),
    samplesPerPixel: dataSet.uint16(TAG.samplesPerPixel),
    photometricInterpretation: text(dataSet, TAG.photometricInterpretation),
    numberOfFrames: decimalValues(dataSet, TAG.numberOfFrames)?.[0],
    bitsAllocated: dataSet.uint16(TAG.bitsAllocated),
    bitsStored: dataSet.uint16(TAG.bitsStored),
    highBit: dataSet.uint16(TAG.highBit),
    pixelRepresentation: dataSet.uint16(TAG.pixelRepresentation),
    pixelSpacing: decimalValues(dataSet, TAG.pixelSpacing),
    imagePositionPatient: decimalValues(dataSet, TAG.imagePositionPatient),
    imageOrientationPatient: decimalValues(dataSet, TAG.imageOrientationPatient),
    sliceThickness: decimalValues(dataSet, TAG.sliceThickness)?.[0],
    rescaleSlope: decimalValues(dataSet, TAG.rescaleSlope)?.[0],
    rescaleIntercept: decimalValues(dataSet, TAG.rescaleIntercept)?.[0],
    rescaleType: text(dataSet, TAG.rescaleType),
    instanceNumber: decimalValues(dataSet, TAG.instanceNumber)?.[0],
    hasPixelData: pixelData !== undefined,
    pixelDataEncapsulated: pixelData?.encapsulatedPixelData === true,
    pixelDataOffset: pixelData?.dataOffset,
    pixelDataLength: pixelData?.length,
  };
}

function text(dataSet: DataSet, tag: string): string | undefined {
  const value = dataSet.string(tag)?.trim();
  return value === undefined || value === '' ? undefined : value;
}

/**
 * Reads a DS/IS value (possibly multi-valued, backslash-separated). Returns
 * undefined if the tag is absent or any component is not a finite number, so
 * malformed values are never silently coerced.
 */
function decimalValues(dataSet: DataSet, tag: string): number[] | undefined {
  const raw = text(dataSet, tag);
  if (raw === undefined) return undefined;
  // Number('') is 0, so empty components must be rejected explicitly.
  const values = raw.split('\\').map((part) => (part.trim() === '' ? NaN : Number(part)));
  return values.every((value) => Number.isFinite(value)) ? values : undefined;
}
