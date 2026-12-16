# DICOM WebVR 3D PROJECT REPORT

DICOM-WebVR/3D is a browser based teaching workbench that converts a CT DICOM series into an interactive, measurable 3D model. All processing takes place in the browser: there is no server, no upload and no user account. The application was developed and tested with synthetic data only, and every screen states that it is not for clinical use.

## What the project does

The user opens a ZIP file containing one CT series. The application validates the files, orders the slices and converts the stored pixel values to Hounsfield units (HU). The user can then browse the axial slices and generate a 3D surface from one of two presets, Arteries or Bone.

The resulting model can be rotated, zoomed and cut with a clipping plane. Two landmarks placed on the axial slices give a distance in millimetres. The current view can be exported as a PNG image, and each surface as an STL file.

Most of the implementation is conventional web development. The parts of medical interest are a small number of imaging decisions: which input is accepted, how stored values become HU, how each voxel is located in patient space, and what a threshold-based surface can and cannot represent. These decisions are the focus of this report.

## Tech stack and the medical computing choices behind it

The application is written in TypeScript with React and Vite. Five components carry the medical imaging work, and each was selected for a defined role.

| Component | Role in the pipeline | Reason for selection |
| --- | --- | --- |
| dicom-parser | Reads DICOM Part 10 headers and native pixel data | A small, browser-oriented parser that is sufficient for uncompressed CT, without the overhead of a full viewer framework. |
| fflate | Extracts the study from the ZIP inside a worker | Operates directly on typed arrays, so pixel data is not converted to intermediate strings. |
| vtk.js (`vtkImageMarchingCubes`) | Converts a HU mask into a triangle surface | Designed for image volumes. The Three.js Marching Cubes add-on targets metaball scalar fields, not CT voxel data. |
| Three.js | Renders the 3D scene: camera, lighting, clipping and landmarks | Meets the course requirement for web graphics and gives full control of the scene. |
| Web Workers | Run parsing and surface extraction off the main thread | A bone surface contains about 800,000 triangles; the interface must remain responsive while it is built. |

Two alternatives were rejected deliberately. Cornerstone3D is a mature medical imaging framework, but it would have concealed the processing steps this project set out to demonstrate. A hand-written Marching Cubes implementation was also ruled out: it carries a high risk of error, and vtk.js already provides a maintained one.

vtk.js is used only for surface extraction and renders nothing; Three.js is responsible for all displayed output. This separation simplifies coordinate handling, since patient coordinates are converted to scene coordinates in exactly one place.

## Medical informatics decisions

The following decisions shaped the application. Each was made after inspecting the DICOM headers of the sample data.

### 1. A restricted input contract

Version 1 accepts only classic single-frame CT in uncompressed Explicit VR Little Endian, one series at a time. MR series, compressed transfer syntaxes and multi-frame files are rejected, and the user is given the specific reason.

This restriction is intentional. A viewer that partially reads a file it does not support is less safe than one that refuses it. Both sample phantoms meet the contract, which was verified with pydicom before the parser was written.

### 2. Hounsfield unit conversion

Each pixel is converted with `HU = stored value × Rescale Slope + Rescale Intercept`, using the values of its own slice. For both phantoms the slope is 1 and the intercept is −1024.

A series with missing rescale tags or a zero slope is rejected. Values are labelled as HU only when they are HU, since the Arteries and Bone presets are defined in those units.

### 3. Slice ordering by patient position

In both phantoms the filename order is the reverse of the spatial order: `IM0001` is the most superior slice. Sorting by filename would have inverted the volume.

Slices are therefore sorted by their position along the slice normal, computed from Image Position (Patient) and Image Orientation (Patient). Stacks that cannot be reconstructed reliably are rejected:

- duplicate positions
- uneven gaps (more than 1 % off the median spacing)
- tilted or sheared stacks (slice origins more than 0.01 mm off the normal line)

### 4. A single patient coordinate system

