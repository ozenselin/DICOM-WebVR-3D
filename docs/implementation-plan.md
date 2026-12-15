# Implementation Plan

**Project:** DICOM-WebVR/3D  
**Method:** Milestone-based local development  
**Principle:** Prove the high-risk imaging pipeline early; build interface polish around a working vertical slice.

## 1. Build strategy

Build one complete vertical slice first:

`ZIP → DICOM parse → geometry-correct CT volume → HU values → threshold mask → Marching Cubes → Three.js mesh`.

Do not spend the first development phase building a polished interface around placeholder geometry. The primary technical risks are DICOM pixel decoding, spatial ordering, HU conversion, and worker-based mesh generation. Validate those with the synthetic aneurysm fixture before expanding the UI.

## 2. Milestones

### M0 — Repository and environment

**Deliverables:**
- Vite + React + TypeScript scaffold.
- Strict TypeScript settings.
- ESLint, Prettier, Vitest, and Playwright configured.
- Git repository and baseline scripts.
- Eight documents committed under `docs/`.

**Done when:** fresh clone can run `npm install`, `npm run dev`, `npm run typecheck`, `npm run lint`, and `npm run test` locally.

### M1 — Dataset validation and DICOM parser spike

**Deliverables:**
- Download the primary and secondary synthetic phantom ZIPs into ignored `sample-data/`.
- Record source page, licence, file size, expected dimensions, and checksum in a local sample README.
- Use 3D Slicer or optional pydicom to independently inspect series count, tags, transfer syntax, spacing, and orientation.
- Implement ZIP extraction and Part 10 candidate detection.
- Parse required DICOM metadata with `dicom-parser`.
- Group instances by Series Instance UID.

**Done when:** test output reports the expected number of primary DICOM instances and one eligible CT series; unsupported files fail with a clear message.

**Risk gate:** Confirm that the downloaded primary fixture's transfer syntax and pixel layout match the narrow V1 parser contract before writing the full pipeline. If they do not, either adapt the supported fixture contract or add a decoder with a documented reason; do not attempt to silently read compressed Pixel Data.

### M2 — Geometry-correct volume and 2D slice viewer

**Deliverables:**
- Decode signed/unsigned native pixel values correctly for the approved fixture.
- Apply Rescale Slope/Intercept per slice.
- Sort using Image Position Patient projected onto the slice normal.
- Build `CtVolume` and `VolumeGeometry` objects.
- Implement axial canvas rendering, slice slider/wheel navigation, and basic window/level.

**Done when:** slice count/order, dimensions, orientation, HU range, and pixel-to-world mapping pass unit tests and visually agree with the independent reference viewer.

### M3 — Threshold masks and Marching Cubes

**Deliverables:**
- Implement Bone, Arteries, and Custom HU band masks.
- Add worker job IDs, progress events, cancellation/stale-result handling.
- Construct vtk.js image data and call `vtkImageMarchingCubes`.
- Convert the resulting PolyData to Three.js-ready position/index/normal arrays.
- Add geometry validation and basic mask statistics.

**Done when:** bone and arterial thresholds create visibly different, non-empty surfaces for the primary synthetic phantom. The main thread remains interactive during processing.

### M4 — Three.js workbench

**Deliverables:**
- Scene, renderer, camera, lights, orbit controls, orientation helper, grid.
- One mesh per generated structure.
- Structure names, colours, show/hide controls, loading/error/empty states.
- Camera reset and scene cleanup.

**Done when:** the model can be rotated, zoomed, panned, and cleared without leaking old geometry or breaking a later import.

### M5 — Clipping and measurements

**Deliverables:**
- Visual clipping plane with enable/disable, offset and orientation controls.
- Add-landmark mode on the axial slice.
- Pixel/slice to LPS/world mapping.
- Landmark list, selection, and Euclidean distance output in mm.
- Honest labels describing this as manual landmark distance.

**Done when:** the same two voxel locations always produce the same distance irrespective of camera orientation; coordinate conversion tests pass.

### M6 — Synthetic case context and exports

**Deliverables:**
- Local fictional patient/study JSON.
- Local mock medication JSON and optional read-only context panel.
- Academic-use disclaimer.
- PNG screenshot export.
- STL export for selected mesh.

**Done when:** no real patient tags appear in the user interface or export metadata, and the context panel is clearly marked synthetic.

### M7 — Robustness, performance and local QA

**Deliverables:**
- Validation for malformed ZIP, no DICOM, wrong modality, unsupported syntax, mixed series, inconsistent geometry, missing rescale tags, and oversized volume.
- Unit/component tests and Playwright smoke test.
- Local benchmark log for primary and secondary datasets.
- Cleanup verification after repeated import/clear cycles.
- Check that app runtime makes no external network calls.

**Done when:** all checks pass on the reference laptop/browser and the demo can be completed from a local ZIP.

### M8 — Demo and lecturer presentation package

**Deliverables:**
- Rehearsed 4–5 minute live demo.
- 8–10 slide presentation outline.
- Architecture diagram, processing pipeline diagram, screenshots, and test evidence.
- Backup screenshots/video captured locally if the instructor's machine is different.
- A concise limitations slide.

