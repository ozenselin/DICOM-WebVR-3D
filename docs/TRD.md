# Technical Requirements Document (TRD)

**Project:** DICOM-WebVR/3D  
**Baseline:** V1 local academic prototype

## 1. Architecture recommendation

Use a **modular monolithic Single Page Application (SPA)** with browser-side processing and one dedicated imaging-worker boundary. The app is one repository and one local runtime. Modules have clear responsibilities, but they are not independently deployed services.

Do not use microservices, serverless functions, PostgreSQL, Redis, Firebase, Docker, Kubernetes, or cloud storage in V1. They do not solve a requirement in this product and would create setup and maintenance work without improving the demo.

### Runtime architecture

```mermaid
flowchart TD
    U[User: desktop browser] --> UI[React + TypeScript UI]
    UI --> ZIP[ZIP import: fflate]
    ZIP --> DW[Web Worker: DICOM parse and volume assembly]
    DW -->|Validated CT volume + geometry| STORE[In-memory application state]
    STORE --> SLICE[2D axial canvas]
    STORE --> SW[Web Worker: HU mask + vtk.js Marching Cubes]
    SW -->|Mesh buffers + bounds| ADAPTER[VTK PolyData to Three BufferGeometry adapter]
    ADAPTER --> THREE[Three.js WebGL scene]
    THREE --> TOOLS[Orbit, clipping, landmarks and measurement overlays]
    UI --> EXPORT[PNG / STL export]
    DEMO[Local JSON: synthetic patient + mock medications] --> UI
```

### Trust boundary

- All image files originate from a user-selected local ZIP (V1 supports ZIP import only; see PRD FR-01), or, on the GitHub Pages build, from one of the two bundled CC0 synthetic sample ZIPs served from the app's own origin.
- All parsing and processing occur in the browser.
- The app contains no API client and no upload endpoint. Its only network request is a same-origin GET of a bundled sample ZIP (`src/features/dicom-import/bundledSamples.ts`), sent without credentials and only when the user clicks a sample.
- The local Vite server is a development server only; it does not receive DICOM uploads.
- Sample data is downloaded manually before the demonstration and then loaded from disk; the GitHub Pages build also offers the two CC0 phantoms as one-click samples (§10).

## 2. Technology stack

| Layer | Selected technology | Responsibility | Why it fits |
|---|---|---|---|
| Language | TypeScript (strict mode) | App and worker code | Static contracts across image metadata, voxel arrays, geometry, and UI state. |
| UI | React | Screens and reusable controls | Component model is familiar and well-supported by coding assistants. |
| Dev/build | Vite | Local development and bundling | Fast local feedback and straightforward worker bundling. |
| 3D rendering | Three.js | WebGL scene, meshes, camera, clipping, picking, overlays, STL export | Explicitly demonstrates web computer graphics and is suitable for interactive custom visualization. |
| Isosurface algorithm | `@kitware/vtk.js` | `vtkImageMarchingCubes` volume-to-polydata extraction | Designed for image-volume isosurfaces; avoids using Three.js's `MarchingCubes` metaball-oriented add-on as a medical volume algorithm. |
| DICOM parsing | `dicom-parser` | Parse Part 10 metadata and native Pixel Data | Small browser-oriented parser; adequate for the selected uncompressed synthetic fixtures. |
| ZIP handling | `fflate` | Extract DICOM instances from ZIP in a worker | Small dependency with typed-array support. |
| Background work | Web Workers | Parse, sort, assemble, threshold, and mesh large volumes | Keeps file and mesh processing away from the main UI thread. |
| Styling | CSS Modules + CSS custom properties | Layout and design system | Predictable styles without introducing a large component framework. |
| State | React `useReducer` + Context | Active case, volume status, controls, landmarks | V1 state is small enough not to justify an additional state package. |
| Unit/component tests | Vitest + React Testing Library | Utility, parser, reducer, and UI tests | Runs locally and works with Vite/TypeScript. |
| Browser tests | Playwright | Local end-to-end flows | Tests actual drag/drop, viewport behavior, controls, and export. |
| Lint/format | ESLint + Prettier | Consistency and static checks | Prevents style drift during AI-assisted edits. |
| Version control | Git + GitHub | Code history and backup | The repository is the source of truth; no hosted app is required. |

Use package versions that are mutually compatible at implementation time and commit `package-lock.json`. Do not copy version numbers from tutorials without checking package peer dependencies. Do not add a dependency without recording its purpose in this document and `rules.md`.

### Explicitly rejected alternatives

