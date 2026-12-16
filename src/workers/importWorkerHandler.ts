import { inspectDicomZip } from '../features/dicom-import/importPipeline';
import type { ImportWorkerRequest, ImportWorkerResponse } from './messages';

/**
 * Pure request handler behind import.worker.ts. `post` sends a message back to
 * the main thread. Unexpected exceptions become a `worker-failure` message so
 * the UI never waits forever; nothing from the files is logged.
 */
export function handleImportRequest(
  request: ImportWorkerRequest,
  post: (message: ImportWorkerResponse) => void,
): void {
  const { jobId } = request;
  try {
    const result = inspectDicomZip(new Uint8Array(request.zipBuffer), {
      onStage: (stage) => post({ type: 'import-progress', jobId, stage }),
    });
    post({ type: 'inspect-zip-result', jobId, result });
  } catch {
    post({
      type: 'worker-failure',
      jobId,
      message: 'An unexpected error occurred while reading the ZIP. Clear the case and try again.',
    });
  }
}
