# Project Tracker

**Project:** DICOM-WebVR/3D  
**Baseline:** V1 documentation approved; M0 and M1 complete  
**Last updated:** 2026-12-16

## 1. Status legend

- **Not started** — no implementation yet.
- **In progress** — actively being implemented.
- **Blocked** — waiting on a prerequisite or unresolved technical issue.
- **Done** — acceptance criteria met and tests/evidence recorded.

## 2. Milestone status

| Milestone | Status | Exit evidence |
|---|---|---|
| M0 — Repository and environment | Done | Scaffold, scripts, typecheck/lint/test/build/e2e pass locally (2026-12-16). Initial commit `3c22a59`. |
| M1 — Dataset validation and DICOM parser | Done | Both fixtures validated independently (pydicom). Integration test: primary ZIP → 200 instances, 1 eligible CT series; secondary → 132, 1 eligible. Same result from the real worker in Chrome (e2e). Unsupported inputs fail with explicit messages (unit tests). |
| M2 — Volume reconstruction and 2D viewer | Done | Integration test: primary ZIP → `CtVolume` 192×232×200, spacing 0.9/0.9/1.0 mm, origin (−85.95, −97.95, −89.5), HU min/max, 6 voxel probes, sum and mean all equal the independent pydicom reference. e2e: real file input → workbench, wheel/slider/preset change the rendered slice, no external requests. |
| M3 — Threshold masks and Marching Cubes | Done | Integration: primary phantom → Arteries ≈ 48 k triangles (≈ 12 mL, below the skull vertex), Bone ≈ 804 k triangles (> 20× the mask voxels); the bone-edge guard removes > 90 % of shell voxels. e2e (dev and production build): both surfaces are generated in the worker, the slice viewer stays usable, and the longest main-thread task is < 200 ms (probe self-checked). |
| M4 — Three.js workbench | Done | e2e (Chrome): Arteries and Bone render (pixel coverage increases); orbit, zoom and pan change the image; Reset view and double-click restore it exactly; hiding Bone gives exactly the Arteries-only image; two regenerations leave `renderer.info.memory` unchanged; Clear Case removes the canvas and hook, and a second import renders identically; no console errors or external requests. Unit: LPS → scene rotation and inverse, mesh placement, disposal of every resource. |
| M5 — Clipping and measurements | Done | Clipping and physical landmark distance verified (unit, e2e). |
| M6 — Context and exports | Done | Synthetic case panel, PNG and STL export; no DICOM identity in UI or exports (e2e, also on the production build). |
| M7 — Robustness and local QA | Not started | Error suite, e2e, performance and cleanup checks. |
| M8 — Demo and presentation | Not started | Rehearsed demo and slides. |

## 3. Feature tracker

