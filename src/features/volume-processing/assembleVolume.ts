import type { DicomInstanceMetadata } from '../../types/dicom';
import type { CtVolume } from '../../types/volume';
import { MAX_VOXELS } from '../../utils/limits';
import { buildVolumeGeometry, orderSlices } from '../../utils/volumeGeometry';
import type { DicomHeaderFields } from '../dicom-import/dicomHeader';
import { validateInstance } from '../dicom-import/instanceValidation';
import { groupIntoSeries } from '../dicom-import/seriesGrouping';
import { decodeSliceToHu } from './pixelDecode';

/** One Part 10 file of the selected series, as retained by the import worker. */
export interface SourceInstance {
  entryIndex: number;
  fileName: string;
  header: DicomHeaderFields & { seriesInstanceUid: string };
  bytes: Uint8Array;
}

export type VolumeAssemblyResult = { ok: true; volume: CtVolume } | { ok: false; reason: string };

interface DecodableSlice extends DicomInstanceMetadata {
  bytes: Uint8Array;
  pixelDataOffset: number;
  pixelDataLength: number;
}

/**
 * Stage B/C (TRD §6): re-validates the series, orders slices by patient
 * geometry, then decodes every slice into one Float32 HU volume. Geometry is
 * validated before the volume buffer is allocated.
 */
export function assembleCtVolume(
  instances: readonly SourceInstance[],
  options: { id?: string; now?: () => Date } = {},
): VolumeAssemblyResult {
  if (instances.length === 0) return { ok: false, reason: 'The selected series has no instances.' };

  const [summary, ...others] = groupIntoSeries(
    instances.map(({ entryIndex, fileName, header }) => ({ entryIndex, fileName, header })),
  );
  if (others.length > 0) {
    return { ok: false, reason: 'Instances from more than one series cannot be combined.' };
  }
  if (!summary.eligible) {
    return { ok: false, reason: summary.rejectionReasons.join(' ') };
  }

  const slices: DecodableSlice[] = [];
  for (const instance of instances) {
    const validation = validateInstance(instance.header, instance.fileName);
    const { pixelDataOffset, pixelDataLength } = instance.header;
    if (!validation.ok || pixelDataOffset === undefined || pixelDataLength === undefined) {
      return { ok: false, reason: `${instance.fileName} cannot be decoded.` };
    }
    slices.push({
      ...validation.metadata,
      bytes: instance.bytes,
      pixelDataOffset,
      pixelDataLength,
    });
  }

  const reference = slices[0];
  const order = orderSlices(slices, reference.imageOrientationPatient);
  if (!order.ok) return { ok: false, reason: order.reason };

  const { rows, columns } = reference;
  const voxelCount = rows * columns * slices.length;
  if (voxelCount > MAX_VOXELS) {
    return {
      ok: false,
      reason: `The volume has ${voxelCount.toLocaleString('en-US')} voxels, which exceeds the V1 limit of ${MAX_VOXELS.toLocaleString('en-US')}.`,
    };
  }

  const geometry = buildVolumeGeometry({
    rows,
    columns,
    sliceCount: slices.length,
    pixelSpacingMm: reference.pixelSpacingMm,
    sliceSpacingMm: order.sliceSpacingMm,
    orientation: reference.imageOrientationPatient,
    normal: order.normal,
    originLpsMm: order.sorted[0].imagePositionPatientLps,
  });

  const huData = new Float32Array(voxelCount);
  const sliceSize = rows * columns;
  let minimumHu = Infinity;
  let maximumHu = -Infinity;
  for (let z = 0; z < order.sorted.length; z += 1) {
    const slice = order.sorted[z];
    try {
      const range = decodeSliceToHu(
        slice.bytes,
        slice.pixelDataOffset,
        slice.pixelDataLength,
        slice,
        { slope: slice.rescaleSlope, intercept: slice.rescaleIntercept },
        huData,
        z * sliceSize,
      );
      minimumHu = Math.min(minimumHu, range.minimumHu);
      maximumHu = Math.max(maximumHu, range.maximumHu);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown decoding error';
      return { ok: false, reason: `${slice.fileName}: ${detail}` };
    }
  }

  return {
    ok: true,
    volume: {
      id: options.id ?? crypto.randomUUID(),
      seriesInstanceUid: reference.seriesInstanceUid,
      geometry,
      huData,
      minimumHu,
      maximumHu,
      photometricInterpretation: reference.photometricInterpretation,
      createdAtIso: (options.now?.() ?? new Date()).toISOString(),
      sourceInstanceCount: slices.length,
    },
  };
}
