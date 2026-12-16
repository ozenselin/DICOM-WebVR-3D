/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Static hosting under a sub-path (GitHub Pages project site: `/<repo>/`) sets
// BASE_PATH at build time. Local dev, preview and tests use the default `/`.
const base = process.env.BASE_PATH ?? '/';

// Synthetic CC0 sample ZIPs that `npm run samples:fetch` placed in public/samples/
// (never in Git). The welcome screen offers one-click buttons only for these.
const samplesDir = fileURLToPath(new URL('./public/samples', import.meta.url));
const bundledSamples = existsSync(samplesDir)
  ? readdirSync(samplesDir).filter((name) => name.endsWith('.zip'))
  : [];

export default defineConfig({
  base,
  define: {
    __BUNDLED_SAMPLES__: JSON.stringify(bundledSamples),
  },
  plugins: [react()],
  server: {
    // Local development only: never expose the dev server to the network (TRD §10).
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  optimizeDeps: {
    // Pre-bundle dependencies that are only reached through workers or lazy
    // chunks, so the dev server does not re-optimise (and reload the page) the
    // first time they are imported.
    include: [
      'dicom-parser',
      'fflate',
      'three',
      'three/examples/jsm/controls/OrbitControls.js',
      '@kitware/vtk.js/Common/Core/DataArray',
      '@kitware/vtk.js/Common/DataModel/ImageData',
      '@kitware/vtk.js/Filters/General/ImageMarchingCubes',
    ],
  },
  build: {
    // The Three.js viewer is a lazily loaded chunk (~580 kB) served from the
    // local machine; the initial bundle stays ~270 kB.
    chunkSizeWarningLimit: 700,
    // Chrome/Edge support <link rel="modulepreload"> natively; without the polyfill
    // the bundle contains no fetch() at all (checked by tests/integration/noNetwork).
    modulePreload: { polyfill: false },
  },
  worker: {
    // Module workers, created with `new Worker(new URL('./x.worker.ts', import.meta.url), { type: 'module' })`.
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/integration/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
  },
});
