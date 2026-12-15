import type { PingRequest, PingResponse } from './messages';

export type WorkerSupportStatus = 'checking' | 'available' | 'unavailable';

const PING_TIMEOUT_MS = 5000;

/**
 * Starts the ping worker and resolves `available` when it answers with the
 * matching job ID. Resolves `unavailable` if workers are unsupported, fail to
 * load, or do not answer in time. The worker is always terminated.
 */
export function checkWorkerSupport(): Promise<Exclude<WorkerSupportStatus, 'checking'>> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve('unavailable');
  }

  return new Promise((resolve) => {
    const jobId = crypto.randomUUID();
    let worker: Worker;
    try {
      worker = new Worker(new URL('./ping.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve('unavailable');
      return;
    }

    const finish = (status: 'available' | 'unavailable') => {
      clearTimeout(timer);
      worker.terminate();
      resolve(status);
    };
    const timer = setTimeout(() => finish('unavailable'), PING_TIMEOUT_MS);

    worker.addEventListener('message', (event: MessageEvent<PingResponse>) => {
      if (event.data.type === 'pong' && event.data.jobId === jobId) {
        finish('available');
      }
    });
    worker.addEventListener('error', () => finish('unavailable'));

    const request: PingRequest = { type: 'ping', jobId };
    worker.postMessage(request);
  });
}
