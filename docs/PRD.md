# Product Requirements Document (PRD)

**Project:** DICOM-WebVR/3D  
**Document status:** Baseline for V1 academic implementation  
**Product type:** Local, desktop-browser medical-imaging teaching prototype  
**Interface language:** English  
**Intended environment:** Local development and local instructor demonstration only

## 1. Product summary

DICOM-WebVR/3D is a browser-based teaching prototype that imports a small CT DICOM series, reconstructs its voxel volume, converts stored pixel values into Hounsfield Units (HU), extracts selected structures using threshold-based masks and the Marching Cubes algorithm, and presents the resulting surfaces in an interactive 3D scene.

The application is intended to help students and instructors explore how 2D CT slices can be transformed into 3D representations. It is not a diagnostic product, a surgical planning system, or a clinical decision-support tool.

The application runs on the user's computer. Selected DICOM data is processed in the browser and is not sent to a remote server. The initial teaching dataset is synthetic and contains no real patient.

## 2. Problem statement

A stack of axial CT images is difficult to mentally interpret as a complete spatial structure. General-purpose 3D software can require installation and a lengthy workflow. A course demonstration benefits from a focused tool that makes the processing steps visible: DICOM import, volume assembly, HU conversion, threshold selection, surface extraction, 3D interaction, and physical measurement.

The project should demonstrate a real, understandable graphics and imaging pipeline without attempting to reproduce the breadth or clinical validation of commercial radiology workstations.

## 3. Product goals

1. Accept a ZIP containing a supported CT DICOM series through drag-and-drop or a file picker.
2. Reconstruct the series in the correct spatial order using DICOM patient geometry rather than filenames.
3. Display a navigable axial slice and relevant acquisition metadata.
4. Convert stored CT pixel values using the DICOM rescale slope and intercept when applicable.
5. Let the user create separate threshold-based masks for bone and contrast-enhanced arterial structures.
6. Generate polygonal surfaces using Marching Cubes and display them in a Three.js scene.
7. Support 3D rotation, zoom, pan, a visual clipping plane, manual landmarks, and distance measurement in millimetres.
8. Export a screenshot and a selected surface as an STL file.
9. Demonstrate the workflow with entirely synthetic patient/case metadata and a read-only mock medication context panel.
10. Keep the complete application runnable and testable locally without accounts, hosted services, or a backend.

## 4. Non-goals and safety boundary

The following are explicitly excluded from V1:

- Clinical diagnosis, treatment recommendations, surgical recommendations, or decision support.
- Automated tumour detection, tumour segmentation, vessel invasion assessment, malignancy classification, or surgical-margin calculation.
- Claims of diagnostic accuracy or clinical measurement accuracy.
- MRI, PET, ultrasound, radiography, DICOM video, enhanced multi-frame CT, or arbitrary compressed transfer syntaxes.
- DICOM SEG import/export, RTSTRUCT workflows, PACS integration, DICOMweb, HL7/FHIR, cloud storage, user accounts, authentication, collaboration, or remote APIs.
- Medication prescribing, medication reconciliation for real people, dose calculation, drug interaction checking, or medication recommendations.
- Multi-user deployment, mobile layout, production hosting, and external monitoring.

All application screens and exported views must identify the project as an academic simulation and must not imply that the output is suitable for patient care.

## 5. Target users

### Primary: course instructor / lecturer

Needs a repeatable demonstration with a dataset that can be downloaded in advance, a predictable sequence of actions, and visible evidence of the graphics pipeline.

### Secondary: student developer / presenter

Needs a codebase with clear modules, traceable requirements, understandable algorithms, local tests, and documentation that can be used with Claude Code.

### Demonstration viewer: classmates

Needs to understand the relationship between 2D slices, HU values, extracted surfaces, and measured points without needing to understand the implementation.

## 6. Core user story

“As a student presenting a medical-imaging graphics project, I want to load a synthetic CT angiography series, separate the contrast-filled arteries from bone using HU ranges, inspect the reconstructed surfaces from different angles, clip the model, place two landmarks, and measure their physical distance so that I can demonstrate a complete browser-based 3D imaging pipeline.”

## 7. V1 feature scope and priorities

