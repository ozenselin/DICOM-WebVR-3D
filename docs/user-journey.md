# User Journey and Application Flow

**Product:** DICOM-WebVR/3D  
**Audience:** Student presenter and instructor  
**Primary platform:** Desktop browser, English UI

## 1. Navigation model

V1 is a focused workbench rather than a multi-page SaaS product. Use a simple state-driven flow with three principal views:

1. **Welcome / Import** — project purpose, academic-use notice, and ZIP drop zone.
2. **Series selection** — appears only when the uploaded ZIP contains more than one eligible CT series.
3. **Imaging workbench** — active 2D slice, 3D model, threshold controls, clipping, landmarks, and synthetic case context.

A persistent top bar provides the case alias, load status, `Clear Case`, and an About/Limitations action.

## 2. Primary end-to-end journey

```mermaid
flowchart TD
    A[Open local application] --> B[Read academic-use notice]
    B --> C[Drop CT ZIP or browse]
    C --> D{ZIP and DICOM validation passes?}
    D -- No --> E[Show actionable import error]
    E --> C
    D -- Yes --> F[Group eligible CT instances by Series UID]
    F --> G{More than one eligible series?}
    G -- Yes --> H[Select one series]
    G -- No --> I[Select only series]
    H --> J[Assemble spatial volume]
    I --> J
    J --> K{Geometry valid and within limits?}
    K -- No --> L[Explain unsupported/inconsistent series]
    L --> C
    K -- Yes --> M[Open imaging workbench]
    M --> N[Scroll axial slices / adjust window-level]
    N --> O[Choose Arteries, Bone, or Custom HU band]
    O --> P[Generate mesh in background worker]
    P --> Q[Inspect 3D scene]
    Q --> R[Rotate / zoom / pan / clip]
    R --> S[Place two landmarks]
    S --> T[Read straight-line distance in mm]
    T --> U[Export PNG or STL]
    U --> V[Clear case or finish presentation]
```

## 3. Screen specifications

### Screen A — Welcome / Import

**Purpose:** Make the first action obvious and communicate the safety boundary.

**Elements:**
- Product title: `DICOM-WebVR/3D`.
- Subtitle: `Local CT-to-3D teaching workbench`.
- Visible notice: `Academic demonstration only. Synthetic data. Not for diagnosis or clinical decisions.`
- Large drag-and-drop area and `Choose CT ZIP` button.
- Supported input note: classic CT DICOM, uncompressed Explicit VR Little Endian, one selected series at a time.
- Optional `Load sample instructions` link to a local help panel; do not hardwire a remote download button.
- Technical status row: WebGL 2 availability and browser support.

**Actions:**
- Drop ZIP.
- Open file picker.
- Open About / Limitations.

**States:**
- Idle.
- Drag-over highlight.
- Extracting ZIP.
- Parsing DICOM instances.
- Validation error.
- No eligible CT series.
- Unsupported transfer syntax.
- File/voxel limit exceeded.

### Screen B — Series selection

**Purpose:** Prevent accidentally combining multiple scans, reconstructions, or contrast phases.

**Elements:**
- Series cards with modality, series description (sanitized), instance count, dimensions, pixel spacing, estimated slice spacing, and transfer syntax.
- Warning: `Select one series. Do not combine phases or reconstructions.`
- `Load selected series` and `Back` buttons.

**Rules:**
- Only show series that pass V1 modality and transfer-syntax checks.
- Do not expose Patient Name or Patient ID; use a synthetic alias.
- If only one eligible series exists, skip this screen.

### Screen C — Imaging workbench

**Layout:**
- Top bar: project name, synthetic case alias, scan summary, Clear Case.
- Left panel: axial slice viewer, slice slider/scroll controls, window/level, and the landmark list with `Add landmark` mode (landmarks are placed on the axial slice).
- Main canvas: 3D model, camera controls, orientation widget, reset view.
- Right panel: structure presets, HU range, mesh generation status, structure visibility, clipping controls, measurement readout (landmark distance), case context. This matches the layout in `design.md` §6.

