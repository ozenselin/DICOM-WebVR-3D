import { expect, test, type Page } from '@playwright/test';
import { zipSync } from 'fflate';
import { buildSyntheticDicom, buildSyntheticSeries } from '../fixtures/syntheticDicom';

/*
 * M7 robustness through the real UI: every V1 validation class from
 * implementation-plan.md M7 is driven through the file input with small
 * synthetic ZIPs built in memory (no patient data, nothing written to disk).
 * Each case must end in a persistent, specific error with recovery still possible,
 * no uncaught page errors and no network traffic beyond the app itself.
 */

const zipFile = (name: string, files: Record<string, Uint8Array>) => ({
  name,
  mimeType: 'application/zip',
  buffer: Buffer.from(zipSync(files)),
});

const JPEG_BASELINE = '1.2.840.10008.1.2.4.50';

interface ErrorCase {
  title: string;
  file: () => { name: string; mimeType: string; buffer: Buffer };
  message: RegExp;
  detail?: RegExp;
}

const cases: ErrorCase[] = [
  {
    title: 'malformed ZIP',
    file: () => ({
      name: 'broken.zip',
      mimeType: 'application/zip',
      // Local-file-header signature followed by garbage.
      buffer: Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(200, 0x37)]),
    }),
    message: /ZIP/i,
  },
  {
    title: 'ZIP without DICOM files',
    file: () =>
      zipFile('notes.zip', {
        'README.txt': new TextEncoder().encode('Synthetic test archive without images.'),
      }),
    message: /no DICOM/i,
  },
  {
    title: 'wrong modality (MR)',
    file: () => zipFile('mr.zip', buildSyntheticSeries(4, { modality: 'MR' })),
    message: /no.*(eligible|usable|supported)/i,
    detail: /Modality MR is not supported; V1 supports CT only\./,
  },
  {
    title: 'unsupported (compressed) transfer syntax',
    file: () =>
      zipFile(
        'jpeg.zip',
        buildSyntheticSeries(4, { transferSyntaxUid: JPEG_BASELINE, pixelData: 'encapsulated' }),
      ),
    message: /no.*(eligible|usable|supported)/i,
    detail: new RegExp(`Transfer syntax ${JPEG_BASELINE.replace(/\./g, '\\.')} is not supported`),
  },
  {
    title: 'missing rescale tags',
    file: () =>
      zipFile(
        'norescale.zip',
        buildSyntheticSeries(4, { rescaleSlope: null, rescaleIntercept: null }),
      ),
    message: /no.*(eligible|usable|supported)/i,
    detail: /Rescale Slope or Rescale Intercept is missing/,
  },
  {
    title: 'inconsistent image size within a series',
    file: () =>
      zipFile(
        'mixedsize.zip',
        buildSyntheticSeries(4, { rows: 4, columns: 4 }, 1, (i) =>
          i === 2 ? { rows: 6, columns: 6 } : {},
        ),
      ),
    message: /no.*(eligible|usable|supported)/i,
    detail: /different Rows\/Columns/,
  },
  {
    title: 'irregular slice spacing',
    file: () =>
      zipFile(
        'gaps.zip',
        buildSyntheticSeries(5, {}, 1, (i) => (i === 4 ? { imagePositionPatient: [0, 0, 7] } : {})),
      ),
    message: /volume|series|slice/i,
    detail: /spac|gap/i,
  },
];

function watch(page: Page, baseURL: string | undefined) {
  const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:5173').origin;
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== appOrigin) problems.push(request.url());
  });
  return problems;
}

