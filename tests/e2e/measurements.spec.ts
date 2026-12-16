import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/*
 * M5 acceptance in Chrome: the visual clipping plane cuts the surfaces, landmarks
 * placed on the axial slice appear in the list and in 3D, and the manual distance
 * is computed in LPS mm and does not change when the 3D camera moves.
 * Reads pixels/stats through the development-only hook (window.__dicomWebvrScene,
 * typed in viewer3d.spec.ts).
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');

const sample = (page: Page) =>
  page.evaluate(() => {
    const hook = window.__dicomWebvrScene;
    if (!hook) throw new Error('scene debug hook missing');
    return hook.sample();
  });
const stats = (page: Page) => page.evaluate(() => window.__dicomWebvrScene?.stats());

/** Clicks the axial canvas at a fraction of its displayed size. */
async function clickSlice(page: Page, fx: number, fy: number) {
  const canvas = page.getByTestId('axial-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('axial canvas has no box');
  await canvas.click({ position: { x: box.width * fx, y: box.height * fy } });
}

/** Parses "Slice N · px C, R · …" from a landmark list item. */
async function landmarkIndex(page: Page, index: number) {
  const text = await page.getByTestId('landmark-item').nth(index).innerText();
  const match = /Slice (\d+)[\s\S]*?px (\d+), (\d+)/.exec(text);
  if (!match) throw new Error(`unexpected landmark text: ${text}`);
  return { slice: Number(match[1]) - 1, col: Number(match[2]), row: Number(match[3]) };
}

test('clipping, landmarks and manual distance work end to end', async ({ page, baseURL }) => {
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);
  test.setTimeout(120_000);
  const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:5173').origin;
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== appOrigin) external.push(request.url());
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`HTTP ${response.status()} ${response.url()}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error' || /WebGL/i.test(message.text())) {
      problems.push(`${message.text()} (${message.location().url})`);
    }
  });

  await page.goto('/');
  await page.getByTestId('zip-input').setInputFiles(primaryZip);
  await expect(page.getByTestId('viewport-3d-canvas')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => Boolean(window.__dicomWebvrScene))).toBe(true);

  await page.getByRole('radio', { name: 'Bone' }).click();
  await page.getByRole('button', { name: /^(Generate|Regenerate) surface$/ }).click();
  await expect(page.getByTestId('surface-bone')).toBeVisible({ timeout: 30_000 });
  const unclipped = await sample(page);

  // --- Clipping -------------------------------------------------------------
  await page.getByLabel('Visual clipping plane').check();
  await expect.poll(async () => (await stats(page))?.clippingEnabled).toBe(true);
  const clipped = await sample(page);
  expect(clipped.hash).not.toBe(unclipped.hash);
  expect(clipped.foregroundFraction).toBeLessThan(unclipped.foregroundFraction);

  const offset = page.getByLabel('Clipping offset (mm)');
  await offset.focus();
  for (let i = 0; i < 30; i += 1) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('clipping-offset')).not.toHaveText('0 mm');
  expect((await sample(page)).hash).not.toBe(clipped.hash);

  await page.getByLabel('Visual clipping plane').uncheck();
  await expect.poll(async () => (await stats(page))?.clippingEnabled).toBe(false);
  expect((await sample(page)).hash).toBe(unclipped.hash);

  // --- Landmarks ------------------------------------------------------------
  const addButton = page.getByRole('button', { name: 'Add landmark' });
  await addButton.click();
  await expect(page.getByRole('button', { name: 'Done adding' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await clickSlice(page, 0.3, 0.4);
  await page.getByTestId('slice-slider').fill('140');
  await clickSlice(page, 0.7, 0.6);

  await expect(page.getByTestId('landmark-item')).toHaveCount(2);
  await expect(page.getByTestId('slice-landmark-marker')).toHaveCount(1); // only slice 141's
  await expect.poll(async () => (await stats(page))?.landmarkMarkerCount).toBe(2);
  expect(await stats(page)).toMatchObject({ measurementLineVisible: true });

  // Distance = Euclidean distance of the two voxels in LPS mm (0.9 × 0.9 × 1.0 mm).
  const a = await landmarkIndex(page, 0);
  const b = await landmarkIndex(page, 1);
  expect(a.slice).not.toBe(b.slice);
  const expected = Math.hypot((b.col - a.col) * 0.9, (b.row - a.row) * 0.9, b.slice - a.slice);
  const readout = page.getByTestId('landmark-distance-mm');
  await expect(readout).toHaveText(`${expected.toFixed(1)} mm`);
  await expect(page.getByRole('region', { name: 'Measurements' })).toContainText(
    'not an automated',
  );

  // Esc exits placement mode; clicks then do nothing.
  await page.keyboard.press('Escape');
  await expect(addButton).toHaveAttribute('aria-pressed', 'false');
  await clickSlice(page, 0.5, 0.5);
  await expect(page.getByTestId('landmark-item')).toHaveCount(2);

  // Orbiting the 3D camera changes the image but not the measurement.
  const canvas3d = page.getByTestId('viewport-3d-canvas');
  const box = await canvas3d.boundingBox();
  if (!box) throw new Error('3D canvas has no box');
  const beforeOrbit = await sample(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  expect((await sample(page)).hash).not.toBe(beforeOrbit.hash);
  await expect(readout).toHaveText(`${expected.toFixed(1)} mm`);

  // Clipping hides surfaces only; landmarks and the measurement line stay.
  await page.getByLabel('Visual clipping plane').check();
  expect(await stats(page)).toMatchObject({
    clippingEnabled: true,
    landmarkMarkerCount: 2,
    measurementLineVisible: true,
  });

  // Rename and delete.
  const label = page.getByLabel('Label for Point A');
  await label.fill('Left carotid');
  await label.press('Enter');
  await expect(page.getByLabel('Label for Left carotid')).toBeVisible();
  await expect(page.getByTestId('slice-landmark-marker')).toHaveCount(1);
  await page.getByRole('button', { name: 'Delete Point B' }).click();
  await expect(page.getByTestId('landmark-item')).toHaveCount(1);
  await expect(page.getByTestId('landmark-distance-mm')).toHaveCount(0);
  await expect.poll(async () => (await stats(page))?.landmarkMarkerCount).toBe(1);
  expect(await stats(page)).toMatchObject({ measurementLineVisible: false });

  expect(problems).toEqual([]);
  expect(external).toEqual([]);
});
