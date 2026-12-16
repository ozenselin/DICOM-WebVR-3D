import type { ImportStage, ImportResult, VolumeBuildResult } from '../types/import';
import type { ImportWorkerRequest, ImportWorkerResponse } from './messages';

export interface ImportWorkerCallbacks {
  onStage: (stage: ImportStage) => void;
}

export class StaleJobError extends Error {
  override name = 'StaleJobError';
}

export class WorkerFailureError extends Error {
  override name = 'WorkerFailureError';
}

/**
 * Main-thread wrapper around import.worker.ts. Each request gets a fresh job
 * ID; responses for any other job are ignored, and `dispose()` terminates the
 * worker and rejects pending work as stale (Clear Case, schema.md §8).
 */
export class ImportWorkerClient {
  private worker: Worker | null = null;
  private activeJobId: string | null = null;
  private rejectActive: ((error: Error) => void) | null = null;

  inspectZip(zipBuffer: ArrayBuffer, callbacks: ImportWorkerCallbacks): Promise<ImportResult> {
    return this.run<ImportResult>(
      (jobId) => ({ type: 'inspect-zip', jobId, zipBuffer }),
      [zipBuffer],
      callbacks,
      'inspect-zip-result',
    );
  }

  buildVolume(
    seriesInstanceUid: string,
    callbacks: ImportWorkerCallbacks,
  ): Promise<VolumeBuildResult> {
    return this.run<VolumeBuildResult>(
      (jobId) => ({ type: 'build-volume', jobId, seriesInstanceUid }),
      [],
      callbacks,
      'build-volume-result',
    );
  }

  dispose(): void {
    this.rejectActive?.(new StaleJobError('The job was cancelled.'));
    this.rejectActive = null;
    this.activeJobId = null;
    this.worker?.terminate();
    this.worker = null;
  }

  private ensureWorker(): Worker {
    this.worker ??= new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
    return this.worker;
  }

  private run<T>(
    makeRequest: (jobId: string) => ImportWorkerRequest,
    transfer: Transferable[],
    callbacks: ImportWorkerCallbacks,
    resultType: 'inspect-zip-result' | 'build-volume-result',
  ): Promise<T> {
    // A new request supersedes any pending one.
    this.rejectActive?.(new StaleJobError('The job was superseded.'));
    const worker = this.ensureWorker();
    const jobId = crypto.randomUUID();
    this.activeJobId = jobId;

    return new Promise<T>((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        if (this.activeJobId === jobId) {
          this.activeJobId = null;
          this.rejectActive = null;
        }
      };
      const onMessage = (event: MessageEvent<ImportWorkerResponse>) => {
        const message = event.data;
        if (message.jobId !== jobId || this.activeJobId !== jobId) return;
        if (message.type === 'import-progress') {
          callbacks.onStage(message.stage);
        } else if (message.type === 'worker-failure') {
          cleanup();
          reject(new WorkerFailureError(message.message));
        } else if (message.type === resultType) {
          cleanup();
          resolve(message.result as T);
        }
      };
      const onError = () => {
        cleanup();
        reject(
          new WorkerFailureError(
            'The import worker stopped unexpectedly. Clear the case and try again.',
          ),
        );
      };
      this.rejectActive = (error) => {
        cleanup();
        reject(error);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage(makeRequest(jobId), transfer);
    });
  }
}
