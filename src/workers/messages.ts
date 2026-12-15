/**
 * Typed worker message contracts.
 *
 * Every request and response carries a `jobId` so the main thread can ignore
 * stale results after Clear Case or a superseding request (schema.md §6).
 * Messages are discriminated unions on `type`.
 */

export interface PingRequest {
  type: 'ping';
  jobId: string;
}

export interface PingResponse {
  type: 'pong';
  jobId: string;
}