| ID | Feature | Priority | Acceptance summary |
|---|---|---:|---|
| FR-01 | ZIP import | Must | Accept a ZIP through drop zone or file picker and show clear progress/errors. |
| FR-02 | DICOM validation | Must | Recognize supported Part 10 CT instances by content, not filename extension. |
| FR-03 | Series selection | Must | Group instances by Series Instance UID and require one eligible series to be selected. |
| FR-04 | Volume reconstruction | Must | Sort slices from Image Position Patient and Image Orientation Patient; preserve voxel spacing and orientation. |
| FR-05 | HU conversion | Must | Apply per-instance Rescale Slope and Rescale Intercept before thresholding. |
| FR-06 | 2D slice viewer | Must | Display axial slices with scrolling, current slice index, and basic window/level. |
| FR-07 | Threshold presets | Must | Provide Bone and Arterial presets plus adjustable custom HU range. |
| FR-08 | Marching Cubes | Must | Generate a non-empty surface from a supported mask without freezing the UI. |
| FR-09 | 3D viewer | Must | Rotate, zoom, pan, reset camera, toggle surface visibility, and show orientation axes. |
| FR-10 | Clipping plane | Should | Move/rotate a clipping plane to reveal the model interior; explain that this is a visual cutaway and does not create a capped cross-section. |
| FR-11 | Landmarks | Must | Place and label at least two points in patient/world coordinates. |
| FR-12 | Distance measurement | Must | Calculate Euclidean distance between landmarks using physical geometry and display mm. |
| FR-13 | Export | Should | Export current viewport as PNG and selected mesh as STL. |
| FR-14 | Synthetic case context | Must | Show fictional patient/study fields from local JSON. |
| FR-15 | Mock medication context | Could | Display a small read-only list of clearly fictional medication records; no drug advice or dose fields. |
| FR-16 | Local-only operation | Must | No upload endpoint, analytics, external API, user account, or runtime network dependency. |

## 8. Dataset and demo decision

### Primary: synthetic head and neck CT angiography aneurysm phantom

- Source page: https://www.innerscene.com/tools/library/3d-parts/head-and-neck-ct-angiogram-phantom-with-a-7-mm-aneurysm-at-t-760e55a2
- Direct download: https://www.innerscene.com/api/library/head-and-neck-ct-angiogram-phantom-with-a-7-mm-aneurysm-at-t-760e55a2/download
- Licence stated by source: CC0 1.0.
- Described content: 200 DICOM slices, 192 × 232 pixels, 0.9 mm in-plane spacing, 1 mm slice interval, synthetic CT angiogram, arterial structures around 350 HU, bone around 700–1500 HU, and a 7 mm saccular aneurysm at the right middle cerebral artery bifurcation.
- The source's technical manifest states that this is an authored synthetic phantom and not a real scan. Keep the source page and technical manifest with any public presentation materials.

### Secondary: synthetic chest and abdomen CT angiography phantom

- Source page: https://www.innerscene.com/tools/library/3d-parts/chest-and-abdomen-ct-angiogram-phantom-132-slices-2-5-mm-apa-5d78c301
- Direct download: https://www.innerscene.com/api/library/chest-and-abdomen-ct-angiogram-phantom-132-slices-2-5-mm-apa-5d78c301/download
- Licence stated by source: CC0 1.0.
- Described content: 132 DICOM slices, 256 × 256 pixels, 1.5 mm in-plane spacing, 2.5 mm slice interval, synthetic chest/upper abdomen CTA with bones, lungs, airways, heart, aorta and branches, pulmonary vessels, liver, portal/hepatic veins, kidneys, pancreas, and other organs.

### Optional parser/window-level fixture

- CharruaSoft synthetic chest CT sample: https://www.charruasoft.com/dicom-samples/
- The page describes 40 axial CT slices at 512 × 512, 20.1 MB, Explicit VR Little Endian, 12-bit pixels, Rescale Intercept -1024, and CC0 1.0.
- This is a useful additional fixture for larger in-plane dimensions and window presets. It is not required for the first demo.

**Do not commit large dataset ZIPs to Git.** Store downloaded fixtures under `sample-data/` on the developer's machine, add them to `.gitignore`, and keep a small `sample-data/README.md` containing source URLs, licences, checksums where available, and the expected series details. Only metadata required for tests should be committed.

## 9. Synthetic patient and medication context

The application may display one or two fictional cases to make the instructor demonstration coherent. Patient names, IDs, dates, and medication records must be synthetic and must not be copied from real DICOM patient fields. Display a neutral alias such as `Synthetic Case A` rather than the DICOM Patient Name tag.

The requested controlled medication dataset is interpreted as a small, controlled **mock reference dataset** for demonstration context. It is not part of the imaging algorithm. Use invented labels such as `Demo Medication A` and `Demo Medication B`, a synthetic internal code, a mock category, and a status. Do not include active ingredients, strengths, dose schedules, prescribing advice, or real controlled-substance guidance in V1. The panel must say `Synthetic data — demonstration only`.

## 10. User experience and core workflow

1. Open the local app.
2. See the academic-use notice and a clear `Open CT ZIP` drop zone.
3. Drop the synthetic aneurysm phantom ZIP or choose it through the file picker.
4. The importer validates files, groups instances, and presents a series choice if more than one eligible series exists.
5. The user selects the CT series. The app assembles the volume and shows dimensions, spacing, slice count, and a synthetic case alias.
6. The workbench opens with an axial slice, a 3D canvas, structure controls, and case context.
7. Select `Arteries` to create a threshold mask for the contrast-enhanced vessel range; select `Bone` to create the bone mask. The app reports that these are threshold-based surfaces, not AI segmentations.
8. Rotate and zoom the model. Toggle structures. Move the clipping plane.
9. Place labelled landmarks by clicking the axial slice. Select two landmarks and display their straight-line distance in millimetres.
10. Export a screenshot or STL surface. Clear the case to release browser memory.

## 11. Non-functional requirements

