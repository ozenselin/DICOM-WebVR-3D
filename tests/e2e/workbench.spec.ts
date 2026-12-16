import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/*
 * M2 acceptance: choose the local primary phantom ZIP through the real file
 * input, reach the workbench, and navigate axial slices. The ZIP is read from
 * disk by Playwright; it is never part of the app or the repository.
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');

function trackExternalRequests(page: Page, baseURL: string | undefined): string[] {
  const external: string[] = [];
  const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:5173').origin;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== appOrigin) external.push(request.url());
  });
  return external;
}

/** Sum of gray levels in the visible canvas; > 0 means the slice is not black. */
async function canvasBrightness(page: Page): Promise<number> {
  return page.getByTestId('axial-canvas').evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d');
    if (!context) return -1;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i];
    return sum;
  });
}

test('primary phantom ZIP opens in the workbench and slices can be navigated', async ({
  page,
  baseURL,
}) => {
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);
  const external = trackExternalRequests(page, baseURL);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await page.getByTestId('zip-input').setInputFiles(primaryZip);

  await expect(page.getByTestId('slice-label')).toHaveText('Slice 101 / 200 · 10.5 mm', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('scan-summary')).toHaveText('CT · 200 slices · 192 × 232 px');
  await expect(page.getByTestId('volume-facts')).toContainText('192 × 232 × 200');
  await expect(page.getByTestId('volume-facts')).toContainText('-1007 to 1516');
  expect(await canvasBrightness(page)).toBeGreaterThan(0);

  const canvas = page.getByTestId('axial-canvas');
  await canvas.hover();
  await page.mouse.wheel(0, 120);
  await expect(page.getByTestId('slice-label')).toHaveText('Slice 102 / 200 · 11.5 mm');
  await page.mouse.wheel(0, -120);
  await page.mouse.wheel(0, -120);
  await expect(page.getByTestId('slice-label')).toHaveText('Slice 100 / 200 · 9.5 mm');

  await page.getByTestId('slice-slider').fill('0');
  await expect(page.getByTestId('slice-label')).toHaveText('Slice 1 / 200 · -89.5 mm');

  await canvas.hover();
  await expect(page.getByTestId('hu-readout')).toContainText('HU @');

  const before = await canvasBrightness(page);
  await page.getByLabel('Window preset').selectOption('bone');
  await expect.poll(() => canvasBrightness(page)).not.toBe(before);

  await page.getByRole('button', { name: 'Clear case' }).click();
  await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(external).toEqual([]);
});

test('a non-ZIP file shows a friendly, persistent error', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('zip-input').setInputFiles({
    name: 'report.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 synthetic test file'),
  });
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).toContainText(/ZIP/);
  await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeEnabled();
});