- **Microservices/serverless:** no independent server-side business capabilities exist in V1.
- **Firebase/Supabase/PostgreSQL:** no server persistence, accounts, or collaboration are needed.
- **Next.js:** SEO, SSR, and server routes do not help a local graphics workbench. Vite SPA is simpler.
- **Cornerstone3D as the primary renderer:** it is a strong medical viewer framework, but V1 is intentionally a focused custom graphics exercise and has a requirement to demonstrate Three.js. Do not add Cornerstone3D alongside the selected stack.
- **Three.js `MarchingCubes` addon as the image-volume algorithm:** that add-on is designed around a generated scalar field/metaballs; use vtk.js's `ImageMarchingCubes` for a `vtkImageData` volume.
- **A custom handwritten Marching Cubes table:** unnecessary algorithm risk for this course project when vtk.js provides a maintained image-volume filter.
- **Python at runtime:** not required. Python may be used optionally for offline fixture inspection, but the delivered app remains TypeScript/browser-only.

## 3. Development applications and tools

### Required

1. **Visual Studio Code** — main editor and terminal.
2. **Claude Code extension for VS Code** — primary AI coding assistant. It can inspect the workspace, make multi-file edits, run local commands, and present diffs for review. Keep the eight project documents in the repository and tell Claude to read them before each task.
3. **Node.js LTS and npm** — local build/test toolchain. Use the active LTS release compatible with the chosen Vite version.
4. **Git** — local version history. Use a GitHub repository if remote backup/collaboration is desired; the application itself does not depend on GitHub.
5. **Chrome or Edge desktop** — primary browser for local testing and the instructor demonstration.

### Useful, not required at runtime

- **3D Slicer** — inspect the selected DICOM ZIP independently, verify series geometry, compare slice order, and sanity-check orientation. It is an external validation tool, not a dependency of the web app.
- **Python + pydicom** — optional local script to inspect sample tags, count instances, and validate rescale/spacing values. It is not part of the application runtime.
- **Windsurf** — an alternative editor/agent environment. Do not use Windsurf and Claude Code simultaneously for the same task/session; choose one workspace agent to avoid conflicting edits.

### Recommended workflow

Use VS Code + Claude Code as the default. Use Claude Code's plan/review workflow for each milestone, inspect the diff, run the exact tests locally, and commit only after the checks pass. The terminal CLI can be used from the same repository when useful. Windsurf is an alternative, not an additional requirement.

## 4. Browser and machine assumptions

- Desktop browser with WebGL 2 support; Chrome/Edge is the acceptance target.
- Recommended viewport: 1440 × 900 or larger; minimum supported layout: 1280 × 800.
- A modern Apple Silicon or x64 laptop with 8 GB RAM minimum; 16 GB recommended for comfortable development and browser testing.
- GPU acceleration enabled in the browser.
- The application must show a clear error if WebGL 2 is unavailable.

## 5. DICOM input contract for V1

V1 deliberately supports a narrow, testable subset:

- DICOM Part 10 files (with the standard preamble and `DICM` marker).
- Modality `CT` and classic single-frame CT Image Storage instances.
- Uncompressed Explicit VR Little Endian transfer syntax (`1.2.840.10008.1.2.1`).
- Monochrome pixel data (`MONOCHROME1` or `MONOCHROME2`); implement inversion for `MONOCHROME1` in the 2D display pipeline.
- Integer pixel data with supported `BitsAllocated`/`BitsStored` combinations used by the approved fixtures (initial fixture target: 16 allocated, 12 stored).
- Per-instance Rescale Slope and Rescale Intercept. If absent or invalid, do not label the values HU; reject the study or mark HU thresholding unavailable. **V1 implementation (M1): reject the series.** A zero slope is invalid. A Rescale Type that is present and not `HU` is also rejected.
- One selected series at a time. If a ZIP contains several series, group by Series Instance UID and show a selection step. Do not combine series or contrast phases into a single volume.
- Each instance must have compatible dimensions and orientation. Use Image Position Patient and Image Orientation Patient to order the volume.

Out of scope: JPEG, JPEG-LS, JPEG 2000, RLE, deflated transfer syntaxes, enhanced multi-frame CT, DICOMDIR-driven import, DICOM SEG, RTSTRUCT, and arbitrary non-Part-10 raw files. Display a human-readable unsupported-transfer-syntax error. Do not silently render compressed bytes as pixels.

### Required tags

