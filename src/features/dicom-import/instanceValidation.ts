import type { DicomInstanceMetadata } from '../../types/dicom';
import type { ImageOrientation, Vec3 } from '../../utils/sliceGeometry';
import { dot, vectorLength } from '../../utils/sliceGeometry';
import { CT_IMAGE_STORAGE_SOP_CLASS, EXPLICIT_VR_LITTLE_ENDIAN } from './dicomConstants';
import type { DicomHeaderFields } from './dicomHeader';

export type InstanceValidation =
  { ok: true; metadata: DicomInstanceMetadata } | { ok: false; reasons: string[] };

const SUPPORTED_BITS_ALLOCATED = 16;
const ORIENTATION_TOLERANCE = 1e-3;

/**
 * Applies every V1 instance-level rule (TRD §5). Returns all reasons at once
 * so the user sees the complete picture rather than one problem at a time.
 */
export function validateInstance(header: DicomHeaderFields, fileName: string): InstanceValidation {
  const reasons: string[] = [];

  if (header.modality !== 'CT') {
    reasons.push(
      `Modality ${header.modality ?? '(missing)'} is not supported; V1 supports CT only.`,
    );
  } else if (header.sopClassUid !== CT_IMAGE_STORAGE_SOP_CLASS) {
    reasons.push(
      `SOP Class ${header.sopClassUid ?? '(missing)'} is not supported; V1 supports classic single-frame CT Image Storage.`,
    );
  }

  if (header.transferSyntaxUid !== EXPLICIT_VR_LITTLE_ENDIAN) {
    reasons.push(
      `Transfer syntax ${header.transferSyntaxUid ?? '(missing)'} is not supported; V1 supports uncompressed Explicit VR Little Endian (${EXPLICIT_VR_LITTLE_ENDIAN}).`,
    );
  }
  if (header.numberOfFrames !== undefined && header.numberOfFrames > 1) {
    reasons.push('Multi-frame images are not supported; V1 supports single-frame CT slices.');
  }
  if (!header.sopInstanceUid) reasons.push('SOP Instance UID is missing.');
  if (!header.seriesInstanceUid) reasons.push('Series Instance UID is missing.');

  if (header.samplesPerPixel !== 1) {
    reasons.push('Only single-sample (grayscale) pixel data is supported.');
  }
  const photometric = header.photometricInterpretation;
  if (!isMonochrome(photometric)) {
    reasons.push(
      `Photometric Interpretation ${photometric ?? '(missing)'} is not supported; V1 supports MONOCHROME1 or MONOCHROME2.`,
    );
  }

  if (!isPositiveInteger(header.rows) || !isPositiveInteger(header.columns)) {
    reasons.push('Rows and Columns must be present and greater than zero.');
  }
  reasons.push(...validateBitLayout(header));

  const pixelSpacing = asTuple(header.pixelSpacing, 2);
  if (!pixelSpacing || pixelSpacing.some((value) => value <= 0)) {
    reasons.push('Pixel Spacing is missing or invalid; physical geometry cannot be established.');
  }
  const position = asTuple(header.imagePositionPatient, 3);
  if (!position) {
    reasons.push(
      'Image Position Patient is missing or invalid; slice order cannot be established.',
    );
  }
  const orientation = asTuple(header.imageOrientationPatient, 6);
  if (!orientation || !isOrthonormalOrientation(orientation)) {
    reasons.push(
      'Image Orientation Patient is missing or not a pair of orthogonal unit vectors; slice order cannot be established.',
    );
  }

  reasons.push(...validateRescale(header));

  if (!header.hasPixelData) {
    reasons.push('Pixel Data is missing.');
  } else if (header.pixelDataEncapsulated) {
    reasons.push('Pixel Data is encapsulated (compressed); V1 reads only native pixel data.');
  }

  if (
    reasons.length > 0 ||
    !pixelSpacing ||
    !position ||
    !orientation ||
    !isMonochrome(photometric)
  ) {
    return { ok: false, reasons };
  }

  // All fields below were checked above; the assertions only narrow optional types.
  return {
    ok: true,
    metadata: {
      fileName,
      sopInstanceUid: header.sopInstanceUid!,
      seriesInstanceUid: header.seriesInstanceUid!,
      modality: 'CT',
      rows: header.rows!,
      columns: header.columns!,
      bitsAllocated: header.bitsAllocated!,
      bitsStored: header.bitsStored!,
      highBit: header.highBit!,
      pixelRepresentation: header.pixelRepresentation === 1 ? 1 : 0,
      photometricInterpretation: photometric,
      pixelSpacingMm: pixelSpacing,
      imagePositionPatientLps: position,
      imageOrientationPatient: orientation,
      sliceThicknessMm: header.sliceThickness,
      rescaleSlope: header.rescaleSlope!,
      rescaleIntercept: header.rescaleIntercept!,
      rescaleType: header.rescaleType,
      transferSyntaxUid: EXPLICIT_VR_LITTLE_ENDIAN,
      instanceNumber: header.instanceNumber,
    },
  };
}

