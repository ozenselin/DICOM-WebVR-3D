/**
 * DICOM import worker: ZIP extraction, Part 10 detection, header parsing and
 * series grouping run here so the UI thread stays responsive (TRD §6).
 */
import { handleImportRequest } from './importWorkerHandler';
import type { ImportWorkerRequest } from './messages';

// The WebWorker lib types `self` as the generic WorkerGlobalScope; this file is
// always loaded as a dedicated worker, so narrow it once here.
const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.addEventListener('message', (event: MessageEvent<ImportWorkerRequest>) => {
  handleImportRequest(event.data, (message) => scope.postMessage(message));
});