| Tag | Attribute | Use |
|---|---|---|
| (0008,0060) | Modality | Require `CT`. |
| (0020,000E) | Series Instance UID | Group instances into series. |
| (0008,0018) | SOP Instance UID | Uniqueness and diagnostics. |
| (0020,0032) | Image Position Patient | Physical origin of each image; slice ordering. |
| (0020,0037) | Image Orientation Patient | Row/column direction cosines and slice normal. |
| (0028,0030) | Pixel Spacing | Row and column spacing in mm. |
| (0018,0050) | Slice Thickness | Informational; not a substitute for measured inter-slice spacing. |
| (0028,0010)/(0028,0011) | Rows / Columns | Image dimensions. |
| (0028,0002)/(0028,0004) | Samples per Pixel / Photometric Interpretation | Validate grayscale image data. |
| (0028,0100)/(0028,0101)/(0028,0102)/(0028,0103) | Bits Allocated / Bits Stored / High Bit / Pixel Representation | Decode native integer pixels correctly. |
| (0028,1052)/(0028,1053) | Rescale Intercept / Rescale Slope | Convert stored values to modality values/HU for supported CT data. |
| (7FE0,0010) | Pixel Data | Native pixel bytes. |

The exact DICOM CT transformation is `output = stored value × Rescale Slope + Rescale Intercept`. Verify the Rescale Type where present; only label the result HU when the metadata and supported CT context justify HU.

## 6. Processing pipeline

### Stage A — Import and ZIP inspection

1. Accept `.zip` from file picker/drop zone.
2. Check compressed size against the V1 cap.
3. Extract entries in a worker using `fflate`.
4. Inspect candidate file contents, not only extensions. Ignore folders, README/LICENSE text, and non-DICOM entries (including macOS `__MACOSX/._*` AppleDouble entries, which have no `DICM` marker). Reject archives whose entries declare more than 1 GB uncompressed in total (ZIP-bomb guard).
5. Check DICOM Part 10 marker and parse metadata with `dicom-parser`.
6. Return structured parse errors by file index; do not dump patient tags into logs.

### Stage B — Series selection and validation

1. Group eligible instances by `SeriesInstanceUID`.
2. Keep only CT classic single-frame series.
3. Require compatible Rows, Columns, Pixel Spacing, orientation, bit layout, transfer syntax, and rescale semantics.
4. Calculate the slice normal from the two direction-cosine vectors in Image Orientation Patient.
5. Calculate each slice's position projected onto the normal; sort by that scalar, not filename or Instance Number.
6. Estimate inter-slice spacing from adjacent physical positions (M1: median gap along the normal). Volume assembly (M2) rejects irregular gaps (beyond max(0.001 mm, 1 % of the median)), duplicate positions and sheared/tilted stacks (slice origins more than 0.01 mm off the normal line); see schema.md §5.
7. Require at least 2 slices per series. Reject, at this stage and before any volume allocation, only series that exceed the voxel cap even at the maximum reduction (4× in-plane and 4× in slices).

### Stage C — Pixel decode and volume assembly

- Decode native uncompressed pixel data, respecting endianness, signedness, Bits Stored, High Bit, and Pixel Representation.
- Convert to HU per image using that image's slope and intercept.
- Store the volume in a typed array with a documented index convention (e.g. `index = x + columns * (y + rows * z)`).
- Preserve `dimensions`, `spacingMm`, `originLps`, and direction cosines as separate metadata.
- Convert DICOM LPS to the application's chosen scene coordinate convention once, in a tested geometry utility. Avoid ad hoc axis flips in individual components.

### Stage D — Threshold masks and Marching Cubes

- Run thresholding in a worker. Build a `Uint8Array` mask with inside/outside values.
- Presets are initial teaching values, not validated tissue classifiers:
  - Bone: ≥ 400 HU tissue connected to dense bone (≥ 650 HU), with enclosed marrow filled.
  - Contrast-enhanced arteries: 150–650 HU, tube-shaped, not part of or touching bone.
  - Custom: user-defined lower and upper HU bounds.
- Treat presets as adjustable because HU appearance depends on acquisition and contrast timing.
- Create `vtkImageData` with dimensions, spacing, origin and a scalar field. Run `vtkImageMarchingCubes` at the lower HU bound (see "Iso field" below).
- Convert vtk.js PolyData points and polygon indices to typed arrays suitable for Three.js `BufferGeometry`.
- Apply the volume's spatial transform, compute/normalize normals, calculate bounds, and reject empty/degenerate output.
- The `vtk.js` algorithm is used only for surface extraction; Three.js owns the visible scene and controls.

Implementation notes (M3, revised 2026-12-16; `src/features/surface-extraction/`):