All positions are held in DICOM patient coordinates (LPS: left, posterior, superior) in millimetres. One tested module converts LPS coordinates to the Three.js scene, and no other component changes an axis.

The distance tool depends on this. A landmark click is mapped to a voxel, then to LPS millimetres, and the distance is computed in that space. Camera zoom and rotation therefore have no effect on the result.

### 5. Window and level affect the display only

The slice viewer offers four presets: soft tissue (W 400 / L 40), angio (600 / 150), bone (1800 / 400) and brain (80 / 40). They change only how grey values are displayed. The HU volume is never modified, so surface thresholds are independent of the chosen window. For the same reason, MONOCHROME1 images are inverted at display time only.

### 6. Threshold presets and partial-volume artefacts

The presets are Arteries at 250–550 HU and Bone at 650 HU and above. They are adjustable starting values for teaching, not validated tissue classifiers.

The first Arteries surface consisted mainly of thin shells around the skull. Measurement showed that 91 % of the voxels in the 250–550 HU band were adjacent to bone. These were partial-volume voxels at blurred bone edges, not vessels.

The adopted solution is a visible option, **Exclude bone edges**, on by default for Arteries. It removes every band voxel with a neighbour at 650 HU or above. A second option removes connected components smaller than 50 voxels. Both options are shown in the interface, and the result is always labelled "Threshold-based surface". A more elaborate, anatomy-aware version was tested near the end of the project. It was reverted, as it added complexity that the project did not require.

### 7. Reduced resolution for large series

The volume limit is 15 million voxels. A typical 512 × 512 × 150 clinical series (39.3 M voxels) exceeds it. Instead of rejecting such a series, the application averages blocks of 2 × 2 pixels, producing 256 × 256 × 150 (9.8 M voxels), and displays a "Reduced resolution" notice.

Each output voxel is the mean HU of its block, so thresholds keep their meaning. Spacing increases by the same factor, and the origin moves to the centre of the first block. Positions and distances remain in true millimetres.

### 8. Privacy and de-identification

Patient Name, Patient ID, Birth Date and other identifying tags are never displayed, logged or exported. Exported PNG files contain no metadata chunks, and STL files have a fixed header. An automated test fails the build if any network call or remote URL appears in the code. The case panel shows a fictitious patient ("Synthetic Case A") and a mock medication list, both clearly labelled.

## Synthetic images and their resolutions

Two synthetic CT angiography phantoms published by Innerscene under CC0 1.0 were used throughout the project. No real patient data was involved at any stage. Both series are 16-bit unsigned (12 bits stored), MONOCHROME2 and axial, with a rescale intercept of −1024.

| Dataset | Slice size (columns × rows) | Slices | Voxel size (mm) | Total voxels | ZIP size | Role |
| --- | --- | --- | --- | --- | --- | --- |
| Head and neck CTA with a 7 mm aneurysm | 192 × 232 | 200 | 0.9 × 0.9 × 1.0 | 8.9 M | 7.9 MB | Main demo |
| Chest and abdomen CTA | 256 × 256 | 132 | 1.5 × 1.5 × 2.5 | 8.7 M | 8.5 MB | Second dataset |

Both phantoms have a lower resolution than a typical clinical CT slice of 512 × 512 pixels. This is adequate for teaching and keeps processing times short. The 0.9 mm pixels of the head phantom are fine enough to show the 7 mm aneurysm. The 2.5 mm slices of the chest phantom produce a visibly stepped surface, which is a useful illustration of the effect of slice thickness.

The automated tests also generate small DICOM series in memory. Most are 4 × 3 pixels with 3–5 slices, which is enough to verify sorting, HU conversion and geometry. Several are malformed on purpose: an MR series, a 2000 × 2000 series that exceeds the size limit, and series with uneven gaps or a slice of the wrong size. These confirm that each invalid input is rejected with the correct reason.

The phantom files are not committed to the repository. The deployment step downloads them and verifies them against pinned SHA-256 hashes.

