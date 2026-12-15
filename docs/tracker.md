# Project Tracker

**Project:** DICOM-WebVR/3D  
**Baseline:** V1 documentation approved; M0 scaffold complete  
**Last updated:** 2026-12-16

## 1. Status legend

- **Not started** — no implementation yet.
- **In progress** — actively being implemented.
- **Blocked** — waiting on a prerequisite or unresolved technical issue.
- **Done** — acceptance criteria met and tests/evidence recorded.

## 2. Milestone status

| Milestone | Status | Exit evidence |
|---|---|---|
| M0 — Repository and environment | Done | Scaffold, scripts, typecheck/lint/test/build/e2e pass locally (2026-12-16). Initial git commit not yet made: awaiting user approval. |
| M1 — Dataset validation and DICOM parser | Not started | Primary fixture validated; metadata tests pass. |
| M2 — Volume reconstruction and 2D viewer | Not started | Correct slice order, geometry, HU conversion, axial view. |
| M3 — Threshold masks and Marching Cubes | Not started | Distinct non-empty arterial/bone surfaces. |
| M4 — Three.js workbench | Not started | Camera controls, model visibility and cleanup. |
| M5 — Clipping and measurements | Not started | Clipping and physical landmark distance verified. |
| M6 — Context and exports | Not started | Synthetic case panel, PNG and STL export. |
| M7 — Robustness and local QA | Not started | Error suite, e2e, performance and cleanup checks. |
| M8 — Demo and presentation | Not started | Rehearsed demo and slides. |

## 3. Feature tracker

| ID | Feature / task | Status | Notes / evidence |
|---|---|---|---|
| T-001 | Create Vite React TypeScript project | Done | Hand-scaffolded (Vite 8, React 19, TS 6 strict). Split tsconfigs: app (DOM), worker (WebWorker lib), node. Module-worker support proven by `ping.worker.ts`. `npm run typecheck` and `npm run build` pass; the worker is emitted as its own chunk. |
| T-002 | Configure ESLint and Prettier | Done | ESLint 10 flat config, type-aware typescript-eslint, `no-explicit-any` and `no-console` (warn/error allowed). Probe file confirmed rules fire. `docs/` excluded from Prettier. `npm run lint` and `npm run format:check` pass. |
| T-003 | Configure Vitest and Testing Library | Done | Vitest 5 + jsdom + RTL + jest-dom. `npm run test`: 2 files, 3 tests passed. |
| T-004 | Configure Playwright | Done | `@playwright/test` against installed Chrome channel; dev server on 127.0.0.1:5173. `npm run test:e2e`: 1 passed (title, disclaimer, worker `Available`, zero external requests). |
| T-005 | Download primary synthetic aneurysm phantom | Not started | Source URL in PRD/TRD; keep ZIP outside Git. |
| T-006 | Download secondary chest/abdomen phantom | Not started | Optional for first vertical slice; required before final QA. |
| T-007 | Validate sample transfer syntax and geometry independently | Not started | Use 3D Slicer and/or pydicom locally. |
| T-008 | Implement ZIP extraction worker | Not started | `fflate`; handle corrupt archive. |
| T-009 | Detect DICOM Part 10 files | Not started | Do not depend on extension. |
| T-010 | Parse required DICOM metadata | Not started | `dicom-parser`; no patient tags in logs. |
| T-011 | Group series and selection UI | Not started | Never merge multiple series. |
| T-012 | Validate supported transfer syntax | Not started | V1: Explicit VR Little Endian. |
| T-013 | Decode native CT Pixel Data | Not started | Respect Bits Stored, signedness, endian. |
| T-014 | Apply Rescale Slope/Intercept | Not started | Store HU separately from windowed display. |
| T-015 | Sort slices using patient geometry | Not started | Image Position Patient projection on normal. |
| T-016 | Assemble `CtVolume` and geometry | Not started | 15M voxel cap. |
| T-017 | Build axial slice viewer | Not started | Slice scroll, slider, window/level. |
| T-018 | Implement HU threshold masks | Not started | Bone, Arteries, Custom band. |
| T-019 | Integrate vtk.js ImageMarchingCubes | Not started | Run in worker. |
| T-020 | Convert vtk PolyData to Three BufferGeometry | Not started | Validate indices, bounds, normals. |
| T-021 | Build Three.js scene and camera controls | Not started | Orbit, zoom, pan, reset. |
| T-022 | Add surface visibility toggles | Not started | Colour + label. |
| T-023 | Add visual clipping plane | Not started | No capped cross-section in V1. |
| T-024 | Add landmark placement from axial slice | Not started | Store patient/world coordinates. |
| T-025 | Add landmark distance measurement | Not started | Straight-line mm only. |
| T-026 | Add synthetic patient JSON | Not started | Alias; never show DICOM identity tags. |
| T-027 | Add mock medication JSON/context panel | Not started | Fictional read-only values only. |
| T-028 | Add PNG export | Not started | Local user-initiated download. |
| T-029 | Add STL export | Not started | Selected mesh only. |
| T-030 | Implement Clear Case and cleanup | Not started | Workers, buffers, geometry, object URLs. |
| T-031 | Add negative/error tests | Not started | Unsupported modality/syntax, malformed ZIP, geometry. |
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
| DICOM syntax scope | Pending technical validation | Header of `sample-data/IM0001.dcm` shows `DICM`, CT Image Storage, transfer syntax `1.2.840.10008.1.2.1`, MONOCHROME2, 0.9\\0.9 mm, intercept -1024. Full series check is T-007 (M1). |
| Browser performance | Pending measurement | Benchmark on the actual reference laptop/browser. |
| Import input | Resolved | ZIP-only (PRD FR-01). TRD trust-boundary wording corrected. Local sample is extracted `.dcm` files; zip them into an ignored local fixture in M1. |
| Landmark UI placement | Resolved | Follow `design.md`: landmark list in left panel, distance readout in right panel. `user-journey.md` aligned. |
| npm audit (3 moderate) | Accepted | `glob` via `shelljs` (vtk.js build-tool dependency); not in browser bundle; no upstream fix. Recorded in TRD §12. |

## 5. Session log

| Date | Work completed | Tests run | Next task |
|---|---|---|---|
| 2026-12-16 | Project scope, architecture, synthetic datasets, and eight-document baseline defined. | Documentation research only; application not yet implemented. | M0 repository scaffold, then M1 parser spike. |
| 2026-12-16 | M0: Vite/React/TS strict scaffold, ESLint/Prettier, Vitest/RTL, Playwright, module-worker support, modular folder structure, `.gitignore` excluding sample DICOM. TRD §12 dev-deps recorded; ZIP-only and landmark-layout decisions applied. | `npm run typecheck` ✓, `npm run lint` ✓, `npm run format:check` ✓, `npm run test` ✓ (3/3), `npm run build` ✓, `npm run test:e2e` ✓ (1/1). Not run: fresh-clone install (no commit yet). | Initial commit (on user approval), then M1: T-005/T-007 dataset validation, T-008–T-010 ZIP + Part 10 parsing. |

## 6. Update rules

At the end of every coding session:

1. Update feature statuses based on actual evidence, not intention.
2. Record test commands and results.
3. Record blockers and any architecture decisions that changed.
4. Add a dated session-log row.
5. Update the matching requirement or schema document if behavior/fields changed; do not silently let docs drift.