- **Why a plain HU band is not enough (measured on both CC0 phantoms).** Thin bone and the blurred edge of bone fall in the arterial HU range through partial volume: on the head phantom, cortical-bone profiles ramp 186 → 819 HU across one voxel, and the sinus and orbital walls sit at 400–700 HU. Small vessels peak at only ≈ 250 HU (large ones plateau near 360 HU), so the old 250 HU lower bound broke the vessel tree into specks. On the chest phantom (1.5 mm pixels, 2.5 mm slices), the rib and vertebral cortex is 400–950 HU, marrow is ≈ 215–330 HU, and the arterial-phase kidney cortex is ≈ 180 HU. A plain 150–650 HU band therefore contains about 25 times more voxels than the final Arteries mask on the head phantom (307 209 vs 12 581), and on the chest phantom mostly ribs, vertebrae and kidneys.
- **Pipeline** (`structureMask.ts`, all filters optional and shown in the UI):
  1. **HU band** on the original HU (no smoothing, which would erase thin cortex at coarse slice spacing).
  2. **Bone, attached to dense bone** (`requireDenseBone`, Bone default). Band voxels are reached from ≥ 650 HU voxels through band voxels within 6 mm (26-connected geodesic growth). Thin bone is kept; free contrast-filled vessels, which never reach cortical density, are not. Enclosed marrow is then filled slice by slice (morphological closing with a 1-voxel in-plane bridge for broken cortex; holes ≤ 2 500 mm² with mean ≥ 80 HU). The brain is too large to qualify, and the spinal canal and foramina are fluid, so neither is filled.
  3. **Bone exclusion** (`excludeBone`, Arteries default). The same bone (≥ 650 HU, grown through ≥ 400 HU within 6 mm), dilated by a 1.5 mm partial-volume margin, with enclosed marrow filled, is removed from the band.
  4. **Vessel filter** (`tubularOnly`, Arteries default). Multi-scale Frangi vesselness for bright tubes (Frangi et al., MICCAI 1998) at σ = 0.9, 1.4, 2.2, 3.5 and 5.5 mm. Each scale is evaluated on a block-averaged copy, so σ spans at least 1.2 voxels and wide vessels cost little. The Hessian is interpolated trilinearly. Parameters are α = 0.5, β = 0.35 and c = 120 HU. A centredness weight exp(−ρ²/2γ²), with ρ = |σ∇I| / |σ²λ_max| and γ = 0.5, suppresses the flanks of blobs and plates, which otherwise mimic tubes. Voxels scoring above 0.08 seed vessels. Each seed then grows through the band by about its best scale, which restores the full cross-section. Bone-zone voxels are replaced by soft-tissue values first, so bone neither creates nor masks a response. Tuning, done on both phantoms: with β = 0.5 a uniform blob still scores ≈ 0.12; with c = 80 the renal cortex seeds vessels; with c = 150 small cerebral branches drop out.
  5. **Speck filter:** 26-connected components smaller than N voxels (default 50).
- **Iso field** (`buildIsoField`). Marching Cubes runs on a scalar field, not on the binary mask. Mask voxels lie above the contour (the lower HU bound) and all other voxels below it, so the surface encloses exactly the mask. At natural edges the field keeps the HU values, and the surface sits where the HU crosses the bound, between voxels, with no voxel staircase. Where a filter cut a structure (in-band voxels that are excluded), the field follows a blurred indicator of the excluded voxels (σ = 1 voxel). Cuts therefore end in rounded caps, not voxel-aligned blocks.
- **Mesh smoothing:** 10 iterations of Taubin λ|μ smoothing (λ = 0.5, μ = −0.53) on the local-frame points remove aliasing ripples without shrinkage. A unit test checks the radius of a sphere.
- **Padding:** the field has a one-voxel border below the contour, so structures touching the scan edge still give closed surfaces.
- **Local frame:** `vtkImageMarchingCubes` runs with origin 0, the volume spacing and identity direction (`computeNormals: false`, `mergePoints: true`). `surfaceMesh.ts` then applies the LPS affine itself (padded grid point i ↔ voxel i − 1), so vtk.js direction handling never matters. Normals are area-weighted from triangle winding and verified to point outward (sphere test). A left-handed frame flips the winding.
- **Contrast:** arteries are only bright on contrast-enhanced CT. When nearly no voxels are in the arterial band, the empty-result message says that a non-contrast scan cannot separate blood (≈ 40 HU) by HU.
- **Results with defaults (Node, single thread):**

  | Phantom | Arteries | Bone |
  |---|---|---|
  | Head | 12 581 voxels (10.2 mL), 34 k triangles, 2.6 s | 898 916 voxels, 709 k triangles, 2.0 s |
  | Chest | 51 044 voxels, 73 k triangles, 2.3 s | 152 573 voxels, 328 k triangles, 1.4 s |

  A 15 M-voxel volume takes 3.8 s (Arteries) and 3.1 s (Bone). Adding σ = 20 HU Gaussian noise to the head phantom changes the Arteries mask by < 1 %. The browser runs all of this in the worker, with no main-thread long task (e2e).
