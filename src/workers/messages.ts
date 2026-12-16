/**
 * Typed worker message contracts.
 *
 * Every request and response carries a `jobId` so the main thread can ignore
 * stale results after Clear Case or a superseding request (schema.md §6).
 * Messages are discriminated unions on `type`.
 */
import type {
  SurfaceExtractionResult,
  SurfaceRequestParams,
  SurfaceStage,
} from '../features/surface-extraction/surfaceParams';
import type { ImportResult, ImportStage, VolumeBuildResult } from '../types/import';
import type { VolumeGeometry } from '../types/volume';

export interface PingRequest {
  type: 'ping';
  jobId: string;
}

export interface PingResponse {
  type: 'pong';
  jobId: string;
}

/** Main thread → import worker. `zipBuffer` should be transferred, not copied. */
export interface InspectZipRequest {
  type: 'inspect-zip';
  jobId: string;
  zipBuffer: ArrayBuffer;
}

/**
 * Main thread → import worker: build the CT volume for one eligible series
 * from the most recent inspection. The HU buffer is transferred back.
 */
export interface BuildVolumeRequest {
  type: 'build-volume';
  jobId: string;
  seriesInstanceUid: string;
}

export type ImportWorkerRequest = InspectZipRequest | BuildVolumeRequest;

export interface ImportProgressMessage {
  type: 'import-progress';
  jobId: string;
  stage: ImportStage;
}

export interface InspectZipResultMessage {
  type: 'inspect-zip-result';
  jobId: string;
  result: ImportResult;
}

export interface BuildVolumeResultMessage {
  type: 'build-volume-result';
  jobId: string;
  result: VolumeBuildResult;
}

/** An unexpected failure inside the worker (not a validation result). */
export interface WorkerFailureMessage {
  type: 'worker-failure';
  jobId: string;
  message: string;
}

export type ImportWorkerResponse =
  ImportProgressMessage | InspectZipResultMessage | BuildVolumeResultMessage | WorkerFailureMessage;

/**
 * Main thread → surface worker: the volume to threshold. `huData` is copied
 * (structured clone) so the main thread keeps its own copy for the 2D viewer.
 */
export interface SetVolumeRequest {
  type: 'set-volume';
  jobId: string;
  volumeId: string;
  geometry: VolumeGeometry;
  huData: Float32Array;
}

/** Main thread → surface worker: extract one surface from the current volume. */
export interface ExtractSurfaceRequest {
  type: 'extract-surface';
  jobId: string;
  volumeId: string;
  params: SurfaceRequestParams;
}

export type SurfaceWorkerRequest = SetVolumeRequest | ExtractSurfaceRequest;

export interface SurfaceProgressMessage {
  type: 'surface-progress';
  jobId: string;
  stage: SurfaceStage;
}

/** Mesh positions, indices and normals buffers are transferred. */
export interface ExtractSurfaceResultMessage {
  type: 'extract-surface-result';
  jobId: string;
  result: SurfaceExtractionResult;
}

export type SurfaceWorkerResponse =
  SurfaceProgressMessage | ExtractSurfaceResultMessage | WorkerFailureMessage;
