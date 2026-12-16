import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/*
 * One-click synthetic samples (GitHub Pages build). Runs when `npm run
 * samples:fetch` has placed the ZIPs in public/samples/ before the build;
 * otherwise the welcome screen has no sample buttons and the spec is skipped.
 */
const HAS_SAMPLES =
  existsSync('public/samples/CTA_HEAD_PHANTOM.zip') &&
  existsSync('public/samples/CT_CHEST_ABDOMEN_PHANTOM.zip');

test.skip(!HAS_SAMPLES, 'run `npm run samples:fetch` before building to test bundled samples');

test('bundled samples open with one click, from the app origin only', async ({ page }) => {
  const appOrigin = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:4173').origin;
  const requests: string[] = [];
  const blocked: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.route(
    (url) => url.protocol.startsWith('http') && url.origin !== appOrigin,
    async (route) => {
      blocked.push(route.request().url());
      await route.abort();
    },
  );

  await page.goto('/');
  const samples = page.getByTestId('bundled-sample');
  await expect(samples).toHaveCount(2);

  await samples.filter({ hasText: 'Head & neck CTA phantom' }).click();
  await expect(page.getByTestId('axial-canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('scan-summary')).toHaveText('CT · 200 slices · 192 × 232 px');

  await page.getByRole('button', { name: 'Clear case' }).click();
  await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeVisible();
  await page.getByTestId('bundled-sample').filter({ hasText: 'Chest & abdomen' }).click();
  await expect(page.getByTestId('scan-summary')).toHaveText('CT · 132 slices · 256 × 256 px', {
    timeout: 30_000,
  });

  expect(blocked).toEqual([]);
  expect(
    requests.filter((url) => url.endsWith('.zip')).map((url) => new URL(url).pathname),
  ).toEqual(['/samples/CTA_HEAD_PHANTOM.zip', '/samples/CT_CHEST_ABDOMEN_PHANTOM.zip']);
});
