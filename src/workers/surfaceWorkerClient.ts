import type {
  SurfaceExtractionResult,
  SurfaceRequestParams,
  SurfaceStage,
  SurfaceVolumeInput,
} from '../features/surface-extraction/surfaceParams';
import { StaleJobError, WorkerFailureError } from './importWorkerClient';
import type { SurfaceWorkerRequest, SurfaceWorkerResponse } from './messages';

export interface SurfaceWorkerCallbacks {
  onStage: (stage: SurfaceStage) => void;
}

export type WorkerFactory = () => Worker;

const defaultFactory: WorkerFactory = () =>
  new Worker(new URL('./surface.worker.ts', import.meta.url), { type: 'module' });

/**
 * Main-thread wrapper around surface.worker.ts.
 *
 * Marching Cubes is synchronous inside the worker and cannot be interrupted,
 * so cancelling (a superseding request, `cancel()` or `dispose()`) terminates
 * the worker: the old job really stops and its result can never arrive. The
 * next request starts a fresh worker and re-sends a copy of the volume.
 */
export class SurfaceWorkerClient {
  private worker: Worker | null = null;
  private loadedVolumeId: string | null = null;
  private rejectActive: ((error: Error) => void) | null = null;

  private readonly createWorker: WorkerFactory;

  constructor(createWorker: WorkerFactory = defaultFactory) {
    this.createWorker = createWorker;
  }

  extract(
    volume: SurfaceVolumeInput,
    params: SurfaceRequestParams,
    callbacks: SurfaceWorkerCallbacks,
  ): Promise<SurfaceExtractionResult> {
    if (this.rejectActive) this.cancel('The surface request was superseded.');
    const worker = (this.worker ??= this.createWorker());

    if (this.loadedVolumeId !== volume.id) {
      const setVolume: SurfaceWorkerRequest = {
        type: 'set-volume',
        jobId: crypto.randomUUID(),
        volumeId: volume.id,
        geometry: volume.geometry,
        huData: volume.huData, // copied, not transferred
      };
      worker.postMessage(setVolume);
      this.loadedVolumeId = volume.id;
    }

    const jobId = crypto.randomUUID();
    return new Promise<SurfaceExtractionResult>((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        this.rejectActive = null;
      };
      const onMessage = (event: MessageEvent<SurfaceWorkerResponse>) => {
        const message = event.data;
        if (message.jobId !== jobId) return;
        if (message.type === 'surface-progress') {
          callbacks.onStage(message.stage);
        } else if (message.type === 'worker-failure') {
          cleanup();
          reject(new WorkerFailureError(message.message));
        } else {
          cleanup();
          resolve(message.result);
        }
      };
      const onError = () => {
        cleanup();
        this.terminate();
        reject(
          new WorkerFailureError(
            'The surface worker stopped unexpectedly (possibly out of memory). Try a narrower HU range or clear the case.',
          ),
        );
      };
      this.rejectActive = (error) => {
        cleanup();
        reject(error);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      const request: SurfaceWorkerRequest = {
        type: 'extract-surface',
        jobId,
        volumeId: volume.id,
        params,
      };
      worker.postMessage(request);
    });
  }

  /** Stops the running job (if any) by terminating the worker. */
  cancel(reason = 'The surface request was cancelled.'): void {
    this.rejectActive?.(new StaleJobError(reason));
    this.rejectActive = null;
    this.terminate();
  }

  dispose(): void {
    this.cancel('The case was cleared.');
  }

  private terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.loadedVolumeId = null;
  }
}
