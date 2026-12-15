/**
 * Infrastructure-only worker that proves module-worker bundling and typing (M0).
 * It will be joined by the DICOM import and surface workers in later milestones.
 */
import type { PingRequest } from './messages';
import { handlePing } from './pingHandler';

// The WebWorker lib types `self` as the generic WorkerGlobalScope; this file is
// always loaded as a dedicated worker, so narrow it once here.
const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.addEventListener('message', (event: MessageEvent<PingRequest>) => {
  scope.postMessage(handlePing(event.data));
});
