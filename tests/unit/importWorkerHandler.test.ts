import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createImportSession } from '../../src/workers/importWorkerHandler';
import type { ImportWorkerResponse } from '../../src/workers/messages';
import { buildSyntheticSeries } from '../fixtures/syntheticDicom';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function zipOf(files: Record<string, Uint8Array>): ArrayBuffer {
  return toArrayBuffer(zipSync(files));
}

interface Posted {
  message: ImportWorkerResponse;
  transfer?: Transferable[];
}

function recorder() {
  const posted: Posted[] = [];
  return {
    posted,
    post: (message: ImportWorkerResponse, transfer?: Transferable[]) =>
      posted.push({ message, transfer }),
  };
}

describe('createImportSession', () => {
  it('inspect-zip posts stage progress then the result, all tagged with the job ID', () => {
    const session = createImportSession();
    const { posted, post } = recorder();
    session.handle(
      { type: 'inspect-zip', jobId: 'job-7', zipBuffer: zipOf(buildSyntheticSeries(3)) },
      post,
    );

    expect(posted.map((p) => p.message.type)).toEqual([
      'import-progress',
      'import-progress',
      'import-progress',
      'inspect-zip-result',
    ]);
    expect(posted.every((p) => p.message.jobId === 'job-7')).toBe(true);
    const last = posted.at(-1)?.message;
    expect(last?.type === 'inspect-zip-result' && last.result.ok).toBe(true);
  });

  it('build-volume uses the retained instances, transfers the HU buffer, then releases them', () => {
    const session = createImportSession();
    const inspect = recorder();
    session.handle(
      {
        type: 'inspect-zip',
        jobId: 'a',
        zipBuffer: zipOf(buildSyntheticSeries(3, { pixelValues: [1100] })),
      },
      inspect.post,
    );

    const build = recorder();
    session.handle(
      { type: 'build-volume', jobId: 'b', seriesInstanceUid: '2.25.1001' },
      build.post,
    );
    expect(build.posted.map((p) => p.message.type)).toEqual([
      'import-progress',
      'build-volume-result',
    ]);
    const result = build.posted[1];
    expect(result.message.type).toBe('build-volume-result');
    if (result.message.type !== 'build-volume-result' || !result.message.result.ok) {
      throw new Error('expected a volume');
    }
    const { volume } = result.message.result;
    expect(volume.geometry.dimensions).toEqual([3, 4, 3]);
    expect(volume.huData[0]).toBe(76);
    expect(result.transfer).toEqual([volume.huData.buffer]);

    const again = recorder();
    session.handle(
      { type: 'build-volume', jobId: 'c', seriesInstanceUid: '2.25.1001' },
      again.post,
    );
    const message = again.posted[0].message;
    expect(
      message.type === 'build-volume-result' && !message.result.ok && message.result.error.code,
    ).toBe('volume-assembly-failed');
  });

  it('build-volume for an unknown series returns volume-assembly-failed', () => {
    const session = createImportSession();
    const { posted, post } = recorder();
    session.handle({ type: 'build-volume', jobId: 'x', seriesInstanceUid: '2.25.404' }, post);
    expect(posted).toHaveLength(1);
    const message = posted[0].message;
    expect(message.type).toBe('build-volume-result');
    expect(message.type === 'build-volume-result' && !message.result.ok).toBe(true);
  });

  it('build-volume reports geometry failures as a friendly error', () => {
    const session = createImportSession();
    // Slices 0, 1 and 3 mm: irregular spacing passes inspection but fails assembly.
    const files = buildSyntheticSeries(3, {}, 1, (i) => ({
      imagePositionPatient: [0, 0, i === 2 ? 3 : i],
    }));
    session.handle({ type: 'inspect-zip', jobId: 'a', zipBuffer: zipOf(files) }, () => undefined);
    const { posted, post } = recorder();
    session.handle({ type: 'build-volume', jobId: 'b', seriesInstanceUid: '2.25.1001' }, post);
    const message = posted.at(-1)?.message;
    if (message?.type !== 'build-volume-result' || message.result.ok)
      throw new Error('expected failure');
    expect(message.result.error.message).toMatch(/irregular/);
  });

  it('turns an unexpected exception into a worker-failure message', () => {
    const session = createImportSession();
    const posted: ImportWorkerResponse[] = [];
    let calls = 0;
    session.handle(
      { type: 'inspect-zip', jobId: 'job-8', zipBuffer: zipOf(buildSyntheticSeries(2)) },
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
          'An unexpected error occurred while processing the ZIP. Clear the case and try again.',
      },
    ]);
  });
});
