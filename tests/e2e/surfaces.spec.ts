import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/*
 * M3 acceptance in Chrome: Arteries and Bone presets generate distinct,
 * non-empty surfaces in the surface worker while the UI thread keeps
 * rendering frames. Uses the local primary phantom ZIP (never committed).
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');

declare global {
  interface Window {
    __longTasks?: number[];
  }
}

/** Records main-thread long tasks (> 50 ms) via the Long Tasks API. */
async function startLongTaskProbe(page: Page) {
  await page.evaluate(() => {
    const durations: number[] = [];
    window.__longTasks = durations;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) durations.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
}

const longestTask = (page: Page) => page.evaluate(() => Math.max(0, ...(window.__longTasks ?? [])));

const triangles = async (page: Page, presetId: string) =>
  Number((await page.getByTestId(`triangles-${presetId}`).innerText()).replace(/,/g, ''));

test('Arteries and Bone presets generate distinct surfaces without blocking the UI', async ({
  page,
  baseURL,
}) => {
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);
  test.setTimeout(90_000);
  const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:5173').origin;
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== appOrigin) external.push(request.url());
  });
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.getByTestId('zip-input').setInputFiles(primaryZip);
  await expect(page.getByTestId('slice-label')).toContainText('Slice 101 / 200', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('viewport-3d-status')).toContainText('No surfaces generated yet');

  // Arteries is the default preset.
  await expect(page.getByRole('radio', { name: 'Arteries' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await startLongTaskProbe(page);
  await page.getByRole('button', { name: 'Generate surface' }).click();
  await expect(page.getByTestId('surface-arteries')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('radio', { name: 'Bone' }).click();
  await page.getByRole('button', { name: 'Generate surface' }).click();
  // The slice viewer stays usable while the worker runs.
  await page.getByTestId('slice-slider').fill('40');
  await expect(page.getByTestId('slice-label')).toContainText('Slice 41 / 200');
  await expect(page.getByTestId('surface-bone')).toBeVisible({ timeout: 30_000 });

  const arteryTriangles = await triangles(page, 'arteries');
  const boneTriangles = await triangles(page, 'bone');
  expect(arteryTriangles).toBeGreaterThan(1000);
  expect(boneTriangles).toBeGreaterThan(5 * arteryTriangles);
  await expect(page.getByTestId('surface-bone')).toContainText('400 HU and above');
  await expect(page.getByTestId('surface-arteries')).toContainText('150 to 650 HU');
  // The 3D viewport no longer shows its empty state (rendering itself: viewer3d.spec.ts).
  await expect(page.getByTestId('viewport-3d-status')).toHaveCount(0);

  // No main-thread task approached the length of a generation (≈1 s each in the worker).
  expect(await longestTask(page)).toBeLessThan(200);
  // Self-check: the probe detects a deliberate 150 ms block in an ordinary page task
  // (the Long Tasks API ignores code run directly by page.evaluate).
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        setTimeout(() => {
          const end = performance.now() + 150;
          while (performance.now() < end) {
            /* busy wait */
          }
          done();
        }, 0),
      ),
  );
  await expect.poll(() => longestTask(page)).toBeGreaterThanOrEqual(140);

  // An empty band reports inline and keeps the existing surfaces.
  await page.getByRole('radio', { name: 'Custom' }).click();
  await page.getByLabel('Lower (HU)').fill('5000');
  await page.getByLabel('Upper (HU)').fill('6000');
  await page.getByRole('button', { name: 'Generate surface' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'No voxels remain' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId('surface-bone')).toBeVisible();

  await page.getByRole('button', { name: 'Clear case' }).click();
  await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(external).toEqual([]);
});
