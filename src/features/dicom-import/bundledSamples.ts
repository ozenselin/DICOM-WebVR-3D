/*
 * Synthetic CC0 sample ZIPs published next to the app (GitHub Pages build).
 *
 * The ZIPs are never in Git: `npm run samples:fetch` downloads them from the
 * original source into `public/samples/` and checks their SHA-256 hashes
 * (scripts/fetch-samples.sh; sources in sample-data/README.md). Vite lists the
 * files that are present at build time in `__BUNDLED_SAMPLES__`, so a build
 * without them shows no sample buttons.
 *
 * This is the only module allowed to make a network request, and only for the app's own
 * `samples/` folder (same origin, relative to the Vite base). The ZIP is then
 * imported exactly like a file chosen from disk (tests/integration/noNetwork).
 */

export interface BundledSample {
  fileName: string;
  label: string;
  detail: string;
}

const CATALOGUE: readonly BundledSample[] = [
  {
    fileName: 'CTA_HEAD_PHANTOM.zip',
    label: 'Head & neck CTA phantom',
    detail: '200 slices · 7 mm aneurysm',
  },
  {
    fileName: 'CT_CHEST_ABDOMEN_PHANTOM.zip',
    label: 'Chest & abdomen CTA phantom',
    detail: '132 slices · 2.5 mm',
  },
];

/** Samples whose ZIP was present in `public/samples/` when the app was built. */
export function availableSamples(
  present: readonly string[] = __BUNDLED_SAMPLES__,
): BundledSample[] {
  return CATALOGUE.filter((sample) => present.includes(sample.fileName));
}

/** Same-origin URL of a sample, relative to the app's base path. */
export function sampleUrl(sample: BundledSample, base: string = import.meta.env.BASE_URL): string {
  return `${base.endsWith('/') ? base : `${base}/`}samples/${sample.fileName}`;
}

/** Load a bundled sample from the app's own origin as a File for the normal import path. */
export async function loadBundledSample(sample: BundledSample): Promise<File> {
  const response = await fetch(sampleUrl(sample), {
    credentials: 'omit',
    cache: 'force-cache',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) {
    throw new Error(`The sample could not be loaded (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  return new File([blob], sample.fileName, { type: 'application/zip' });
}
