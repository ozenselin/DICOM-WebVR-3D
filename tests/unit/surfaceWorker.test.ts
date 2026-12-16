// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SurfaceRequestParams } from '../../src/features/surface-extraction/surfaceParams';
import { StaleJobError } from '../../src/workers/importWorkerClient';
import type { SurfaceWorkerRequest, SurfaceWorkerResponse } from '../../src/workers/messages';
import { SurfaceWorkerClient } from '../../src/workers/surfaceWorkerClient';
import { createSurfaceSession } from '../../src/workers/surfaceWorkerHandler';
import { axialGeometry, sphereVolume } from '../fixtures/syntheticVolume';

const params: SurfaceRequestParams = {
  presetId: 'arteries',
  label: 'Arteries',
  colorHex: '#df788a',
  minimumHu: 250,
  maximumHu: 550,
  excludeBone: false,
  tubularOnly: false,
  requireDenseBone: false,
  minimumComponentVoxels: 0,
};
const volume = { id: 'vol-1', geometry: axialGeometry([12, 12, 12]), huData: sphereVolume(12, 4) };

describe('createSurfaceSession', () => {
  it('extracts from the retained volume and transfers the mesh buffers', () => {
    const session = createSurfaceSession();
    const posted: { message: SurfaceWorkerResponse; transfer?: Transferable[] }[] = [];
    const post = (message: SurfaceWorkerResponse, transfer?: Transferable[]) =>
      posted.push({ message, transfer });
    session.handle(
      {
        type: 'set-volume',
        jobId: 's',
        volumeId: 'vol-1',
        geometry: volume.geometry,
        huData: volume.huData,
      },
      post,
    );
    expect(posted).toEqual([]);

    session.handle({ type: 'extract-surface', jobId: 'j1', volumeId: 'vol-1', params }, post);
    expect(posted.map((p) => p.message.type)).toEqual([
      'surface-progress',
      'surface-progress',
      'surface-progress',
      'surface-progress',
      'extract-surface-result',
    ]);
    const last = posted.at(-1);
    if (last?.message.type !== 'extract-surface-result' || !last.message.result.ok)
      throw new Error('expected mesh');
    const { mesh } = last.message.result;
    expect(last.transfer).toEqual([
      mesh.positions.buffer,
      mesh.indices.buffer,
      mesh.normals.buffer,
    ]);
    expect(posted.every((p) => p.message.jobId === 'j1')).toBe(true);
  });

  it('fails cleanly when the volume id does not match', () => {
    const session = createSurfaceSession();
    const posted: SurfaceWorkerResponse[] = [];
    session.handle({ type: 'extract-surface', jobId: 'j', volumeId: 'other', params }, (m) =>
      posted.push(m),
    );
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({
      type: 'extract-surface-result',
      result: { ok: false, kind: 'failed' },
    });
  });

  it('turns exceptions into worker-failure', () => {
    const session = createSurfaceSession();
    session.handle(
      {
        type: 'set-volume',
        jobId: 's',
        volumeId: 'bad',
        geometry: axialGeometry([2, 2, 2]),
        huData: new Float32Array(3),
      },
      () => undefined,
    );
    const posted: SurfaceWorkerResponse[] = [];
    session.handle({ type: 'extract-surface', jobId: 'j', volumeId: 'bad', params }, (m) => {
      if (m.type === 'surface-progress') return;
      posted.push(m);
    });
    expect(posted).toEqual([expect.objectContaining({ type: 'worker-failure', jobId: 'j' })]);
  });
});

/** In-process fake Worker: routes messages through a real session on a microtask. */
class FakeWorker {
  static created: FakeWorker[] = [];
  terminated = false;
  received: SurfaceWorkerRequest[] = [];
  private listeners = new Map<string, Set<(event: MessageEvent) => void>>();
  private session = createSurfaceSession();
  private readonly hold: boolean;
  constructor(hold = false) {
    this.hold = hold;
    FakeWorker.created.push(this);
  }
  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(listener);
  }
  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.get(type)?.delete(listener);
  }
  postMessage(request: SurfaceWorkerRequest) {
    this.received.push(request);
    if (this.hold) return; // never answers: simulates a long Marching Cubes run
    queueMicrotask(() => {
      if (this.terminated) return;
      this.session.handle(request, (message) => {
        for (const listener of this.listeners.get('message') ?? []) {
          listener({ data: message } as MessageEvent);
        }
      });
    });
  }
  terminate() {
    this.terminated = true;
  }
}

describe('SurfaceWorkerClient', () => {
  it('sends the volume once per volume id and resolves results', async () => {
    FakeWorker.created = [];
    const client = new SurfaceWorkerClient(() => new FakeWorker() as unknown as Worker);
    const stages: string[] = [];
    const first = await client.extract(volume, params, { onStage: (s) => stages.push(s) });
    const second = await client.extract(
      volume,
      { ...params, presetId: 'bone', minimumHu: 300, maximumHu: Infinity },
      { onStage: () => undefined },
    );
    expect(first.ok && second.ok).toBe(true);
    expect(stages).toHaveLength(4);
    const [worker] = FakeWorker.created;
    expect(FakeWorker.created).toHaveLength(1);
    expect(worker.received.map((r) => r.type)).toEqual([
      'set-volume',
      'extract-surface',
      'extract-surface',
    ]);
  });

  it('a superseding request terminates the running worker and rejects the old job as stale', async () => {
    FakeWorker.created = [];
    let hold = true;
    const client = new SurfaceWorkerClient(() => new FakeWorker(hold) as unknown as Worker);
    const stale = client.extract(volume, params, { onStage: () => undefined });
    hold = false;
    const fresh = client.extract(volume, params, { onStage: () => undefined });
    await expect(stale).rejects.toBeInstanceOf(StaleJobError);
    expect((await fresh).ok).toBe(true);
    expect(FakeWorker.created).toHaveLength(2);
    expect(FakeWorker.created[0].terminated).toBe(true);
    // The fresh worker receives its own copy of the volume.
    expect(FakeWorker.created[1].received[0].type).toBe('set-volume');
  });

  it('cancel() and dispose() stop the job and terminate the worker', async () => {
    FakeWorker.created = [];
    const client = new SurfaceWorkerClient(() => new FakeWorker(true) as unknown as Worker);
    const job = client.extract(volume, params, { onStage: () => undefined });
    client.cancel();
    await expect(job).rejects.toBeInstanceOf(StaleJobError);
    expect(FakeWorker.created[0].terminated).toBe(true);
    client.dispose();
  });
});
