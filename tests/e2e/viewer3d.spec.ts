import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/*
 * M4 acceptance in Chrome: surfaces render in the Three.js viewport, the camera
 * orbits/zooms/pans/resets, visibility toggles work, regenerating does not leak
 * GPU geometry, and the viewer survives Clear Case and a second import.
 * Reads pixels through a development-only hook (window.__dicomWebvrScene).
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');

declare global {
  interface Window {
    __dicomWebvrScene?: {
      stats: () => {
        surfaceMeshCount: number;
        visibleSurfaceCount: number;
        triangleCount: number;
        landmarkMarkerCount: number;
        measurementLineVisible: boolean;
        clippingEnabled: boolean;
      };
      gpuMemory: () => { geometries: number; textures: number };
      sample: () => { foregroundFraction: number; hash: number };
    };
  }
}

const sample = (page: Page) =>
  page.evaluate(() => {
    const hook = window.__dicomWebvrScene;
    if (!hook) throw new Error('scene debug hook missing');
    return hook.sample();
  });
const stats = (page: Page) => page.evaluate(() => window.__dicomWebvrScene?.stats());
const gpu = (page: Page) => page.evaluate(() => window.__dicomWebvrScene?.gpuMemory());

async function loadPrimary(page: Page) {
  await page.getByTestId('zip-input').setInputFiles(primaryZip);
  await expect(page.getByTestId('viewport-3d-canvas')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => Boolean(window.__dicomWebvrScene))).toBe(true);
}

async function generate(page: Page, preset: 'Arteries' | 'Bone') {
  await page.getByRole('radio', { name: preset }).click();
  await page.getByRole('button', { name: /^(Generate|Regenerate) surface$/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Generating surface' })).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(page.getByTestId(`surface-${preset.toLowerCase()}`)).toBeVisible();
}

test('surfaces render and the 3D camera, visibility and cleanup behave', async ({
  page,
  baseURL,
}) => {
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
  await loadPrimary(page);
  await expect(page.getByTestId('viewport-3d-status')).toContainText('No surfaces generated yet');
  const empty = await sample(page);

  await generate(page, 'Arteries');
  const arteries = await sample(page);
  expect(arteries.foregroundFraction).toBeGreaterThan(empty.foregroundFraction + 0.002);
  expect(await stats(page)).toMatchObject({ surfaceMeshCount: 1, visibleSurfaceCount: 1 });

  await generate(page, 'Bone');
  const both = await sample(page);
  expect(both.foregroundFraction).toBeGreaterThan(arteries.foregroundFraction + 0.02);
  expect(await stats(page)).toMatchObject({ surfaceMeshCount: 2, visibleSurfaceCount: 2 });

  // Camera: orbit (left-drag), zoom (wheel), pan (right-drag), then reset.
  const canvas = page.getByTestId('viewport-3d-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no box');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 30, { steps: 8 });
  await page.mouse.up();
  const orbited = await sample(page);
  expect(orbited.hash).not.toBe(both.hash);

  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -600);
  await expect
    .poll(async () => (await sample(page)).foregroundFraction)
    .toBeGreaterThan(orbited.foregroundFraction);

  const beforePan = await sample(page);
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 80, cy, { steps: 6 });
  await page.mouse.up({ button: 'right' });
  expect((await sample(page)).hash).not.toBe(beforePan.hash);

  await page.getByRole('button', { name: 'Reset view' }).click();
  expect((await sample(page)).hash).toBe(both.hash);

  await canvas.dblclick({ position: { x: 20, y: 20 } }); // double-click also resets
  expect((await sample(page)).hash).toBe(both.hash);

  // Visibility toggles.
  await page.getByLabel('Show Bone in 3D').uncheck();
  expect(await stats(page)).toMatchObject({ surfaceMeshCount: 2, visibleSurfaceCount: 1 });
  expect((await sample(page)).hash).toBe(arteries.hash);
  await page.getByLabel('Show Arteries in 3D').uncheck();
  await expect(page.getByTestId('viewport-3d-status')).toContainText('All surfaces hidden');
  await page.getByLabel('Show Bone in 3D').check();
  await page.getByLabel('Show Arteries in 3D').check();
  expect((await sample(page)).hash).toBe(both.hash);

  // Regenerating replaces meshes without accumulating GPU geometry.
  const gpuBefore = await gpu(page);
  await generate(page, 'Arteries');
  await generate(page, 'Arteries');
  await sample(page); // render so the renderer's counters reflect the current scene
  expect(await stats(page)).toMatchObject({ surfaceMeshCount: 2 });
  expect(await gpu(page)).toEqual(gpuBefore);

  // Clear Case disposes the viewer; a second import gets a working one.
  await page.getByRole('button', { name: 'Clear case' }).click();
  await expect(page.getByTestId('viewport-3d-canvas')).toHaveCount(0);
  expect(await page.evaluate(() => window.__dicomWebvrScene)).toBeUndefined();
  await loadPrimary(page);
  await generate(page, 'Arteries');
  expect(await stats(page)).toMatchObject({ surfaceMeshCount: 1 });
  expect((await sample(page)).hash).toBe(arteries.hash);

  expect(problems).toEqual([]);
  expect(external).toEqual([]);
});