| ID | Feature / task | Status | Notes / evidence |
|---|---|---|---|
| T-001 | Create Vite React TypeScript project | Done | Hand-scaffolded (Vite 8, React 19, TS 6 strict). Split tsconfigs: app (DOM), worker (WebWorker lib), node. Module-worker support proven by `ping.worker.ts`. `npm run typecheck` and `npm run build` pass; the worker is emitted as its own chunk. |
| T-002 | Configure ESLint and Prettier | Done | ESLint 10 flat config, type-aware typescript-eslint, `no-explicit-any` and `no-console` (warn/error allowed). Probe file confirmed rules fire. `docs/` excluded from Prettier. `npm run lint` and `npm run format:check` pass. |
| T-003 | Configure Vitest and Testing Library | Done | Vitest 5 + jsdom + RTL + jest-dom. `npm run test`: 2 files, 3 tests passed. |
| T-004 | Configure Playwright | Done | `@playwright/test` against installed Chrome channel; dev server on 127.0.0.1:5173. `npm run test:e2e`: 1 passed (title, disclaimer, worker `Available`, zero external requests). |
| T-005 | Download primary synthetic aneurysm phantom | Done | `sample-data/CTA_HEAD_PHANTOM.zip` (git-ignored); source, licence, size, SHA-256 in `sample-data/README.md`. |
| T-006 | Download secondary chest/abdomen phantom | Done | `sample-data/CT_CHEST_ABDOMEN_PHANTOM.zip` (git-ignored); recorded in `sample-data/README.md`. |
| T-007 | Validate sample transfer syntax and geometry independently | Done | pydicom 3.0.2 (local `.venv-tools`): both series Explicit VR LE, CT Image Storage, 16/12/11 unsigned, MONO2, slope 1 / intercept −1024 / HU, uniform 1.0 mm and 2.5 mm gaps; `IM0001` is the highest slice. 3D Slicer not used. |
| T-008 | Implement ZIP extraction worker | Done | `zipExtraction.ts` + `import.worker.ts`: size cap, ZIP signature, corrupt archive, 1 GB uncompressed guard. Verified in Chrome by e2e; production worker bundle builds. |
| T-009 | Detect DICOM Part 10 files | Done | `part10.ts`: preamble + `DICM` by content; README and `__MACOSX` entries ignored. |
| T-010 | Parse required DICOM metadata | Done | `dicomHeader.ts` via `dicomParserAdapter.ts`. Patient tags are never read; tests assert a synthetic patient name never reaches results. |
| T-011 | Group series and selection UI | Done | `seriesGrouping.ts` (never merges series) + `SeriesSelectionScreen` (shown only when > 1 series is eligible; one radio choice; warning against combining phases). Routing covered by reducer tests; no multi-series fixture exists, so the screen itself has no rendered/e2e test yet (M7). |
| T-012 | Validate supported transfer syntax | Done | `instanceValidation.ts`: names the unsupported UID; encapsulated Pixel Data also rejected. |
| T-013 | Decode native CT Pixel Data | Done | `pixelDecode.ts`: explicit LE byte assembly, Bits Stored mask, two's-complement sign extension; truncated data rejected. |
| T-014 | Apply Rescale Slope/Intercept | Done | Per slice; `huData` Float32 is never windowed (`windowLevel.ts` writes a separate RGBA buffer). |
| T-015 | Sort slices using patient geometry | Done | `volumeGeometry.ts` `orderSlices`: IPP·n ascending; rejects duplicate, irregular and sheared stacks. Test fixtures use reversed file names. |
| T-016 | Assemble `CtVolume` and geometry | Done | `assembleVolume.ts` in the import worker (`build-volume`), HU buffer transferred; 15M voxel cap checked before allocation. |
| T-017 | Build axial slice viewer | Done | `AxialSliceViewer`: wheel (one slice per notch, reducer-relative), slider, slice position in mm, HU at cursor, 4 presets + numeric W/L, MONOCHROME1 inversion. 3D panel is an explicit placeholder until M4. |
| T-018 | Implement HU threshold masks | Done | `thresholdMask.ts`: inclusive band, zero-padded, optional bone-edge guard and speck removal; `thresholdPresets.ts`. |
| T-019 | Integrate vtk.js ImageMarchingCubes | Done | `marchingCubes.ts` in `surface.worker.ts`; closed, genus-0 sphere test; cancellation by worker termination. |
| T-020 | Convert vtk PolyData to Three BufferGeometry | Done | `surfaceMesh.ts` arrays → `BufferGeometry` in `SceneController` (no copy); single LPS → scene transform in `sceneCoordinates.ts`. |
| T-021 | Build Three.js scene and camera controls | Done | `SceneController` + lazy `Viewport3D`: orbit / zoom / pan, Reset view and double-click, orientation inset, grid, render on demand, WebGL-unavailable state. |
| T-022 | Add surface visibility toggles | Done | `Show <structure> in 3D` checkbox with colour swatch and name; `hiddenPresetIds` state; “All surfaces hidden” state. |
| T-023 | Add visual clipping plane | Done | Axial/coronal/sagittal plane, side and mm offset; surfaces only; plane cue; uncapped. |
| T-024 | Add landmark placement from axial slice | Done | Pixel + slice → `worldLpsMm` through the volume affine; list with rename/delete/jump; 2D and 3D markers. |
| T-025 | Add landmark distance measurement | Done | Derived from LPS; 3D dashed line; unchanged after orbiting (e2e); honest label. |
| T-026 | Add synthetic patient JSON | Done | `demo-patients.json`, validated at load; alias `Synthetic Case A` in the top bar and context panel; e2e checks no fixture identity value appears. |
| T-027 | Add mock medication JSON/context panel | Done | `demo-medications.json`; read-only table under `Synthetic data — demonstration only`; prescribing/identity keys rejected by the loader. |
| T-028 | Add PNG export | Done | `Export PNG` in the 3D toolbar; view plus academic notice band; no text/EXIF chunks (e2e). |
| T-029 | Add STL export | Done | `Export STL` per surface; binary, LPS mm, fixed academic header, outward facets; size/count/bounds checked (e2e). |
| T-030 | Implement Clear Case and cleanup | In progress | Done: import and surface workers terminated; reducer reset; Three.js scene, renderer and context disposed (unit + e2e). Export object URLs revoked after 10 s and on Clear Case/new import (M6, unit). Remaining: final M7 memory check. |
| T-031 | Add negative/error tests | In progress | Import-stage errors covered (non-ZIP, corrupt, size caps, no DICOM, unreadable, MR, compressed, multi-frame, missing rescale/geometry, mixed geometry, duplicates, voxel cap). Volume-stage errors covered (truncated Pixel Data, irregular gaps, duplicates, shear, degenerate orientation, unknown series); non-ZIP via real UI (e2e). |
| T-032 | Add Playwright demo path | Not started | Local browser, primary fixture. |
| T-033 | Record performance benchmark | Not started | Machine/browser/dataset/timings. |
| T-034 | Rehearse and capture demo backup | Not started | Screenshots and slide outline. |

