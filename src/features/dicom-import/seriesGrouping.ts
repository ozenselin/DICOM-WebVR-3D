import type { DicomInstanceMetadata, SeriesSummary } from '../../types/dicom';
import { MAX_DOWNSAMPLE_FACTOR, MAX_VOXELS, MIN_SLICES_PER_SERIES } from '../../utils/limits';
import { planDownsampling } from '../volume-processing/downsampling';
import { estimateSliceSpacingMm } from '../../utils/sliceGeometry';
import type { DicomHeaderFields } from './dicomHeader';
import { validateInstance } from './instanceValidation';

export interface ParsedInstance {
  entryIndex: number;
  fileName: string;
  header: DicomHeaderFields & { seriesInstanceUid: string };
}

const GEOMETRY_TOLERANCE = 1e-4;
const MAX_DESCRIPTION_LENGTH = 64;

/**
 * Groups instances by Series Instance UID and summarises each series.
 * Series are never merged. Eligible series come first, then larger series.
 */
export function groupIntoSeries(instances: readonly ParsedInstance[]): SeriesSummary[] {
  const bySeries = new Map<string, ParsedInstance[]>();
  for (const instance of instances) {
    const uid = instance.header.seriesInstanceUid;
    const group = bySeries.get(uid);
    if (group) group.push(instance);
    else bySeries.set(uid, [instance]);
  }

  return [...bySeries.entries()]
    .map(([uid, group]) => summariseSeries(uid, group))
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        b.instanceCount - a.instanceCount ||
        a.seriesInstanceUid.localeCompare(b.seriesInstanceUid),
    );
}

function summariseSeries(seriesInstanceUid: string, group: ParsedInstance[]): SeriesSummary {
  const first = group[0].header;
  const reasons = new Set<string>();
  const validMetadata: DicomInstanceMetadata[] = [];

  for (const instance of group) {
    const validation = validateInstance(instance.header, instance.fileName);
    if (validation.ok) validMetadata.push(validation.metadata);
    else validation.reasons.forEach((reason) => reasons.add(reason));
  }

  let estimatedSliceSpacingMm: number | null = null;
  if (reasons.size === 0) {
    findConsistencyProblems(validMetadata).forEach((reason) => reasons.add(reason));
  }
  if (reasons.size === 0) {
    estimatedSliceSpacingMm = estimateSliceSpacingMm(
      validMetadata.map((metadata) => metadata.imagePositionPatientLps),
      validMetadata[0].imageOrientationPatient,
    );
    if (estimatedSliceSpacingMm === null) {
      reasons.add(
        'Slice spacing could not be established from Image Position Patient (coincident slice positions).',
      );
    }
  }

  const rows = first.rows ?? 0;
  const columns = first.columns ?? 0;
  if (group.length < MIN_SLICES_PER_SERIES) {
    reasons.add(`At least ${MIN_SLICES_PER_SERIES} slices are required to build a volume.`);
  }
  // Volumes above MAX_VOXELS are block-averaged on import; reject only what cannot be reduced.
  const voxelCount = rows * columns * group.length;
  if (voxelCount > MAX_VOXELS && !planDownsampling(columns, rows, group.length)) {
    reasons.add(
      `The volume has ${voxelCount.toLocaleString('en-US')} voxels; even at ${MAX_DOWNSAMPLE_FACTOR}× reduced resolution it exceeds the V1 limit of ${MAX_VOXELS.toLocaleString('en-US')}.`,
    );
  }

  return {
    seriesInstanceUid,
    seriesDescription: sanitizeDescription(first.seriesDescription),
    modality: first.modality ?? 'Unknown',
    instanceCount: group.length,
    rows,
    columns,
    estimatedSliceSpacingMm,
    pixelSpacingMm: [first.pixelSpacing?.[0] ?? 0, first.pixelSpacing?.[1] ?? 0],
    transferSyntaxUid: first.transferSyntaxUid ?? 'Unknown',
    eligible: reasons.size === 0,
    rejectionReasons: [...reasons],
  };
}

/** All instances of one series must share dimensions, geometry and pixel layout (TRD §6 Stage B). */
function findConsistencyProblems(metadata: DicomInstanceMetadata[]): string[] {
  const reference = metadata[0];
  const problems: string[] = [];
  const differs = (pick: (m: DicomInstanceMetadata) => unknown) =>
    metadata.some((m) => pick(m) !== pick(reference));
  const differsNumerically = (pick: (m: DicomInstanceMetadata) => readonly number[]) =>
    metadata.some((m) =>
      pick(m).some((value, i) => Math.abs(value - pick(reference)[i]) > GEOMETRY_TOLERANCE),
    );

  if (differs((m) => m.rows) || differs((m) => m.columns)) {
    problems.push('Instances have different Rows/Columns; V1 requires one consistent image size.');
  }
  if (differsNumerically((m) => m.pixelSpacingMm)) {
    problems.push('Instances have different Pixel Spacing; V1 requires consistent geometry.');
  }
  if (differsNumerically((m) => m.imageOrientationPatient)) {
    problems.push(
      'Instances have different Image Orientation Patient; V1 requires one consistent orientation.',
    );
  }
  if (
    differs((m) => m.bitsAllocated) ||
    differs((m) => m.bitsStored) ||
    differs((m) => m.highBit) ||
    differs((m) => m.pixelRepresentation) ||
    differs((m) => m.photometricInterpretation)
  ) {
    problems.push(
      'Instances have different pixel layouts; V1 requires one consistent pixel format.',
    );
  }
  if (new Set(metadata.map((m) => m.sopInstanceUid)).size !== metadata.length) {
    problems.push('The series contains duplicate SOP Instance UIDs.');
  }
  return problems;
}

/** Series descriptions are free text: strip control characters and cap the length. */
export function sanitizeDescription(description: string | undefined): string {
  if (!description) return '';
  // eslint-disable-next-line no-control-regex -- removing control characters is the intent
  const cleaned = description.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return cleaned.length > MAX_DESCRIPTION_LENGTH
    ? `${cleaned.slice(0, MAX_DESCRIPTION_LENGTH - 1)}…`
    : cleaned;
}
