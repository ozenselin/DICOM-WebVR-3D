# DICOM-WebVR/3D

A browser-based teaching workbench that turns a stack of CT slices into an interactive, measurable 3D model. Everything runs in the browser: there is no server, no upload and no tracking.

**Live demo:** https://ozenselin.github.io/DICOM-WebVR-3D/ (Chrome or Edge on a desktop)

> **Academic demonstration only.** Use synthetic data only. This is not a medical device and must not be used for diagnosis, treatment or any clinical decision.

![Arteries and bone surfaces generated from the synthetic head CTA phantom](docs/presentation/screenshots/04-arteries-and-bone.png)

## What it does

1. **Import.** You open a ZIP containing one CT DICOM series by dragging it in or choosing it. On the live demo you can instead open one of two bundled synthetic samples with one click.
2. **Reconstruct.** Slices are ordered by their position in patient space, not by filename. Stored pixel values are converted to Hounsfield units (HU) using the DICOM rescale slope and intercept.
3. **Browse slices.** You can scroll through the axial slices and adjust the display window and level. Acquisition facts such as voxel size and slice count are shown next to the slice.
4. **Extract surfaces.** Two presets select a HU range plus anatomy-aware filters. **Arteries** (150–650 HU) keeps only tube-shaped structures away from bone, using a multi-scale vesselness filter. **Bone** (≥ 400 HU) keeps tissue attached to dense bone (≥ 650 HU) and fills enclosed marrow. Marching Cubes takes a smooth iso-surface of the HU values in a background worker, so the page stays responsive. Arteries need a contrast-enhanced CT (CTA).
5. **Explore in 3D.** The 3D view is built with Three.js. You can orbit, zoom and pan, show or hide each structure, and move a clipping plane (axial, coronal or sagittal) through the model.
6. **Measure.** You place two landmarks on the axial slices and read their distance in millimetres. The distance is computed in DICOM patient (LPS) coordinates.
7. **Export.** You can save a PNG of the current view or an STL file of a surface. Both carry an academic-use notice, and neither contains DICOM identity metadata.

A side panel shows a clearly labelled synthetic case and a mock medication list, which demonstrate case context without using any real patient.

## Supported input

The app reads a ZIP of classic CT DICOM Part 10 files with uncompressed (Explicit VR Little Endian) image data, and builds one series at a time. Unsupported files are rejected with a specific reason. This applies to MR, compressed transfer syntaxes, multi-frame images, missing rescale or geometry tags, irregular slice spacing and oversized volumes.

The limits are 200 MB per ZIP, 1 GB uncompressed and 15 million voxels. A larger series, such as a 512 × 512 × 150 scan, opens at reduced resolution: blocks of 2 × 2 pixels (or more) are averaged and a notice is shown. Positions and distances stay in true millimetres.

## Sample data

Two synthetic CT angiography phantoms by Innerscene, released under **CC0 1.0**, were used to develop and test the app. They contain no real patient data.

| Dataset                                        | Volume                              | Use          |
| ---------------------------------------------- | ----------------------------------- | ------------ |
| Head and neck CTA phantom with a 7 mm aneurysm | 192 × 232 × 200, 0.9 × 0.9 × 1.0 mm | Primary demo |
| Chest and abdomen CTA phantom                  | 256 × 256 × 132, 1.5 × 1.5 × 2.5 mm | Secondary    |

The DICOM files are **never committed** to this repository. Download links, checksums and expected header values are in [sample-data/README.md](sample-data/README.md). When the site is deployed, the GitHub Pages workflow downloads both ZIPs, checks them against pinned SHA-256 hashes and publishes them next to the app.

## Run it locally

You need Node.js 22 and a current desktop Chrome or Edge with WebGL 2.

```bash
npm install
npm run dev            # http://127.0.0.1:5173
```

Optional: to show the one-click sample buttons locally, download the phantoms first.

```bash
npm run samples:fetch  # downloads into public/samples/ (ignored by Git)
```

## Scripts

| Command                                                       | What it does                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run dev`                                                 | Development server, bound to localhost                                                |
| `npm run build` / `npm run preview`                           | Production build and a local preview of it (port 4173)                                |
| `npm run typecheck` / `npm run lint` / `npm run format:check` | TypeScript, ESLint and Prettier checks                                                |
| `npm run test`                                                | Unit and integration tests (Vitest)                                                   |
| `npm run test:e2e`                                            | Browser tests against the dev server (Playwright, Chrome)                             |
| `npm run test:e2e:prod`                                       | Builds the app, then runs browser tests against the production build                  |
| `npm run benchmark`                                           | Timing benchmark on the production build ([results](docs/tracker.md#6-benchmark-log)) |
| `npm run capture:demo`                                        | Regenerates the presentation screenshots and a backup video                           |
| `npm run samples:fetch`                                       | Downloads the CC0 sample ZIPs and verifies their hashes                               |

Browser tests that need a sample ZIP read it from `sample-data/`, or from the path in `DICOM_PRIMARY_ZIP` / `DICOM_SECONDARY_ZIP`. They are skipped when the file is missing.

## How it works

```
ZIP ─▶ import worker ──────────────▶ CT volume (Float32 HU, LPS geometry)
       unzip · parse · validate          │
       sort by position · decode         ├─▶ axial slice viewer (window/level)
                                         └─▶ surface worker ─▶ Three.js scene
                                             HU mask · Marching Cubes   clipping · landmarks
                                             (vtk.js, no rendering)     PNG / STL export
```

- **Stack:** React 19, TypeScript, Vite, Three.js, vtk.js (surface extraction only), dicom-parser and fflate.
- **Workers:** parsing and surface extraction run in Web Workers and hand back their buffers without copying.
- **Coordinates:** all conversion between DICOM patient space and the 3D scene happens in one tested module.
- **Network:** a test fails the build if the source or bundle contains a network API or remote URL. The single exception is loading a bundled sample from the app's own site.

On an M1 MacBook Air, importing the primary phantom took about 0.3 s. Generating the Arteries surface took about 0.9 s and the Bone surface about 1.4 s ([benchmark log](docs/tracker.md#6-benchmark-log)).

## Documentation

| Document                                                                                        | Contents                                              |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [docs/PRD.md](docs/PRD.md)                                                                      | Product requirements and safety boundary              |
| [docs/TRD.md](docs/TRD.md)                                                                      | Technical design, testing and deployment              |
| [docs/design.md](docs/design.md)                                                                | UI design                                             |
| [docs/user-journey.md](docs/user-journey.md)                                                    | Screens and user flow                                 |
| [docs/schema.md](docs/schema.md)                                                                | Data types and interfaces                             |
| [docs/implementation-plan.md](docs/implementation-plan.md) / [docs/tracker.md](docs/tracker.md) | Milestones, task status and benchmarks                |
| [docs/rules.md](docs/rules.md)                                                                  | Engineering, privacy and data rules                   |
| [docs/presentation/](docs/presentation/)                                                        | Slides outline, demo script, diagrams and screenshots |

## Privacy

- **Local processing.** Files you open are processed in your browser and never leave your computer.
- **No identifying data.** The app never displays, logs or exports Patient Name, Patient ID, Birth Date or other identifying tags.
- **No storage.** Nothing is written to browser storage.
- **Synthetic data only.** Use synthetic or properly anonymised teaching data.
