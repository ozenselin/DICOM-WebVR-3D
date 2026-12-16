# Slide outline — DICOM-WebVR/3D

Ten slides for a talk of about 10–12 minutes, plus the 4–5 minute live demo on slide 7 ([demo-script.md](demo-script.md)). Every number below was measured in this repository; the sources are listed under each slide. Images are in [screenshots/](screenshots/) and [diagrams/](diagrams/) and need no internet connection.

---

## 1. From a stack of slices to a 3D teaching model

**On the slide**
- DICOM-WebVR/3D: a local, browser-based CT-to-3D teaching workbench
- CT arrives as hundreds of 2D slices; spatial relationships are hard to see
- The app rebuilds the volume, extracts surfaces and lets you measure in millimetres
- Academic simulation · synthetic data · not for clinical use

**Visual:** `screenshots/04-arteries-and-bone.png` (full bleed).

**Speaker notes:** Start with the problem rather than the technology. A radiologist scrolls through slices and builds the 3D picture mentally; students find that hard. This prototype shows how a browser can turn the same slices into an interactive 3D model, without a server.

**Time:** 45 s

---

## 2. Problem and scope

**On the slide**
- Does: import one CT series from a ZIP, show axial slices, generate threshold-based arterial and bone surfaces, rotate/clip, place landmarks, measure distance, export PNG/STL
- Does not: diagnose, segment with AI, connect to PACS/cloud, handle MRI, or use real patient data
- Runs entirely on the laptop: no backend, no uploads, no telemetry

**Visual:** two columns, "In scope" / "Out of scope" (from PRD §3–4).

**Speaker notes:** The scope was fixed early: CT only, one series, uncompressed DICOM, so the effort goes into getting geometry and units right. Everything stays in the browser tab, which also removes any data-protection question.

**Time:** 45 s

---

## 3. Dataset: a synthetic, CC0 head CT angiogram

**On the slide**
- Synthetic phantom made in code by Innerscene: no patient, no scan, CC0 licence
- 200 axial slices · 192 × 232 px · 0.9 × 0.9 mm pixels · 1.0 mm slice interval (8.9 M voxels)
- Contrast-filled arteries around 350 HU, bone around 700–1500 HU, a 7 mm saccular aneurysm at the right MCA bifurcation (as described by the source)
- Second dataset for robustness: chest/abdomen CTA phantom, 132 slices · 256 × 256 px · 1.5 mm pixels · 2.5 mm slices
- File names are in reverse spatial order on purpose: the order must come from geometry

**Visual:** `screenshots/02-imported-workbench.png`.

**Speaker notes:** Using a synthetic phantom means no consent, ethics or anonymisation issues, and the intensities are designed so that a threshold is enough to separate arteries from bone. The reversed file names are a useful trap: sorting by file name would flip the head.

**Sources:** `sample-data/README.md` (verified with pydicom), PRD §6.

**Time:** 45 s

---

## 4. Architecture

**On the slide**
- React 19 + TypeScript (Vite) user interface on the main thread
- Two Web Workers keep the UI responsive: import (unzip, parse, validate, build the volume) and surface (mask + Marching Cubes)
- vtk.js computes the surface only; Three.js owns everything you see
- Large buffers are transferred between threads, not copied

**Visual:** `diagrams/architecture.svg`.

**Speaker notes:** Two libraries, two jobs. vtk.js has a proven Marching Cubes implementation, but its rendering is not needed; Three.js gives full control over the scene, clipping and annotations. The workers mean that even an 800,000-triangle bone surface never freezes the page.

**Time:** 1 min

---

## 5. From DICOM files to a volume in millimetres

**On the slide**
- Validate before allocating: CT, uncompressed Explicit VR Little Endian, 16-bit, rescale tags, consistent geometry, at most 15 M voxels
- Slice order = position projected on the image-plane normal (IPP · n), never the file name
- HU = stored value × Rescale Slope + Rescale Intercept, per slice
- Every voxel has a patient (LPS) position: origin + column, row and slice steps along the DICOM axes

**Visual:** `diagrams/pipeline.svg` (top row).

**Speaker notes:** This is where most DICOM viewers go wrong, so it is the most heavily tested part: the HU values and probe voxels were checked against an independent pydicom reading of the same files. Window/level only changes the display; the HU data used for thresholds never changes.

**Sources:** TRD Stage A–C, tracker M1/M2 evidence.

**Time:** 1 min 15 s

---

## 6. Marching Cubes: threshold mask → surface

**On the slide**
- A Hounsfield band selects candidates: Arteries 150–650 HU, Bone ≥ 400 HU attached to dense bone (≥ 650 HU), marrow filled
- Thin bone and blurred bone edges share the arterial range, so bone is removed and a vesselness (tube-shape) filter keeps only vessels; specks under 50 voxels are removed
- Marching Cubes (vtk.js) places triangles where the mask changes from 0 to 1
- Result on the phantom: Arteries 47,648 triangles (12.0 mL); Bone 803,624 triangles