**Primary controls:**
- `Arteries` preset — default lower/upper HU band suitable for the synthetic CTA fixture.
- `Bone` preset — high-HU threshold for skull and cervical spine.
- `Custom range` — lower and upper HU numeric/slider controls.
- `Generate surface` / `Regenerate` button.
- Per-surface show/hide toggle.
- `Clipping plane` enable, offset, and orientation controls.
- `Add landmark` mode, text label, and list of saved landmarks.
- Select two landmarks and show their Euclidean distance in mm.
- `Export PNG` and `Export STL`.

**3D interaction:**
- Left-drag: orbit.
- Wheel/trackpad: zoom.
- Right-drag or configured modifier: pan.
- Double-click: reset camera or use a visible reset button.
- A visible help hint must describe the actual mapping selected in implementation.

**2D interaction:**
- Mouse wheel: previous/next axial slice.
- Slider: jump to slice index.
- Window/level inputs or presets: change grayscale display.
- Click in `Add landmark` mode: place a landmark using the current slice and pixel position.

## 4. Error and edge-case journeys

| Situation | Expected behavior |
|---|---|
| User drops a PDF/image instead of ZIP | Reject with `Choose a ZIP containing supported CT DICOM files.` |
| ZIP is corrupt | Show ZIP extraction error and allow retry. |
| ZIP contains no DICOM Part 10 files | Show no-valid-DICOM message. |
| ZIP contains only MRI | Explain V1 is CT-only; do not display an HU slider. |
| ZIP contains several series | Require a series selection; never merge automatically. |
| Series has mixed dimensions/orientations | Reject with a geometry consistency message. |
| Transfer syntax is unsupported/compressed | Show transfer-syntax UID and explain V1 supports uncompressed Explicit VR Little Endian. |
| Slice order cannot be established | Reject volume assembly; do not guess from filename. |
| Rescale values are missing or ambiguous | Do not call the values HU; disable HU presets or reject the series. |
| Volume exceeds 15 million voxels | Open at reduced resolution (block averaging) with a visible notice; reject before allocation only if it cannot fit even at 4× reduction. |
| ZIP exceeds 200 MB | Reject before reading the file. |
| Mesh has no voxels in chosen HU range | Show `No voxels fall inside this range. Adjust the HU limits.` |
| WebGL 2 unavailable | Show supported-browser instructions. |
| Worker fails | Show processing error and offer retry/clear; do not silently block the UI. |
| User clears a case during processing | Cancel/invalidate the current job, release resources, return to Welcome. |
| Landmark lacks valid physical geometry | Disable mm distance and explain that calibrated geometry is unavailable. |

## 5. First-time versus returning user

V1 has no account or persistent history. Every browser session starts at Welcome. Returning users repeat the local import. The synthetic patient/context JSON is bundled with the app and does not imply a saved patient record.

## 6. Instructor demonstration path

Recommended 4–5 minute presentation flow:

1. **20 sec:** Explain the problem: CT is a stack of 2D images; the app turns a synthetic CT series into a 3D teaching model.
2. **30 sec:** Drop the 7.4 MB synthetic head CTA ZIP; show the imported slice count and physical spacing.
3. **45 sec:** Scroll axial slices and explain that files are sorted using patient geometry.
4. **60 sec:** Generate the arterial surface using an HU band, then generate the bone surface using a higher range. Explain why the synthetic phantom makes the ranges demonstrable.
5. **45 sec:** Rotate the 3D model; hide/show surfaces; move the clipping plane.
6. **45 sec:** Place two landmarks and show the distance in millimetres. Explicitly state it is a manual straight-line measurement, not an automated clinical margin.
7. **30 sec:** Export an image or STL and show the local-only/synthetic-data notice.

Keep the downloaded sample ZIP locally before the presentation. Do not rely on Wi-Fi or download the sample during the live demonstration.

## 7. Demo recovery plan

- Keep a clean copy of the primary sample ZIP in a known local folder.
- Test the ZIP in the exact browser and machine planned for the presentation.
- Start the local app before the lecturer arrives and leave it on the Welcome screen.
- If full-resolution meshing is slow, use the documented preview/downsample path only if it has been implemented and tested; do not improvise by changing thresholds during a failed build.
- Have a previously exported PNG as a backup slide, clearly labelled as an output from the prototype.
- If import fails, explain the unsupported input condition rather than switching to a different online viewer.