## 4. Current blockers and decisions

| Item | Status | Resolution |
|---|---|---|
| Product purpose | Resolved | Academic demonstration only. |
| Runtime/deployment | Resolved | Local browser only; no hosted backend. |
| Modality | Resolved | CT-only V1; MRI deferred. |
| Main demo data | Resolved | Synthetic 7 mm head CTA aneurysm phantom, CC0. |
| Second dataset | Resolved | Synthetic chest/abdomen CTA phantom, CC0. |
| Three.js requirement | Resolved | Three.js scene; vtk.js surface extraction. |
| DICOM syntax scope | Resolved | Header of `sample-data/IM0001.dcm` shows `DICM`, CT Image Storage, transfer syntax `1.2.840.10008.1.2.1`, MONOCHROME2, 0.9\\0.9 mm, intercept -1024. All 200 + 132 instances confirmed in T-007 (M1). |
| Browser performance | Pending measurement | Benchmark on the actual reference laptop/browser. |
| Import input | Resolved | ZIP-only (PRD FR-01). TRD trust-boundary wording corrected. Fixtures are the user-provided Finder ZIPs in `sample-data/`. |
| Landmark UI placement | Resolved | Follow `design.md`: landmark list in left panel, distance readout in right panel. `user-journey.md` aligned. |
| `SeriesSummary` widened (M1) | Resolved | `modality`/`transferSyntaxUid` → string, `estimatedSliceSpacingMm` → `number \| null` so ineligible series can be explained; schema.md updated. |
| Layout grew with side-panel content (M4) | Resolved | The hidden desktop notice shifted grid auto-placement, so `<main>` sat in an `auto` row and the canvas resized whenever a panel grew. Fixed with explicit rows and `minmax(0, 1fr)`; caught by the visibility pixel test. |
| Arterial partial-volume shells (M3) | Resolved | Measured: 91 % of 250–550 HU voxels touch bone. Added an optional, visible `Exclude bone edges` guard (default on for Arteries) and speck removal, within the PRD §risk mitigation (“optional small-component filtering”). Documented in TRD Stage D. |
| `CtVolume.photometricInterpretation` (M2) | Resolved | Added so MONOCHROME1 can be displayed inverted without touching HU; schema.md updated with the import worker protocol. |
| npm audit (3 moderate) | Accepted | `glob` via `shelljs` (vtk.js build-tool dependency); not in browser bundle; no upstream fix. Recorded in TRD §12. |

## 5. Session log

