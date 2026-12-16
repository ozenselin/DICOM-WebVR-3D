import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

/*
 * Runs the real import worker (fflate + dicom-parser bundled by Vite) in Chrome
 * against the local primary phantom ZIP. The ZIP is served to the page through
 * a test-only route on the app origin; it is never part of the app bundle.
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');
const FIXTURE_PATH = '/__test-fixtures__/primary.zip';

interface WorkerRun {
  stages: string[];
  final: {
    type: string;
    jobId: string;
    result?: {
      ok: boolean;
      value?: { dicomFileCount: number; series: { instanceCount: number; eligible: boolean }[] };
    };
  };
}

test('import worker inspects the primary synthetic ZIP in the browser', async ({ page }) => {
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);

  await page.route(`**${FIXTURE_PATH}`, (route) =>
    route.fulfill({ body: readFileSync(primaryZip), contentType: 'application/zip' }),
  );
  await page.goto('/');

  const run = await page.evaluate(async (fixturePath): Promise<WorkerRun> => {
    const zipBuffer = await (await fetch(fixturePath)).arrayBuffer();
    const worker = new Worker('/src/workers/import.worker.ts', { type: 'module' });
    return new Promise((resolvePromise, reject) => {
      const stages: string[] = [];
      worker.onmessage = (event: MessageEvent<WorkerRun['final'] & { stage?: string }>) => {
        if (event.data.type === 'import-progress' && event.data.stage) {
          stages.push(event.data.stage);
          return;
        }
        worker.terminate();
        resolvePromise({ stages, final: event.data });
      };
      worker.onerror = (event) => reject(new Error(event.message));
      worker.postMessage({ type: 'inspect-zip', jobId: 'e2e-primary', zipBuffer }, [zipBuffer]);
    });
  }, FIXTURE_PATH);

  expect(run.stages).toEqual(['extracting', 'parsing', 'validating']);
  expect(run.final.type).toBe('inspect-zip-result');
  expect(run.final.jobId).toBe('e2e-primary');
  expect(run.final.result?.ok).toBe(true);
  expect(run.final.result?.value?.dicomFileCount).toBe(200);
  expect(run.final.result?.value?.series).toEqual([
    expect.objectContaining({ instanceCount: 200, eligible: true }),
  ]);
});
