import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Static half of the local-only guarantee (rules.md, PRD: no uploads, telemetry
 * or remote APIs). The e2e specs check runtime traffic; this checks that neither
 * the source nor the production bundle contains a network API or a remote URL
 * other than inert XML namespace / documentation strings.
 *
 * One exception (TRD §10, GitHub Pages): `bundledSamples.ts` may `fetch` the
 * app's own `samples/*.zip`, built from the Vite base path, never a remote URL.
 */
const SAMPLE_LOADER = join('src', 'features', 'dicom-import', 'bundledSamples.ts');
const NETWORK_API =
  /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|RTCPeerConnection)\b/;
const URL_LITERAL = /https?:\/\/[^\s'"`)]+/g;
/** Strings that are never requested: XML namespaces, error-doc links, licence credits. */
const INERT_URL =
  /^https?:\/\/(www\.w3\.org\/|react\.dev\/errors\/|github\.com\/cornerstonejs\/dicomParser)/;

function files(dir: string, extensions: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, extensions);
    return extensions.test(name) ? [path] : [];
  });
}

describe('no network access in the application', () => {
  it('source code uses no network API and no remote URL', () => {
    const offenders = files('src', /\.(ts|tsx)$/).flatMap((path) => {
      const raw = readFileSync(path, 'utf8');
      // The sample loader's single same-origin fetch is checked separately below.
      const text =
        path === SAMPLE_LOADER
          ? raw.replace(/\/\*[\s\S]*?\*\//g, '').replace('fetch(sampleUrl(sample),', '')
          : raw;
      const urls = text.match(URL_LITERAL) ?? [];
      return [
        ...(NETWORK_API.test(text) ? [`${relative('.', path)}: network API`] : []),
        ...urls.map((url) => `${relative('.', path)}: ${url}`),
      ];
    });
    expect(offenders).toEqual([]);
  });

  it('the sample loader fetches only same-origin samples/ under the Vite base', () => {
    const text = readFileSync(SAMPLE_LOADER, 'utf8');
    expect(text.match(/\bfetch\(/g)).toHaveLength(1);
    expect(text).toContain('fetch(sampleUrl(sample),');
    expect(text).toContain("credentials: 'omit'");
    expect(text).toMatch(/samples\/\$\{sample\.fileName\}/);
    expect(text).toContain('import.meta.env.BASE_URL');
  });

  it.skipIf(!existsSync('dist/assets'))(
    'the production bundle (npm run build) contains no network API or remote URL',
    () => {
      let fetchCalls = 0;
      const offenders = files('dist', /\.(js|html)$/).flatMap((path) => {
        const raw = readFileSync(path, 'utf8');
        fetchCalls += (raw.match(/\bfetch\(/g) ?? []).length;
        // Exactly one fetch is allowed: the same-origin sample loader (counted above).
        const text = raw.replace(/\bfetch\(/g, '');
        const urls = (text.match(URL_LITERAL) ?? []).filter((url) => !INERT_URL.test(url));
        return [
          ...(NETWORK_API.test(text) ? [`${relative('.', path)}: network API`] : []),
          ...urls.map((url) => `${relative('.', path)}: ${url}`),
        ];
      });
      expect(offenders).toEqual([]);
      expect(fetchCalls).toBe(1);
    },
  );
});