| Date | Work completed | Tests run | Next task |
|---|---|---|---|
| 2026-12-16 | Project scope, architecture, synthetic datasets, and eight-document baseline defined. | Documentation research only; application not yet implemented. | M0 repository scaffold, then M1 parser spike. |
| 2026-12-16 | M0: Vite/React/TS strict scaffold, ESLint/Prettier, Vitest/RTL, Playwright, module-worker support, modular folder structure, `.gitignore` excluding sample DICOM. TRD §12 dev-deps recorded; ZIP-only and landmark-layout decisions applied. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run format:check` ✓, `npm run test` ✓ (3/3), `npm run build` ✓, `npm run test:e2e` ✓ (1/1). Not run: fresh-clone install (no commit yet). | M1 parser spike. |
| 2026-12-16 | M1: datasets validated with pydicom; `sample-data/README.md`; ZIP extraction, Part 10 detection, dicom-parser header reading, V1 instance validation, series grouping/eligibility, typed import worker; synthetic in-memory DICOM builder for tests. schema.md (`SeriesSummary`) and TRD (rescale/ZIP-bomb/min-slice rules, dicom-parser notes) updated. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run test` ✓ (59/59 incl. 2 local-fixture integration tests that ran, not skipped), `npm run build` ✓, `npm run test:e2e` ✓ (2/2). Worker production bundle probe ✓. | M2: pixel decoding, per-slice HU, geometry sort, `CtVolume`, axial viewer; series selection UI. |
| 2026-12-16 | M2: native pixel decoding and per-slice HU, geometry-based slice ordering with regularity/shear checks, `CtVolume` assembly in the worker (`build-volume`, transferred buffer), worker client with job IDs, reducer/provider/controller, Welcome/Import, Series selection and Workbench screens, axial viewer with W/L. schema.md (`CtVolume`, AppState, worker protocol, assembly rules) and TRD updated. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run test` ✓ (115/115 incl. 3 local-fixture integration tests that ran, not skipped), `npm run build` ✓, `npm run test:e2e` ✓ (4/4). | M3: HU threshold masks and vtk.js Marching Cubes in a worker. |
| 2026-12-16 | M3: HU band masks (padded, bone-edge guard, speck filter), vtk.js Marching Cubes in a dedicated surface worker with LPS conversion, outward normals and validation; surface worker client with cancellation by termination; threshold/surface state; Structures panel (presets, HU band, generate/cancel, empty/error states, mesh statistics). Main bundle kept free of vtk.js. schema.md (`SurfaceMesh`, `ThresholdSettings`, surface status, surface worker protocol) and TRD Stage D notes updated. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run test` ✓ (151/151 incl. 4 local-fixture integration tests that ran), `npm run build` ✓, `npm run test:e2e` ✓ (5/5), plus surfaces/workbench e2e against `vite preview` (production build) ✓ (3/3). | M4: Three.js workbench (scene, LPS→scene adapter, meshes, visibility, camera reset, dispose). |
| 2026-12-16 | M4: LPS → scene utility; `SceneController` (camera, lights, OrbitControls, grid, orientation inset, one mesh per surface, render on demand, full disposal); lazy `Viewport3D` with Reset view, interaction hint, generating/empty/hidden/WebGL-unavailable states, dev-only e2e hook; visibility toggles; shell layout fix; inline favicon (removes a 404). schema.md (scene convention, `hiddenPresetIds`) and TRD Stage E notes updated. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run test` ✓ (166/166, incl. 4 local-fixture integration tests), `npm run build` ✓, `npm run test:e2e` ✓ (6/6), workbench and surfaces e2e against the production build ✓ (3/3). Not verified in production: pixel output (the hook is dev-only). | M5: clipping plane, landmarks on the axial slice, landmark distance. |
| 2026-12-16 | M5: visual clipping plane (anatomical axis, side, offset; surfaces only, with plane cue); landmark mode on the axial slice with SVG markers and a physical-aspect stage (fixes letterbox offset in pixel mapping); landmark list (select/rename/delete/jump); derived LPS distance with 3D dashed line and labels; `sceneMatrix.ts` split keeps three out of the main bundle. schema.md (`Landmark` mapping, derived `DistanceMeasurement`, `ClippingSettings`, `landmarkMode`) and TRD Stage E notes updated. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run test` ✓ (191/191), `npm run build` ✓ (main 261 kB, Viewport3D 581 kB), `npm run test:e2e` ✓ (7/7, incl. new measurements spec), workbench and surfaces e2e against the production build ✓ (3/3). Not verified in production: clipping/landmark pixels (the hook is dev-only). | M6: synthetic case context and exports (PNG/STL). |
| 2026-12-16 | M6: synthetic case and mock medication JSON with a validating loader; synthetic alias in the top bar; read-only Case context panel; `Export PNG` (view + academic notice band, no metadata chunks); per-surface binary `Export STL` (LPS mm, fixed header, outward facets); export object URLs revoked on timer and on Clear Case. schema.md (fixture validation, export formats, cleanup) and TRD Stage E notes updated. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run test` ✓ (209/209), `npm run build` ✓ (main 267 kB, Viewport3D 582 kB), `npm run test:e2e` ✓ (8/8, incl. new exports spec: 5 fixture identity values checked, none in UI/PNG/STL), workbench, surfaces and exports e2e against the production build ✓ (4/4). | M7: robustness, performance and local QA. |

## 6. Update rules

At the end of every coding session:

1. Update feature statuses based on actual evidence, not intention.
2. Record test commands and results.
3. Record blockers and any architecture decisions that changed.
4. Add a dated session-log row.
5. Update the matching requirement or schema document if behavior/fields changed; do not silently let docs drift.
