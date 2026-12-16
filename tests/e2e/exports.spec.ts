import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, test, type Download, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';

/*
 * M6 acceptance in Chrome: the synthetic case context is shown and clearly
 * marked, PNG/STL exports download locally, and no DICOM identity value from the
 * fixture appears in the UI or in either export. Identity values are read from
 * the local fixture only to compare against; they are never printed or stored.
 * Needs no development hook, so it also runs against the production build.
 */
const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');

interface DicomDataSetLike {
  string: (tag: string) => string | undefined;
}
const dicomParser = createRequire(import.meta.url)('dicom-parser') as {
  parseDicom: (bytes: Uint8Array) => DicomDataSetLike;
};

/** Patient Name/ID/Birth Date, Other IDs, institution and physician names (and PN parts). */
const IDENTITY_TAGS = [
  'x00100010',
  'x00100020',
  'x00100030',
  'x00101000',
  'x00080080',
  'x00080090',
];

function identityValues(zipPath: string): string[] {
  let taken = false;
  const files = unzipSync(readFileSync(zipPath), {
    filter: (file) => {
      if (taken || file.name.endsWith('/') || /(^|\/)(\.|__MACOSX)/.test(file.name)) return false;
      taken = /\.dcm$/i.test(file.name) || !/\.[a-z]{2,4}$/i.test(file.name);
      return taken;
    },
  });
  const [bytes] = Object.values(files);
  if (!bytes) throw new Error('no DICOM file found in the fixture');
  const dataSet = dicomParser.parseDicom(bytes);
  const values = new Set<string>();
  for (const tag of IDENTITY_TAGS) {
    const value = dataSet.string(tag)?.trim();
    if (!value) continue;
    for (const part of [value, ...value.split(/[\^=]/)]) {
      if (part.trim().length >= 4) values.add(part.trim());
    }
  }
  return [...values];
}

async function saveDownload(page: Page, trigger: () => Promise<void>): Promise<[Download, Buffer]> {
  const pending = page.waitForEvent('download');
  await trigger();
  const download = await pending;
  const path = await download.path();
  return [download, readFileSync(path)];
}

function pngChunks(png: Buffer) {
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunks: string[] = [];
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    chunks.push(png.toString('latin1', offset + 4, offset + 8));
    offset += 12 + length;
  }
  return { chunks, width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

test('synthetic case context and local PNG/STL exports carry no DICOM identity', async ({
  page,
  baseURL,
}) => {
  test.skip(!existsSync(primaryZip), `Primary fixture not found at ${primaryZip}`);
  test.setTimeout(120_000);
  const identities = identityValues(primaryZip);
  test.info().annotations.push({
    type: 'identity values checked',
    description: String(identities.length), // count only, never the values
  });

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
    if (message.type() === 'error') problems.push(message.text());
  });
  const leaks = (text: string) => identities.filter((value) => text.includes(value)).length;

  await page.goto('/');
  await page.getByTestId('zip-input').setInputFiles(primaryZip);
  await expect(page.getByTestId('viewport-3d-canvas')).toBeVisible({ timeout: 30_000 });

  // Synthetic case context: alias in the top bar, clearly marked read-only panel.
  await expect(page.getByTestId('case-alias')).toHaveText('Synthetic Case A');
  const context = page.getByRole('region', { name: 'Case context' });
  await expect(context.getByTestId('synthetic-notice')).toHaveText(
    'Synthetic data — demonstration only',
  );
  await expect(context.getByTestId('mock-medication')).toHaveCount(2);
  await expect(context.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('contentinfo')).toHaveText(
    'Academic simulation only · No real patient data · Not for clinical use',
  );

  await page.getByRole('radio', { name: 'Arteries' }).click();
  await page.getByRole('button', { name: /^(Generate|Regenerate) surface$/ }).click();
  await expect(page.getByTestId('surface-arteries')).toBeVisible({ timeout: 30_000 });
  expect(leaks(await page.locator('body').innerText()), 'identity value shown in the UI').toBe(0);

  // PNG: current view plus a notice band; no text/metadata chunks.
  const canvasSize = await page
    .getByTestId('viewport-3d-canvas')
    .evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  const [pngDownload, png] = await saveDownload(page, () =>
    page.getByRole('button', { name: 'Export PNG' }).click(),
  );
  expect(pngDownload.suggestedFilename()).toBe('dicom-webvr-3d-view-synthetic.png');
  const { chunks, width, height } = pngChunks(png);
  expect(width).toBe(canvasSize[0]);
  expect(height).toBeGreaterThan(canvasSize[1]);
  expect(chunks[0]).toBe('IHDR');
  expect(chunks.at(-1)).toBe('IEND');
  expect(chunks.filter((c) => /^(tEXt|iTXt|zTXt|eXIf|tIME)$/.test(c))).toEqual([]);
  expect(png.length).toBeGreaterThan(5_000);
  expect(leaks(png.toString('latin1')), 'identity value in PNG').toBe(0);

  // STL: the selected surface only, binary, LPS mm inside the volume.
  const triangles = Number(
    (await page.getByTestId('triangles-arteries').innerText()).replace(/,/g, ''),
  );
  const [stlDownload, stl] = await saveDownload(page, () =>
    page.getByRole('button', { name: 'Export Arteries surface as STL' }).click(),
  );
  expect(stlDownload.suggestedFilename()).toBe('dicom-webvr-3d-arteries-surface-synthetic.stl');
  expect(stl.length).toBe(84 + 50 * triangles);
  expect(stl.readUInt32LE(80)).toBe(triangles);
  const header = stl.toString('latin1', 0, 80);
  expect(header.startsWith('DICOM-WebVR/3D academic simulation')).toBe(true);
  expect(leaks(header), 'identity value in STL header').toBe(0);

  // Primary phantom extent in LPS mm (origin + (dims − 1) × spacing), ±1 mm.
  const min = [-85.95 - 1, -97.95 - 1, -89.5 - 1];
  const max = [85.95 + 1, 110.85 + 1, 109.5 + 1];
  let outside = 0;
  let badNormals = 0;
  for (let t = 0; t < triangles; t += 1) {
    const base = 84 + t * 50;
    const n = [0, 1, 2].map((i) => stl.readFloatLE(base + i * 4));
    if (Math.abs(Math.hypot(...n) - 1) > 1e-3) badNormals += 1;
    for (let v = 0; v < 3; v += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = stl.readFloatLE(base + 12 + v * 12 + axis * 4);
        if (value < min[axis] || value > max[axis]) outside += 1;
      }
    }
  }
  expect(outside).toBe(0);
  expect(badNormals).toBe(0);

  expect(problems).toEqual([]);
  expect(external).toEqual([]);
});
