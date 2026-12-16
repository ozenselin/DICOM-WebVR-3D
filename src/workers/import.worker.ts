/**
 * DICOM import worker: ZIP extraction, Part 10 detection, header parsing,
 * series grouping and volume assembly run here so the UI thread stays
 * responsive (TRD §6).
 */
import { createImportSession } from './importWorkerHandler';
import type { ImportWorkerRequest } from './messages';

// The WebWorker lib types `self` as the generic WorkerGlobalScope; this file is
// always loaded as a dedicated worker, so narrow it once here.
const scope = self as unknown as DedicatedWorkerGlobalScope;
const session = createImportSession();

scope.addEventListener('message', (event: MessageEvent<ImportWorkerRequest>) => {
  session.handle(event.data, (message, transfer = []) => scope.postMessage(message, transfer));
});