- **Bundles:** only the surface worker imports vtk.js (`extractSurface.ts`). The UI imports types and helpers from the vtk-free `surfaceParams.ts`. `vtkImageMarchingCubes` calls `console.time("mcubes")`, which prints only a duration.
- **Cancellation:** terminating the worker is the only way to stop a running pass. The protocol is in schema.md §6.

### Stage E — Viewer and measurements

- Axial viewer: render the selected slice into a Canvas 2D buffer with current window/level and MONOCHROME inversion as needed.
- 3D viewer: `WebGLRenderer`, `Scene`, `PerspectiveCamera`, meshes, `OrbitControls`, ambient/directional lighting, and orientation helper.
- Clipping: use Three.js clipping planes with renderer local clipping enabled. V1 clipping is a visual cutaway, not a closed/capped cut surface.
- Landmark placement: map the clicked pixel plus slice index through the volume affine to patient/world coordinates.
- Distance: calculate the straight-line Euclidean distance in world millimetres between selected landmarks. Label it `Landmark distance`, not `tumour-vessel clearance`.

Implementation notes (M4, `src/features/viewer-3d/`):

- `SceneController` (plain Three.js, no React) owns the scene, a `PerspectiveCamera` (35°), ambient light plus a camera-attached directional head-light, `OrbitControls` (left-drag orbit, wheel zoom, right-drag pan, damping off), a subdued `GridHelper` below the volume, and a bottom-left orientation inset (arrows and letters L / S / A, rotated with the camera).
- One `Mesh` per `SurfaceMesh`. `BufferGeometry` uses the worker's LPS position, normal and index arrays without copying; `MeshStandardMaterial` is double-sided (ready for clipping in M5). The model group applies the single LPS → scene transform (schema.md §5).
- Frames render only on demand: on control changes, resize, or surface/visibility changes. There is no animation loop. Reset view (button or double-click) restores the anterior framing of the whole volume.
- Removing or regenerating a surface disposes its geometry and material. `dispose()` (on workbench unmount: Clear Case or a new import) releases all surfaces, the grid, the inset textures and the controls, then calls `renderer.dispose()` and `forceContextLoss()`. e2e checks that `renderer.info.memory` stays constant across regenerations and that a second import renders correctly.
- `Viewport3D` is loaded lazily (`React.lazy`), so Three.js (~575 kB) is not in the initial bundle (~250 kB). In development only, it exposes `window.__dicomWebvrScene` (scene counts, GPU memory counts, and a pixel sample read with `readPixels` straight after a render) for the e2e suite. The hook carries no patient data and does not exist in production builds.
- Layout: the app shell's main row is `minmax(0, 1fr)` and its children have explicit grid rows. Without this, the hidden desktop notice shifted auto-placement, and the workbench grew with the side-panel content, resizing the 3D canvas.

Implementation notes (M5, `src/features/viewer-3d/clipping.ts`, `src/features/measurement/`):

- Clipping: one plane, chosen from the three anatomical planes. The settings (`axis`, `removeSide`, `offsetMm` from the volume centre, clamped to the volume extent) are converted to the scene by `clippingPlaneInScene` through the same LPS → scene transform. A plane is set on the surface materials only (`clippingPlanes`, `renderer.localClippingEnabled = true`), so landmarks, the measurement line and labels are never clipped. A faint cyan quad with an outline shows where the plane is. There is still no capping.
- Landmarks: "Add landmark" toggles placement mode (Esc exits). A click on the axial canvas maps to the integer pixel under the cursor, then through `voxelToLps` to `worldLpsMm`. The canvas and the SVG marker overlay share one stage box sized to the slice's physical aspect ratio. This prevents letterboxing, which would otherwise offset the click-to-pixel mapping. Markers show on their own slice in 2D and as always-on-top amber spheres with text labels in 3D. The list (left panel) supports select, rename, delete and jumping to the landmark's slice.
- Distance: a new landmark is auto-selected (the newest two are kept), so placing two points gives a distance at once. The distance is derived from LPS coordinates (`measurementForSelection`), never from scene units or screen pixels. It is unchanged by camera movement (checked in e2e), and the right panel labels it as a manual straight-line distance, not an automated or clinical measurement. A dashed line with a midpoint label joins the pair in 3D.
- Bundling: `sceneCoordinates.ts` must stay free of three (the panels import it). The Three.js `Matrix4` form lives in `sceneMatrix.ts`.

