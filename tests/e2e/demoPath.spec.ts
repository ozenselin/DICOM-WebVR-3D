import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/*
 * T-032: the complete local demo script (implementation-plan.md §7) in one run,
 * from the primary ZIP to Clear Case, using only visible UI (no debug hook), so
 * it runs against both the dev server and the production build. Any request to
 * a non-local origin is aborted and fails the test.
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');
/** implementation-plan.md §6: first usable surface within 12 s on the reference machine. */
const FIRST_SURFACE_TARGET_MS = 12_000;

async function generate(page: Page, preset: 'Arteries' | 'Bone') {
  await page.getByRole('radio', { name: preset }).click();
  const started = Date.now();
  await page.getByRole('button', { name: /^(Generate|Regenerate) surface$/ }).click();
  await expect(page.getByTestId(`surface-${preset.toLowerCase()}`)).toBeVisible({
    timeout: 30_000,
  });
  return Date.now() - started;
}

async function clickSlice(page: Page, fx: number, fy: number) {
  const canvas = page.getByTestId('axial-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('axial canvas has no box');
  await canvas.click({ position: { x: box.width * fx, y: box.height * fy } });
}

test('the full local demo path completes from a local ZIP without network access', async ({
  page,
  baseURL,
}) => {
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);
  test.setTimeout(180_000);
  const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:5173').origin;
  const blocked: string[] = [];
  await page.route(
    (url) => url.protocol.startsWith('http') && url.origin !== appOrigin,
    async (route) => {
      blocked.push(route.request().url());
      await route.abort();
    },
  );
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`HTTP ${response.status()} ${response.url()}`);
  });

  // 1–2. Open the app; the academic notice is visible.
  await page.goto('/');
  await expect(page.getByRole('contentinfo')).toContainText('Not for clinical use');

  // 3–4. Drop the primary ZIP; metadata and synthetic alias appear.
  const importStarted = Date.now();
  await page.getByTestId('zip-input').setInputFiles(primaryZip);
  await expect(page.getByTestId('axial-canvas')).toBeVisible({ timeout: 30_000 });
  const importMs = Date.now() - importStarted;
  await expect(page.getByTestId('scan-summary')).toHaveText('CT · 200 slices · 192 × 232 px');
  await expect(page.getByTestId('case-alias')).toHaveText('Synthetic Case A');
  await expect(page.getByTestId('volume-facts')).toContainText('0.90 × 0.90 × 1.00 mm');

  // 5. Scroll the axial slice.
  await page.getByTestId('axial-canvas').hover();
  await page.mouse.wheel(0, 300);
  await expect(page.getByTestId('slice-label')).not.toHaveText(/Slice 101 \//);

  // 6–7. Arterial and bone surfaces.
  const arteriesMs = await generate(page, 'Arteries');
  expect(arteriesMs).toBeLessThan(FIRST_SURFACE_TARGET_MS);
  const boneMs = await generate(page, 'Bone');

  // 8. Rotate, hide one structure, clipping.
  const canvas3d = page.getByTestId('viewport-3d-canvas');
  const box = await canvas3d.boundingBox();
  if (!box) throw new Error('3D canvas has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  await page.getByLabel('Show Bone in 3D').uncheck();
  await page.getByLabel('Visual clipping plane').check();
  await page.getByLabel('Clipping offset (mm)').focus();
  for (let i = 0; i < 10; i += 1) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('clipping-offset')).not.toHaveText('0 mm');

  // 9. Two landmarks give a millimetre distance.
  await page.getByRole('button', { name: 'Add landmark' }).click();
  await clickSlice(page, 0.35, 0.45);
  await page.getByTestId('slice-slider').fill('130');
  await clickSlice(page, 0.65, 0.55);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('landmark-item')).toHaveCount(2);
  await expect(page.getByTestId('landmark-distance-mm')).toHaveText(/^\d+\.\d mm$/);

  // 10. Exports, then Clear Case.
  const png = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PNG' }).click();
  expect((await png).suggestedFilename()).toMatch(/\.png$/);
  const stl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Arteries surface as STL' }).click();
  expect((await stl).suggestedFilename()).toMatch(/\.stl$/);

  await page.getByRole('button', { name: 'Clear case' }).click();
  await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);

  test.info().annotations.push({
    type: 'timings',
    description: JSON.stringify({ importMs, arteriesMs, boneMs }),
  });
  expect(problems).toEqual([]);
  expect(blocked).toEqual([]);
});