**Done when:** the student can explain each major technology and demonstrate the complete workflow without relying on an online service.

## 3. Dependencies

```mermaid
flowchart TD
  M0[M0 Scaffold] --> M1[M1 DICOM parser spike]
  M1 --> M2[M2 Volume + 2D viewer]
  M2 --> M3[M3 HU masks + Marching Cubes]
  M3 --> M4[M4 Three.js workbench]
  M2 --> M5[M5 Landmarks + measurements]
  M4 --> M5
  M4 --> M6[M6 Exports + demo context]
  M5 --> M6
  M6 --> M7[M7 QA + performance]
  M7 --> M8[M8 Presentation]
```

## 4. Suggested task decomposition for Claude Code

Use one focused task per coding session. Examples:

- `Implement DICOM Part 10 candidate detection and metadata extraction. Do not implement pixel decoding yet. Add tests for valid and invalid files.`
- `Implement slice ordering from Image Orientation Patient and Image Position Patient. Do not change volume data layout. Add tests for ascending and descending slice position.`
- `Implement HU conversion from stored pixel value, rescale slope, and rescale intercept. Include signed 12-bit-in-16-bit cases.`
- `Build a small worker spike that sends a typed volume to vtkImageMarchingCubes and returns transferable mesh buffers. Do not modify the React UI.`
- `Create a Three.js canvas component that consumes the existing SurfaceMesh type. Do not change parser or volume code.`
- `Implement landmark pixel-to-world mapping using the existing geometry utility. Add tests; do not calculate distance in screen coordinates.`

Always ask the coding assistant to inspect the relevant docs and current tests before editing. Review its diff and run the local test commands before accepting the change.

## 5. Test strategy by milestone

| Milestone | Must-run checks |
|---|---|
| M0 | Type check, lint, empty test suite, local dev server. |
| M1 | ZIP extraction tests, marker tests, parser tests, series grouping tests. |
| M2 | Pixel decoding, HU formula, orientation/sorting, spacing, coordinate mapping, axial viewer test. |
| M3 | Threshold band tests, marching cubes smoke fixture, geometry buffer validation, worker cancellation. |
| M4 | Mesh render, controls, visibility toggle, dispose/reload test. |
| M5 | Landmark placement and 3D distance invariance tests. |
| M6 | PNG/STL export smoke tests, synthetic context fixture validation. |
| M7 | Full Playwright flow, errors, memory cleanup, no network upload, benchmark. |
| M8 | Rehearsal checklist and backup capture. |

## 6. Performance benchmark protocol

Record:

- Machine model, memory, OS version.
- Browser and version.
- ZIP size, slice count, rows, columns, and voxel count.
- Time from drop to import-ready.
- Time from clicking Generate to first usable mesh.
- Mesh vertex/triangle count.
- Whether the UI remained responsive.

Initial target for the primary 7.4 MB synthetic dataset: first usable surface within 12 seconds on the reference machine, subject to measurement. If it misses the target, profile before reducing quality. First check unnecessary copies, parsing loops, worker transfer, geometry index duplication, and repeated rendering. Only then consider preview downsampling.

## 7. Local demo script

1. Start the app with `npm run dev` and open the localhost URL in Chrome/Edge.
2. Point out the academic/synthetic disclaimer.
3. Drop the primary aneurysm phantom ZIP.
4. Show imported metadata: 200 slices, in-plane spacing, slice interval, and synthetic case alias.
5. Scroll the axial slice and explain geometry-based ordering.
6. Select the arterial HU band and generate the vascular surface.
7. Toggle to the bone preset and generate/show the skull/cervical surface.
8. Rotate the scene, hide one structure, and adjust the clipping plane.
9. Place two landmarks and show the straight-line millimetre measurement.
10. Export PNG or STL and close by showing the local-only design and the non-clinical limitations.

## 8. Slide presentation outline

Suggested 8–10 slides:

1. **Title and motivation** — 2D CT interpretation versus 3D spatial understanding.
2. **Problem and scope** — what the academic prototype does and does not do.
3. **Dataset** — synthetic CTA phantom, 200 slices, 7 mm aneurysm, CC0 licence.
4. **Architecture** — React/Vite, DICOM parser, workers, vtk.js, Three.js.
5. **DICOM-to-volume pipeline** — metadata validation, orientation, ordering, spacing, HU conversion.
6. **Marching Cubes** — threshold mask and isosurface extraction concept.
7. **Interactive workbench** — 3D surface, clipping, landmarks, millimetre measurement.
8. **Testing and results** — dataset imports, mesh outputs, local performance, screenshots.
9. **Limitations** — threshold-based, synthetic data, no AI segmentation, no clinical use.
10. **Future work** — MPR, MRI-specific intensities, manual segmentation, DICOM SEG, approved real teaching sets.

## 9. Definition of done

A milestone is not done because the UI looks complete. It is done when its documented behavior works, tests pass, errors are handled, and the tracker records evidence. The full project is done when V1 success criteria in `PRD.md` are met and the live demo has been rehearsed locally.
