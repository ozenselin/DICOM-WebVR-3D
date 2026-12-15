import { expect, test } from '@playwright/test';

test('app shell loads locally, runs a module worker, and makes no external requests', async ({
  page,
  baseURL,
}) => {
  const externalRequests: string[] = [];
  const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:5173').origin;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== appOrigin) {
      externalRequests.push(request.url());
    }
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'DICOM-WebVR/3D' })).toBeVisible();
  await expect(
    page.getByText('Academic simulation only · No real patient data · Not for clinical use'),
  ).toBeVisible();
  await expect(page.getByTestId('worker-status')).toHaveText('Available');

  expect(externalRequests).toEqual([]);
});