function validateBitLayout(header: DicomHeaderFields): string[] {
  const { bitsAllocated, bitsStored, highBit, pixelRepresentation } = header;
  const reasons: string[] = [];
  if (bitsAllocated !== SUPPORTED_BITS_ALLOCATED) {
    reasons.push(
      `Bits Allocated ${bitsAllocated ?? '(missing)'} is not supported; V1 supports 16-bit integer pixels.`,
    );
  }
  if (bitsStored === undefined || bitsStored < 1 || bitsStored > SUPPORTED_BITS_ALLOCATED) {
    reasons.push('Bits Stored is missing or out of range.');
  } else if (highBit !== bitsStored - 1) {
    reasons.push('High Bit must equal Bits Stored − 1 for supported pixel layouts.');
  }
  if (pixelRepresentation !== 0 && pixelRepresentation !== 1) {
    reasons.push('Pixel Representation is missing or invalid.');
  }
  return reasons;
}

function validateRescale(header: DicomHeaderFields): string[] {
  const reasons: string[] = [];
  if (header.rescaleSlope === undefined || header.rescaleIntercept === undefined) {
    reasons.push(
      'Rescale Slope or Rescale Intercept is missing; values cannot be converted to HU.',
    );
  } else if (header.rescaleSlope === 0) {
    reasons.push('Rescale Slope is zero; values cannot be converted to HU.');
  }
  if (header.rescaleType !== undefined && header.rescaleType.toUpperCase() !== 'HU') {
    reasons.push(
      `Rescale Type ${header.rescaleType} does not indicate Hounsfield Units; V1 requires HU.`,
    );
  }
  return reasons;
}

function isMonochrome(
  value: string | undefined,
): value is DicomInstanceMetadata['photometricInterpretation'] {
  return value === 'MONOCHROME1' || value === 'MONOCHROME2';
}

function isPositiveInteger(value: number | undefined): value is number {
  return value !== undefined && Number.isInteger(value) && value > 0;
}

function asTuple(values: number[] | undefined, length: 2): [number, number] | null;
function asTuple(values: number[] | undefined, length: 3): Vec3 | null;
function asTuple(values: number[] | undefined, length: 6): ImageOrientation | null;
function asTuple(values: number[] | undefined, length: number): number[] | null {
  return values !== undefined && values.length === length ? [...values] : null;
}

function isOrthonormalOrientation(orientation: ImageOrientation): boolean {
  const first: Vec3 = [orientation[0], orientation[1], orientation[2]];
  const second: Vec3 = [orientation[3], orientation[4], orientation[5]];
  return (
    Math.abs(vectorLength(first) - 1) < ORIENTATION_TOLERANCE &&
    Math.abs(vectorLength(second) - 1) < ORIENTATION_TOLERANCE &&
    Math.abs(dot(first, second)) < ORIENTATION_TOLERANCE
  );
}
