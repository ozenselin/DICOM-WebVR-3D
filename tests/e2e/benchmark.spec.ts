import { existsSync, statSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { expect, test, type CDPSession, type Page } from '@playwright/test';

/*
 * T-033 local benchmark (implementation-plan.md §6). Opt-in: BENCHMARK=1.
 * Best run against the production build (see docs/tracker.md "Benchmark log").
 * For each dataset, RUNS fresh page loads measure, in wall-clock time from the
 * test process: file chosen → workbench ready, Generate click → surface listed,
 * Export STL click → download started; plus mesh counts, the longest main-thread
 * task (Long Tasks API) and JS heap + ArrayBuffer storage with both surfaces.
 * BENCHMARK_OUT=<path> also writes the JSON report to a file.
 */
const RUNS = Number(process.env.BENCHMARK_RUNS ?? 3);
const datasets = [
  resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip'),
  resolve(process.env.DICOM_SECONDARY_ZIP ?? 'sample-data/CT_CHEST_ABDOMEN_PHANTOM.zip'),
];

declare global {
  interface Window {
    __benchLongTasks?: number[];
  }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

async function generate(page: Page, preset: 'Arteries' | 'Bone') {
  await page.getByRole('radio', { name: preset }).click();
  const started = Date.now();
  await page.getByRole('button', { name: /^(Generate|Regenerate) surface$/ }).click();
  const surface = page.getByTestId(`surface-${preset.toLowerCase()}`);
  const empty = page.getByText(/^No voxels remain/);
  await expect(surface.or(empty).first()).toBeVisible({ timeout: 60_000 });
  const ms = Date.now() - started;
  if (!(await surface.isVisible())) return { ms, triangles: 0, vertices: 0 };
  const text = await surface.innerText();
  const count = (label: string) =>
    Number(new RegExp(`${label}\\s+([\\d,]+)`).exec(text)?.[1].replace(/,/g, '') ?? NaN);
  return { ms, triangles: count('Triangles'), vertices: count('Vertices') };
}

async function storageMb(cdp: CDPSession) {
  for (let i = 0; i < 3; i += 1) await cdp.send('HeapProfiler.collectGarbage');
  const usage = (await cdp.send('Runtime.getHeapUsage')) as {
    usedSize: number;
    backingStorageSize?: number;
  };
  return +((usage.usedSize + (usage.backingStorageSize ?? 0)) / 1024 / 1024).toFixed(1);
}

test('local benchmark: primary and secondary datasets', async ({ page, browser }) => {
  test.skip(!process.env.BENCHMARK, 'Opt-in benchmark: set BENCHMARK=1');
  test.setTimeout(600_000);
  const report: Record<string, unknown>[] = [];

  for (const zip of datasets) {
    if (!existsSync(zip)) continue;
    const runs: Record<string, number>[] = [];
    let summary = '';
    for (let run = 0; run < RUNS; run += 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('HeapProfiler.enable');
      await page.goto('/');
      await page.evaluate(() => {
        const durations: number[] = [];
        window.__benchLongTasks = durations;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) durations.push(entry.duration);
        }).observe({ type: 'longtask' });
      });

      const importStarted = Date.now();
      await page.getByTestId('zip-input').setInputFiles(zip);
      await expect(page.getByTestId('axial-canvas')).toBeVisible({ timeout: 60_000 });
      const importMs = Date.now() - importStarted;
      summary = await page.getByTestId('scan-summary').innerText();
      await expect(page.getByTestId('viewport-3d-canvas')).toBeVisible({ timeout: 30_000 });

      const arteries = await generate(page, 'Arteries');
      const bone = await generate(page, 'Bone');
      const heapMb = await storageMb(cdp);

      let stlBoneMs = NaN;
      if (bone.triangles > 0) {
        const download = page.waitForEvent('download');
        const started = Date.now();
        await page.getByRole('button', { name: 'Export Bone surface as STL' }).click();
        await download;
        stlBoneMs = Date.now() - started;
      }
      const longestTaskMs = await page.evaluate(() =>
        Math.max(0, ...(window.__benchLongTasks ?? [])),
      );
      runs.push({
        importMs,
        arteriesMs: arteries.ms,
        arteriesTriangles: arteries.triangles,
        arteriesVertices: arteries.vertices,
        boneMs: bone.ms,
        boneTriangles: bone.triangles,
        boneVertices: bone.vertices,
        stlBoneMs,
        longestTaskMs: Math.round(longestTaskMs),
        heapWithSurfacesMb: heapMb,
      });
      await page.getByRole('button', { name: 'Clear case' }).click();
      await cdp.detach();
    }
    const keys = Object.keys(runs[0]);
    report.push({
      dataset: basename(zip),
      zipBytes: statSync(zip).size,
      summary,
      runs: runs.length,
      median: Object.fromEntries(keys.map((k) => [k, median(runs.map((r) => r[k]))])),
      max: Object.fromEntries(keys.map((k) => [k, Math.max(...runs.map((r) => r[k]))])),
    });
  }

  const output = JSON.stringify({ browser: browser.version(), report }, null, 2);
  process.stdout.write(`${output}\n`);
  if (process.env.BENCHMARK_OUT) writeFileSync(process.env.BENCHMARK_OUT, output);
  expect(report.length).toBeGreaterThan(0);
});
