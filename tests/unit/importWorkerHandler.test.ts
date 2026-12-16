import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { handleImportRequest } from '../../src/workers/importWorkerHandler';
import type { ImportWorkerResponse } from '../../src/workers/messages';
import { buildSyntheticSeries } from '../fixtures/syntheticDicom';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('handleImportRequest', () => {
  it('posts stage progress then the result, all tagged with the request job ID', () => {
    const posted: ImportWorkerResponse[] = [];
    handleImportRequest(
      {
        type: 'inspect-zip',
        jobId: 'job-7',
        zipBuffer: toArrayBuffer(zipSync(buildSyntheticSeries(3))),
      },
      (message) => posted.push(message),
    );

    expect(posted.map((m) => m.type)).toEqual([
      'import-progress',
      'import-progress',
      'import-progress',
      'inspect-zip-result',
    ]);
    expect(posted.every((m) => m.jobId === 'job-7')).toBe(true);
    const last = posted.at(-1);
    expect(last?.type === 'inspect-zip-result' && last.result.ok).toBe(true);
  });

  it('turns an unexpected exception into a worker-failure message', () => {
    const posted: ImportWorkerResponse[] = [];
    let calls = 0;
    handleImportRequest(
      {
        type: 'inspect-zip',
        jobId: 'job-8',
        zipBuffer: toArrayBuffer(zipSync(buildSyntheticSeries(2))),
      },
      (message) => {
        calls += 1;
        if (calls === 1) throw new Error('simulated postMessage failure');
        posted.push(message);
      },
    );
    expect(posted).toEqual([
      {
        type: 'worker-failure',
        jobId: 'job-8',
        message:
          'An unexpected error occurred while reading the ZIP. Clear the case and try again.',
      },
    ]);
  });
});