## Screenshot walkthrough

All six screenshots were taken from the production build at 1440 × 900 pixels, using the head phantom.

### The workbench after import

![Workbench after importing the head phantom: axial slice 107 of 200 on the left, empty 3D view, Structures panel on the right](presentation/screenshots/02-imported-workbench.png)

The top bar summarises the loaded series: CT, 200 slices, 192 × 232 pixels, with the label "Synthetic Case A" in place of a patient name. The left panel shows axial slice 107 of 200, at 16.5 mm along the stack. The cursor readout reports 29 HU at pixel (96, 115), a value consistent with soft tissue.

The note below the window controls reflects decision 5: changing the window does not alter the HU values. The 3D view is empty, since no surface is built until the user requests one.

### Arteries on their own

![Arteries surface from the 250 to 550 HU band, with bone edges excluded](presentation/screenshots/03-arteries.png)

This surface comes from the 250–550 HU band with "Exclude bone edges" enabled. It shows the carotid and vertebral arteries in the neck and the arterial ring at the base of the brain. The panel reports 47,648 triangles, a mask volume of 12.0 mL and an extent of 112 × 134 × 133 mm.

The surface is labelled "Threshold-based surface" deliberately. It is a mask of HU values, not a vessel segmentation.

### Arteries inside the bone

![Skull surface at 650 HU and above, with the arteries visible through the skull base](presentation/screenshots/04-arteries-and-bone.png)

Adding the Bone preset (650 HU and above) produces the skull surface, with 803,624 triangles and a mask volume of 573.7 mL. The arteries are now largely enclosed, and only small sections are visible through the openings of the skull base. The stepped appearance of the skull reflects the voxel grid, as expected for a threshold surface of a 1 mm volume.

### Clipping plane cutaway

![Coronal clipping plane at minus 15 mm cutting away the front of the skull to show the arteries](presentation/screenshots/05-clipping-cutaway.png)

A coronal plane at −15 mm removes the anterior part of the model and reveals the arteries inside the skull. The cutaway is visual only: it does not cap the cut surface or produce a new cross-section, and the panel states this explicitly.

### Two landmarks and a distance

![Two landmarks, Point A and Point B, with a 43.8 mm distance shown on the slice and in 3D](presentation/screenshots/06-landmarks-distance.png)

Point A was placed on slice 121 at pixel (80, 110), which corresponds to LPS (−14.0, 1.0, 30.5) mm. Point B was placed on slice 151. The application reports a distance of 43.8 mm and draws the same line in the 3D view. This is a straight-line distance between two manually placed points, not an automated or clinical measurement, and it is labelled as such.

### A rejected file

![Import screen rejecting a synthetic MR series with the reason shown](presentation/screenshots/08-import-error.png)

In this case a synthetic MR series was imported. The application rejects it with the exact reason: "Modality MR is not supported; V1 supports CT only." This is the input contract of decision 1 in practice. The screen also confirms that WebGL 2 and Web Workers, the two browser features the application requires, are available.

## Results, limitations and future work

Performance was measured on an M1 MacBook Air. The head phantom imports in about 0.3 s; the Arteries surface takes 0.9 s and the Bone surface 1.4 s. No main-thread task exceeded 76 ms, so the interface remained responsive. The target was a first surface within 12 s.

The current version has the following limitations:

- Only uncompressed, single-frame CT is supported. Most hospital exports use compressed transfer syntaxes and would be rejected.
- Thresholding is not segmentation. HU values vary with contrast timing and scanner settings, so the presets require manual adjustment on other scans.
- Clipping is visual only. There is no capped cross-section and no reslicing in other planes.
- Testing was limited to synthetic data in desktop Chrome and Edge.

The first priority for future work is JPEG and JPEG 2000 decoding, which would make the largest number of real teaching datasets usable. Coronal and sagittal slice views would follow, and then a region-growing tool for vessels in place of a fixed HU band.
