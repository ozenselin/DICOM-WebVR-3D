import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type CDPSession, type Page } from '@playwright/test';

/*
 * M7 cleanup verification (T-030): repeated import → generate → Clear Case
 * cycles must not accumulate main-thread heap, workers or WebGL canvases.
 * A leaked HU volume alone (≈ 35.6 MB for the primary phantom) or a leaked Bone
 * mesh (≈ 25 MB) would exceed the growth budget below. Heap is measured with the
 * Chrome DevTools Protocol (JS heap plus ArrayBuffer backing stores) after a
 * forced garbage collection.
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');
const CYCLES = 5;
const MB = 1024 * 1024;

async function heapAfterGc(cdp: CDPSession): Promise<number> {
  for (let i = 0; i < 3; i += 1) await cdp.send('HeapProfiler.collectGarbage');
  // usedSize is the JS heap; ArrayBuffer contents (HU volume, mesh buffers) are
  // counted separately in backingStorageSize.
  const usage = (await cdp.send('Runtime.getHeapUsage')) as {
    usedSize: number;
    backingStorageSize?: number;
  };
  if (usage.backingStorageSize === undefined) throw new Error('backingStorageSize unavailable');
  return usage.usedSize + usage.backingStorageSize;
}

async function generate(page: Page, preset: 'Arteries' | 'Bone') {
  await page.getByRole('radio', { name: preset }).click();
  await page.getByRole('button', { name: /^(Generate|Regenerate) surface$/ }).click();
  await expect(page.getByTestId(`surface-${preset.toLowerCase()}`)).toBeVisible({
    timeout: 30_000,
  });
}

test('repeated import/clear cycles release heap, workers and the WebGL canvas', async ({
  page,
  baseURL,
}) => {
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);
  test.setTimeout(300_000);
  const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:5173').origin;
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== appOrigin) problems.push(request.url());
  });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await page.goto('/');
  await expect.poll(() => page.workers().length).toBe(0); // the support probe worker is gone
  const baseline = await heapAfterGc(cdp);

  const afterClear: number[] = [];
  let loaded = 0;
  for (let cycle = 0; cycle < CYCLES; cycle += 1) {
    await page.getByTestId('zip-input').setInputFiles(primaryZip);
    await expect(page.getByTestId('viewport-3d-canvas')).toBeVisible({ timeout: 30_000 });
    await generate(page, 'Arteries');
    await generate(page, 'Bone');
    if (cycle === 0) loaded = await heapAfterGc(cdp);

    await page.getByRole('button', { name: 'Clear case' }).click();
    await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect.poll(() => page.workers().length).toBe(0);
    afterClear.push(await heapAfterGc(cdp));
  }

  const report = {
    baselineMb: +(baseline / MB).toFixed(1),
    loadedWithBothSurfacesMb: +(loaded / MB).toFixed(1),
    afterEachClearMb: afterClear.map((b) => +(b / MB).toFixed(1)),
  };
  test.info().annotations.push({ type: 'heap', description: JSON.stringify(report) });

  // The loaded state really holds the volume and meshes (sanity check of the method).
  expect(loaded - baseline).toBeGreaterThan(30 * MB);
  // Clearing returns close to the baseline, and cycles do not accumulate.
  expect(Math.max(...afterClear) - baseline).toBeLessThan(15 * MB);
  expect(afterClear[afterClear.length - 1] - afterClear[0]).toBeLessThan(5 * MB);
  expect(problems).toEqual([]);
});