Implementation notes (M6, `src/features/case-context/`, `src/features/export/`):

- Case context: bundled JSON validated at load (schema.md §3). The top bar shows the synthetic alias; the right panel shows a read-only Case context section headed `Synthetic data — demonstration only`, with fictional case fields and the mock medication table. It is isolated from the imaging pipeline.
- PNG export (`SceneController.exportPng`): renders and copies the WebGL canvas into a 2D canvas in the same task, so `preserveDrawingBuffer` stays off. It adds the academic notice band and encodes with `canvas.toBlob`. HTML overlays (hint, status chips) are not included; the orientation inset is.
- STL export: a small binary writer (`stl.ts`, no exporter dependency) works directly on the stored LPS mesh arrays, so the scene transform never leaks into the file. File size is 84 + 50 × triangles bytes (Bone, ~804 k triangles, ≈ 40 MB). It is written on the main thread; its timing is to be recorded with the M7 benchmark.
- Privacy check (e2e `exports.spec.ts`): reads Patient Name/ID/Birth Date, Other IDs, institution and referring physician (and name components) from the local fixture. It asserts that none appear in the page text, the PNG bytes or the STL header. The values are compared only and never logged. This spec needs no development hook and also runs against the production build.

## 7. Performance and memory controls

- V1 maximum compressed ZIP: 200 MB.
- V1 maximum voxels: 15 million (`rows × columns × slices`). Larger series are reduced on import by block averaging (`downsampling.ts`): the smallest in-plane factor (1–4) is chosen first, then a slice factor (1–4) only if needed. Each output voxel is the mean of the source HU in its block, so thresholds keep their HU meaning. The origin moves to the centre of the first block and spacing grows by the factor, so LPS positions and distances stay exact. Slices are decoded one at a time into a scratch buffer, so memory stays close to the output size. Example: 512 × 512 × 150 (39.3 M) becomes 256 × 256 × 150 (9.8 M). The workbench shows a "Reduced resolution" notice and the source size.
- Process one volume at a time.
- Use workers for extraction/parsing, volume assembly, thresholding, and mesh generation.
- Transfer `ArrayBuffer` ownership between worker and main thread when safe; avoid unnecessary copies of multi-million-element buffers.
- Keep the original HU volume only while a case is open. Dispose of mesh geometry/materials, workers, canvas resources, and object URLs on clear/unmount.
- Do not recompute a mesh on every slider pixel. Debounce slider updates and provide an explicit `Apply` action or a short debounce (e.g. 250–400 ms).
- Optional V1 optimisation: downsample by factor 2 for a fast preview, then generate the final mesh at full resolution. Do this only after a correct full-resolution pipeline exists.