### Performance

- The application must remain responsive during ZIP extraction, parsing, volume assembly, and surface extraction. Heavy tasks run in Web Workers.
- Show determinate or stage-based progress; do not promise a two-second full-resolution reconstruction.
- Initial benchmark target: on the documented reference machine/browser, load the 7.4 MB primary dataset and produce the first usable surface in a measured target of 12 seconds or less. Treat this as a target to validate, not a guarantee. Record hardware, browser version, threshold, and measured time.
- Keep 3D interaction responsive after the mesh is ready; aim for at least 30 FPS on the reference machine.
- Define a V1 safety cap of 15 million voxels and 200 MB compressed input. Larger series are block-averaged on import (in-plane first, then slices, each by at most 4×) until they fit, with a visible "Reduced resolution" notice; only series that do not fit even then are rejected, with a helpful message rather than risking tab crashes.

### Compatibility

- Desktop only; target viewport at least 1280 × 800.
- Primary tested browser: current Chrome or Edge on macOS. Safari may be smoke-tested but is not the primary acceptance browser.
- Require WebGL 2 support. Show a clear unsupported-browser message if unavailable.

### Reliability

- Validate DICOM tags, dimensions, orientation, spacing, transfer syntax, and series consistency before allocation of the full volume.
- Do not silently guess slice order, spacing, modality, or HU conversion.
- Always support clearing the current case and releasing object URLs, workers, and large arrays.

### Accessibility and usability

- All essential controls have visible labels and keyboard focus states.
- Colour is not the only way to distinguish structures; show names and visibility toggles.
- Errors must explain what failed and how to recover.

### Privacy

- No server, external API, analytics, remote logging, or cloud upload.
- Use synthetic data for all demonstrations and automated tests.
- Do not log full DICOM headers or patient-identifying tags to the console.

## 12. Success criteria

V1 is complete when all of the following are demonstrated locally:

1. The primary 200-slice synthetic aneurysm ZIP imports without manual file renaming.
2. Slice ordering is correct even if filenames are not numerically ordered.
3. A 2D axial slice renders and can be navigated.
4. The HU conversion test passes for the fixture's documented rescale values.
5. Bone and arterial masks produce distinct, non-empty meshes from the primary phantom.
6. Meshes render in Three.js and remain interactive during rotate/zoom/pan.
7. Clipping visibly reveals a cutaway of the surface.
8. Two landmarks can be placed and their distance is shown in mm.
9. PNG and STL export work locally.
10. No runtime request sends image data outside the browser.
11. All unit tests, type checks, lint checks, and local Playwright smoke tests pass.
12. The presenter can complete the demo script without relying on internet access after the sample ZIP is downloaded.

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| DICOM series geometry is inconsistent | Validate orientation and positions; reject irregular series in V1 with an explanatory error. |
| Slice order is wrong | Sort by projection of Image Position Patient onto the slice normal, not by filename. |
| Incorrect HU display | Apply each slice's slope/intercept; add unit tests; label non-HU series unsupported. |
| Threshold mesh is noisy or fragmented | Provide bounded HU presets, optional small-component filtering, and honest threshold-based labels. |
| Full-volume processing freezes UI | Use Web Workers and transferable typed-array buffers. |
| Browser memory spikes | Enforce voxel/file-size caps and clear temporary arrays after mesh generation. |
| VTK.js-to-Three.js conversion bugs | Write one isolated adapter and test geometry bounds, normals, and coordinates. |
| Instructor expects medical-grade output | State academic/synthetic purpose on opening screen and in exports; never present results as clinical. |
| Medication feature expands scope | Keep it read-only, synthetic, and isolated from imaging logic. |

## 14. V2 opportunities (not commitments)

- MRI support with sequence-aware intensity controls rather than HU.
- Orthogonal coronal and sagittal MPR views.
- Manual 2D brush/polygon segmentation and 3D surface generation from user masks.
- Import of DICOM SEG or NIfTI label maps, subject to licensing and scope.
- Additional approved de-identified real teaching datasets.
- Local project/session saving with explicit user action.
- More advanced mesh smoothing/decimation and annotation export.

## 15. Product decisions log

| Decision | V1 choice | Reason |
|---|---|---|
| Product purpose | Academic demonstration | Avoid clinical claims and regulatory scope. |
| Runtime | Local browser only | No backend, accounts, or patient upload needed. |
| Modality | CT only | HU thresholding is meaningful for CT. |
| Patient data | Synthetic | Predictable, safe, easy to distribute and test. |
| Imaging scope | One selected classic CT series at a time | Keeps geometry and memory handling tractable. |
| 3D renderer | Three.js | Preserves the project brief's computer-graphics focus. |
| Surface algorithm | vtk.js ImageMarchingCubes | Uses a volume-oriented isosurface filter rather than Three.js's metaball-style MarchingCubes addon. |
| Backend/database | None | No server-side feature is required for V1. |
| Deployment | Local development server only | Matches the requested testing and presentation environment. |
| Coding assistant | Claude Code in VS Code | One primary, repository-aware coding workflow. |