**Visual:** `screenshots/03-arteries.png` beside `screenshots/04-arteries-and-bone.png`.

**Speaker notes:** Thresholding is honest and explainable, which suits teaching, but it has a known artefact: partial-volume voxels at the edge of the skull fall into the arterial band. The measurement showed it was most of the band, so the guard is on by default and shown in the interface, and the surfaces are always labelled "Threshold-based surface".

**Sources:** TRD Stage D, tracker M3 evidence, benchmark log.

**Time:** 1 min 15 s

---

## 7. Interactive workbench — live demo

**On the slide**
- Orbit, zoom, pan, reset; hide/show structures
- Visual clipping plane (axial, coronal, sagittal) — a cutaway, not a capped cut
- Landmarks placed on the axial slice; straight-line distance in LPS millimetres
- Exports: PNG with an academic notice band, binary STL of one surface

**Visual:** `screenshots/05-clipping-cutaway.png` and `screenshots/06-landmarks-distance.png`. **Switch to the live demo here** ([demo-script.md](demo-script.md)).

**Speaker notes:** Say once, clearly: the distance is a manual straight-line measurement between two points you placed, not an automated or clinical margin. It is computed from patient coordinates, so rotating the 3D view cannot change it, and a test checks exactly that.

**Time:** 4–5 min (live demo)

---

## 8. Testing and results

**On the slide**
- 211 unit and integration tests (Vitest), including HU, slice order, geometry, masks, meshes, STL and state
- End-to-end in Chrome (Playwright): 21 tests on the dev server, 17 on the production build — import, errors, 3D pixels, clipping, landmarks, exports, the full demo path
- Every invalid-input class rejected with a specific message (8 cases); repeated import/clear cycles return memory to a fixed level
- No network: requests to any other origin fail the tests; a static scan finds no network API in the bundle
- Benchmark (M1 MacBook Air, Chrome 159, production build): import ≈ 0.3 s · arteries ≈ 0.9 s · bone ≈ 1.4 s (target: first surface within 12 s)

**Visual:** small table of the benchmark (from the tracker's benchmark log) + `screenshots/08-import-error.png` as an inset.

**Speaker notes:** Tests were written alongside each milestone, not at the end. The end-to-end suite reads real pixels from the WebGL canvas to prove that surfaces, clipping and visibility toggles actually change what is drawn.

**Sources:** `docs/tracker.md` (session log M0–M7, benchmark log).

**Time:** 1 min

---

## 9. Limitations

**On the slide**
- Threshold-based surfaces: no anatomical understanding, no AI segmentation; vessel and bone ranges overlap at edges
- Synthetic phantom only; real CT has noise, beam hardening and stents that thresholds handle poorly
- CT only, one uncompressed series at a time, axial reference view only (no coronal/sagittal MPR)
- Clipping is a visual cutaway, not a capped cross-section; distances are manual straight lines
- Not validated for clinical use and must not be used for diagnosis or treatment decisions

**Visual:** plain text slide; no screenshots.

**Speaker notes:** State limitations before anyone asks. The most important one: nothing in the app has been validated clinically, and the design choices (labels, disclaimers, synthetic case) are there to prevent anyone mistaking it for a clinical tool.

**Sources:** PRD §4, §13; design.md §10.

**Time:** 45 s

---

## 10. Future work

**On the slide**
- Coronal and sagittal MPR views linked to the 3D cursor
- MRI support with sequence-aware intensity controls instead of HU
- Manual brush/polygon segmentation, and import of DICOM SEG or NIfTI label maps
- Approved, de-identified real teaching datasets
- Mesh smoothing/decimation and annotation export

**Visual:** `screenshots/07-exported-view.png` (the exported PNG, showing the notice band) in a corner.

**Speaker notes:** Close by returning to teaching: each extension makes the tool closer to what a radiology tutor would use, while keeping it local and transparent. Then invite questions.

**Sources:** PRD §14.

**Time:** 30 s

---

## Backup slides

- **B1 — Demo backup:** `screenshots/03-arteries.png`, `05-clipping-cutaway.png`, `06-landmarks-distance.png`, labelled "Recorded output of the prototype (synthetic data)". Use these, or the local backup video, if the live demo fails.
- **B2 — Robustness:** `screenshots/08-import-error.png` — an MR series is rejected with a specific reason and the app stays usable.
- **B3 — Coordinate convention:** LPS (patient Left, Posterior, Superior) → scene via one rotation, `+x` = Left, `+y` = Superior, `+z` = Anterior (determinant +1, so normals keep their meaning). See schema.md §5.
