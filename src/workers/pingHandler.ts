import type { PingRequest, PingResponse } from './messages';

/**
 * Pure handler behind ping.worker.ts. Worker entry files stay thin shells over
 * pure functions like this so the logic can be unit-tested without a Worker.
 */
export function handlePing(request: PingRequest): PingResponse {
  return { type: 'pong', jobId: request.jobId };
}