Measured controls (M7, reference machine; see the tracker's benchmark log):

- Repeated import → generate both surfaces → Clear Case cycles (e2e `cleanup.spec.ts`, 5 cycles) are measured as JS heap plus ArrayBuffer backing stores after a forced GC (CDP `Runtime.getHeapUsage`). On the dev server the figures are about 7 MB at the welcome screen, about 71 MB loaded and about 17 MB after each clear. The difference to the baseline is a fixed, one-time amount (the same byte count after the first and second clear: the lazily loaded viewer and browser-side caches), not case data. Growth across cycles stays under 1 MB. All workers are terminated and no canvas remains after each clear.
- Static network guard (`tests/integration/noNetwork.test.ts`): no network API or remote URL in `src/`, and none in `dist/` after a build. Only inert XML-namespace, React error-doc and licence-credit strings are allowed. The one exception is the bundled-sample loader: exactly one `fetch` in the bundle, built from the Vite base path and `samples/` (checked in source and in `dist/`). The Vite modulepreload polyfill (the bundle's only `fetch`, for same-origin chunks) is disabled because Chrome/Edge support modulepreload natively. At runtime, the demo-path spec aborts and fails on any request to a non-local origin, and every other e2e spec records such requests.

## 8. Application state and persistence

There is no backend and no database in V1. The app uses in-memory React state plus local JSON fixtures for fictional patient and mock medication context. Do not use `localStorage` for DICOM bytes. A reload clears the case. PNG/STL exports are initiated by the user and downloaded locally.

## 9. Testing and quality strategy

### Unit tests (Vitest)

- ZIP candidate filtering and DICOM marker detection.
- Transfer syntax validation.
- Signed and unsigned stored pixel decoding.
- Rescale slope/intercept to HU conversion.
- Slice sorting from Image Position/Orientation.
- Spacing and affine coordinate conversion.
- Threshold mask inclusion/exclusion.
- Non-empty mesh conversion and physical bounds.
- Landmark coordinate conversion and Euclidean distance.
- `MONOCHROME1` display inversion.
- Error handling for mixed series, missing geometry, unsupported transfer syntax, inconsistent dimensions, too many voxels, and malformed ZIP.

### Component tests

- Drop zone/file-picker states.
- Series selection panel.
- Slice viewer controls.
- Threshold preset and visibility controls.
- Landmark list and measurement readout.
- Case-context disclaimer.

### Local end-to-end tests (Playwright)

- Launch the local Vite app.
- Load the primary synthetic dataset fixture (the dataset ZIP may be available locally to the test through a path configured in the test environment; do not commit it; the GitHub Pages build downloads the CC0 ZIPs itself, see §10).
- Assert study summary, slice navigation, mesh generation, surface visibility, clipping control, landmark creation, measurement readout, and export triggers.
- Assert an unsupported file produces a friendly error.
- Assert no application network requests are made for patient/image uploads.

### Manual acceptance

- Open the same fixture in 3D Slicer as a comparison tool.
- Confirm orientation, dimensions, slice order, and approximate spacing.
- Run the demo in Chrome/Edge on the reference Mac.
- Test Clear Case and reload to confirm memory/state reset.

## 10. Local setup and commands

Proposed scripts (final names should be kept consistent in `package.json`):

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run build
npm run preview
npm run test:e2e:prod   # build, then the hook-free e2e specs against `vite preview` (port 4173)
npm run benchmark       # build, then the opt-in benchmark (T-033); BENCHMARK_OUT=<file> saves JSON
```

E2e layout (M7). `playwright.config.ts` runs every spec on the dev server, including the pixel/scene checks that use the development-only `window.__dicomWebvrScene` hook. `playwright.preview.config.ts` runs the specs that need no hook against the production build, serially: workbench, surfaces, exports, import errors, cleanup, demo path, bundled samples (when `public/samples/` holds the ZIPs) and benchmark. The local fixtures come from `DICOM_PRIMARY_ZIP` / `DICOM_SECONDARY_ZIP` (default `sample-data/`). Specs that need a missing fixture are skipped. The import-error specs build their synthetic ZIPs in memory and always run.

`npm run dev` should bind to localhost for local development. Do not expose the dev server to the public network for the course demo. `npm run preview` is for checking the static production build locally, not for deploying it.

Static hosting (GitHub Pages). `.github/workflows/deploy-pages.yml` runs typecheck, lint and unit tests on every push to `main`, builds with `BASE_PATH=/<repo>/` (Vite `base`; default `/` for dev, preview and tests) and publishes `dist/` to GitHub Pages. The hosted copy is the same static bundle: no backend, upload, telemetry or third-party request; DICOM ZIPs are opened from the visitor's own disk and processed in their browser. Before the build the workflow runs `npm run samples:fetch` (`scripts/fetch-samples.sh`). This downloads the two CC0 phantoms from the original source into `public/samples/` (ignored by Git) and fails if a SHA-256 differs from the pinned value. Vite lists the ZIPs present in `__BUNDLED_SAMPLES__`, and the welcome screen shows one-click buttons only for those, so a build without them looks as before. Visitors can still open their own ZIP. `bundledSamples.spec.ts` (production e2e) checks both samples when they are present.

## 11. Suggested repository structure

```text
dicom-webvr-3d/
├── docs/
│   ├── PRD.md
│   ├── TRD.md
│   ├── user-journey.md
│   ├── design.md
│   ├── schema.md
│   ├── implementation-plan.md
│   ├── tracker.md
│   └── rules.md
├── sample-data/                 # ignored by Git; local downloaded ZIPs only
├── src/
│   ├── app/                     # app shell, routes/views, providers
│   ├── components/              # shared UI components
│   ├── features/
│   │   ├── dicom-import/
│   │   ├── series-selection/
│   │   ├── slice-viewer/
│   │   ├── volume-processing/
│   │   ├── viewer-3d/
│   │   ├── measurement/
│   │   └── case-context/
│   ├── workers/                 # DICOM and mesh workers
│   ├── data/                    # synthetic patient + mock medication JSON
│   ├── styles/                  # tokens and global styles
│   ├── types/                   # shared domain types
│   └── utils/                   # geometry, HU, validation helpers
├── tests/
│   ├── fixtures/
│   ├── unit/
│   └── e2e/
├── .claude/                     # optional project instructions/config
├── .gitignore
├── package.json
├── package-lock.json
├── tsconfig.json
└── vite.config.ts
```

## 12. Dependency policy

Required runtime packages: `react`, `react-dom`, `three`, `@kitware/vtk.js`, `dicom-parser`, and `fflate`. Development/test packages: `vite`, `typescript`, `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@playwright/test`, `eslint`, and `prettier` (plus required React/Vite plugins).

Supporting development packages added in M0 (development-only; none ship in the browser bundle):

| Package | Purpose |
|---|---|
| `@vitejs/plugin-react` | React JSX transform and Fast Refresh for Vite. |
| `@types/react`, `@types/react-dom`, `@types/three`, `@types/node` | Type definitions for strict TypeScript (React, Three.js, and Node for config/e2e files). `dicom-parser` and `@kitware/vtk.js` ship their own types. |
| `jsdom` | DOM environment for Vitest component tests. |
| `@testing-library/dom`, `@testing-library/jest-dom` | Peer of React Testing Library; DOM assertion matchers. |
| `@playwright/test` | Playwright test runner (the `playwright` entry above). E2E runs against the installed Chrome channel, so no extra browser download is required. |
| `@eslint/js`, `typescript-eslint`, `globals` | ESLint flat config with type-aware TypeScript rules. |
| `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh` | React hook-rule and Fast Refresh safety checks. |
| `eslint-config-prettier` | Disables ESLint formatting rules that conflict with Prettier. |

`dicom-parser`'s UMD bundle calls `require("zlib")` only to inflate the Deflated transfer syntax, which V1 rejects. Vite replaces `zlib` with its browser stub; the bundled import worker was verified to build (M1). The typings declare only named exports while Node ESM exposes the API as `default`, so all access goes through `src/features/dicom-import/dicomParserAdapter.ts`.

Known audit note (M0): `npm audit` reports 3 moderate advisories in `glob` reached through `shelljs`, a Node-side build-tool dependency of `@kitware/vtk.js`. It is not executed in the browser bundle and has no upstream fix at the time of writing. Re-check when upgrading vtk.js.

Web Workers are module workers created with `new Worker(new URL('./name.worker.ts', import.meta.url), { type: 'module' })`. Worker entry files (`src/**/*.worker.ts`) are type-checked with the WebWorker lib via `tsconfig.worker.json` and must stay thin shells over pure, unit-tested functions. The import worker keeps one session (`createImportSession`): `inspect-zip` retains the eligible series' instances so the user can pick a series without re-reading the ZIP, and `build-volume` assembles the chosen series, transfers the HU buffer and releases the retained bytes. The main thread talks to it only through `ImportWorkerClient` (one job ID per request; a new request or Clear Case supersedes the pending one). Protocol table: schema.md §6.

Do not add UI component libraries, router packages, state libraries, chart packages, backend SDKs, or authentication packages unless a documented requirement appears. Prefer browser-native APIs and small local components.

## 13. Key references

- DICOM PS3.3 CT Pixel Value Transformation: https://dicom.nema.org/medical/dicom/2024d/output/chtml/part03/sect_C.8.15.3.10.html
- `dicom-parser`: https://github.com/cornerstonejs/dicomParser
- vtk.js ImageMarchingCubes: https://kitware.github.io/vtk-js/api/Filters_General_ImageMarchingCubes.html
- vtk.js volume rendering capabilities: https://kitware.github.io/vtk-js/api/Rendering_Core_Volume.html
- Three.js docs: https://threejs.org/docs/
- fflate: https://github.com/101arrowz/fflate
- Primary synthetic data source: https://www.innerscene.com/tools/library/3d-parts/head-and-neck-ct-angiogram-phantom-with-a-7-mm-aneurysm-at-t-760e55a2
- Primary data technical manifest: https://www.innerscene.com/samples/SOURCES.md
- Secondary synthetic data source: https://www.innerscene.com/tools/library/3d-parts/chest-and-abdomen-ct-angiogram-phantom-132-slices-2-5-mm-apa-5d78c301
- Optional additional synthetic CT fixture: https://www.charruasoft.com/dicom-samples/
- Claude Code overview: https://code.claude.com/docs/en/overview