for (const errorCase of cases) {
  test(`rejects ${errorCase.title} with a specific, persistent error`, async ({
    page,
    baseURL,
  }) => {
    const problems = watch(page, baseURL);
    await page.goto('/');
    await page.getByTestId('zip-input').setInputFiles(errorCase.file());
    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible({ timeout: 20_000 });
    await expect(alert).toContainText(errorCase.message);
    if (errorCase.detail) await expect(alert).toContainText(errorCase.detail);
    await expect(page.getByTestId('axial-canvas')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Choose CT ZIP' })).toBeEnabled();
    expect(problems).toEqual([]);
  });
}

test('a series above the voxel cap opens at reduced resolution with a visible notice', async ({
  page,
  baseURL,
}) => {
  const problems = watch(page, baseURL);
  await page.goto('/');
  // 2000 × 2000 × 4 = 16 M voxels > 15 M; zero pixels compress to a few kB.
  await page
    .getByTestId('zip-input')
    .setInputFiles(zipFile('large.zip', buildSyntheticSeries(4, { rows: 2000, columns: 2000 })));
  await expect(page.getByTestId('axial-canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('downsample-notice')).toContainText('Reduced resolution');
  await expect(page.getByTestId('downsample-notice')).toContainText('2000 × 2000 × 4');
  await expect(page.getByTestId('volume-facts')).toContainText('1000 × 1000 × 4');
  await expect(page.getByTestId('volume-facts')).toContainText('1.80 × 1.80 × 1.00 mm');
  expect(problems).toEqual([]);
});

test('recovers from an error: the next valid ZIP opens normally', async ({ page, baseURL }) => {
  const problems = watch(page, baseURL);
  await page.goto('/');
  await page.getByTestId('zip-input').setInputFiles(cases[1].file());
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 20_000 });
  await page
    .getByTestId('zip-input')
    .setInputFiles(zipFile('ok.zip', buildSyntheticSeries(4, { rows: 8, columns: 8 })));
  await expect(page.getByTestId('axial-canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('scan-summary')).toHaveText('CT · 4 slices · 8 × 8 px');
  expect(problems).toEqual([]);
});

test('an ineligible series next to a valid one is skipped without a selection step', async ({
  page,
  baseURL,
}) => {
  const problems = watch(page, baseURL);
  await page.goto('/');
  const files = {
    ...buildSyntheticSeries(3, { seriesInstanceUid: '2.25.71', rows: 8, columns: 8 }),
    'MR/IM0001.dcm': buildSyntheticDicom({ seriesInstanceUid: '2.25.72', modality: 'MR' }),
  };
  await page.getByTestId('zip-input').setInputFiles(zipFile('ctmr.zip', files));
  await expect(page.getByTestId('axial-canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('scan-summary')).toHaveText('CT · 3 slices · 8 × 8 px');
  expect(problems).toEqual([]);
});

test('two eligible series require an explicit choice and are never merged', async ({
  page,
  baseURL,
}) => {
  const problems = watch(page, baseURL);
  await page.goto('/');
  const arterial = Object.fromEntries(
    Object.entries(
      buildSyntheticSeries(3, {
        seriesInstanceUid: '2.25.81',
        seriesDescription: 'Synthetic arterial phase',
        rows: 8,
        columns: 8,
      }),
    ).map(([name, bytes]) => [`A/${name}`, bytes]),
  );
  const venous = Object.fromEntries(
    Object.entries(
      buildSyntheticSeries(5, {
        seriesInstanceUid: '2.25.82',
        seriesDescription: 'Synthetic venous phase',
        rows: 6,
        columns: 6,
      }),
    ).map(([name, bytes]) => [`V/${name}`, bytes]),
  );
  await page.getByTestId('zip-input').setInputFiles(zipFile('two.zip', { ...arterial, ...venous }));

  const venousOption = page.getByRole('radio', { name: /Synthetic venous phase/ });
  await expect(venousOption).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('radio', { name: /Synthetic arterial phase/ })).toBeVisible();
  await expect(page.getByTestId('axial-canvas')).toHaveCount(0);
  await venousOption.check();
  await page.getByRole('button', { name: /Open|Continue|Build|Load/ }).click();
  await expect(page.getByTestId('axial-canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('scan-summary')).toHaveText('CT · 5 slices · 6 × 6 px');
  expect(problems).toEqual([]);
});
