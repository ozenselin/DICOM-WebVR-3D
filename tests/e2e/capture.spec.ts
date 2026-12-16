import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { zipSync } from 'fflate';
import { buildSyntheticSeries } from '../fixtures/syntheticDicom';

/*
 * M8 presentation capture (T-034). Opt-in: CAPTURE=1 (`npm run capture:demo`).
 * Walks the demo script (docs/presentation/demo-script.md) against the
 * production build at presentation pace and writes:
 *   - docs/presentation/screenshots/*.png  (slide images and backup slides)
 *   - presentation-capture/demo-backup.webm (backup video; git-ignored)
 *   - presentation-capture/timings.json     (per-step timings of this run)
 * Only synthetic data is shown: the CC0 phantom and generated test series.
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');
const shots = resolve('docs/presentation/screenshots');
const outDir = resolve('presentation-capture');
/** Pause after each step so the video can be narrated; 0 for a quick capture. */
const PACE_MS = Number(process.env.CAPTURE_PACE_MS ?? 1500);

test('capture demo screenshots, backup video and step timings', async ({ browser, baseURL }) => {
  test.skip(!process.env.CAPTURE, 'Opt-in capture: set CAPTURE=1');
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);
  test.setTimeout(300_000);
  mkdirSync(shots, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: outDir, size: { width: 1440, height: 900 } },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const timings: { step: string; ms: number }[] = [];
  const started = Date.now();
  const step = async (name: string, action: () => Promise<void>) => {
    const t0 = Date.now();
    await action();
    timings.push({ step: name, ms: Date.now() - t0 });
    await page.waitForTimeout(PACE_MS);
  };
  const shot = (name: string) => page.screenshot({ path: resolve(shots, `${name}.png`) });

  await step('1. Welcome and academic notice', async () => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeVisible();
    await shot('01-welcome');
  });

  await step('2. Import primary ZIP', async () => {
    await page.getByTestId('zip-input').setInputFiles(primaryZip);
    await expect(page.getByTestId('viewport-3d-canvas')).toBeVisible({ timeout: 30_000 });
  });

  await step('3. Scroll axial slices', async () => {
    await page.getByTestId('axial-canvas').hover();
    for (let i = 0; i < 6; i += 1) {
      await page.mouse.wheel(0, 100);
      await page.waitForTimeout(120);
    }
    await shot('02-imported-workbench');
  });

  const generate = async (preset: 'Arteries' | 'Bone') => {
    await page.getByRole('radio', { name: preset }).click();
    await page.getByRole('button', { name: /^(Generate|Regenerate) surface$/ }).click();
    await expect(page.getByTestId(`surface-${preset.toLowerCase()}`)).toBeVisible({
      timeout: 30_000,
    });
  };
  await step('4a. Generate arterial surface', async () => {
    await generate('Arteries');
    await shot('03-arteries');
  });
  await step('4b. Generate bone surface', async () => {
    await generate('Bone');
    await shot('04-arteries-and-bone');
  });

  const canvas = page.getByTestId('viewport-3d-canvas');
  const drag = async (dx: number, dy: number) => {
    const box = await canvas.boundingBox();
    if (!box) throw new Error('3D canvas has no box');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, {
      steps: 20,
    });
    await page.mouse.up();
  };
  await step('5. Rotate, hide/show, clipping', async () => {
    await drag(160, 30);
    await page.getByLabel('Show Bone in 3D').uncheck();
    await page.waitForTimeout(500);
    await page.getByLabel('Show Bone in 3D').check();
    await page.getByLabel('Visual clipping plane').check();
    await page.getByLabel('Clipping offset (mm)').focus();
    for (let i = 0; i < 15; i += 1) await page.keyboard.press('ArrowLeft');
    await shot('05-clipping-cutaway');
  });

  await step('6. Two landmarks and distance', async () => {
    // Arteries only, uncut, so the markers and the distance line read clearly.
    await page.getByLabel('Visual clipping plane').uncheck();
    await page.getByLabel('Show Bone in 3D').uncheck();
    await page.getByRole('button', { name: 'Reset view' }).click();
    const axial = page.getByTestId('axial-canvas');
    const place = async (fx: number, fy: number) => {
      const box = await axial.boundingBox();
      if (!box) throw new Error('axial canvas has no box');
      await axial.click({ position: { x: box.width * fx, y: box.height * fy } });
    };
    await page.getByRole('button', { name: 'Add landmark' }).click();
    await page.getByTestId('slice-slider').fill('120');
    await place(0.42, 0.48);
    await page.getByTestId('slice-slider').fill('150');
    await place(0.6, 0.52);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('landmark-distance-mm')).toBeVisible();
    await page.waitForTimeout(400); // let the 150 ms button transition settle
    await shot('06-landmarks-distance');
  });

  await step('7. Export PNG and STL', async () => {
    const png = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export PNG' }).click();
    await (await png).saveAs(resolve(shots, '07-exported-view.png'));
    const stl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Arteries surface as STL' }).click();
    await stl; // not kept: the STL is reproducible and large
  });

  await step('8. Clear case', async () => {
    await page.getByRole('button', { name: 'Clear case' }).click();
    await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeVisible();
  });
  const totalMs = Date.now() - started;

  // Backup slide for the robustness section: a synthetic MR series is rejected.
  await page.getByTestId('zip-input').setInputFiles({
    name: 'synthetic-mr.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(buildSyntheticSeries(4, { modality: 'MR' }))),
  });
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 20_000 });
  await shot('08-import-error');

  const video = page.video();
  await context.close();
  if (video) renameSync(await video.path(), resolve(outDir, 'demo-backup.webm'));
  writeFileSync(
    resolve(outDir, 'timings.json'),
    JSON.stringify({ paceMs: PACE_MS, totalMs, timings }, null, 2),
  );
});
