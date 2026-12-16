# Data Schema — `schema.md`

**Project:** DICOM-WebVR/3D  
**Persistence:** Browser memory and local, committed synthetic JSON fixtures only. No database.

## 1. Data model overview

V1 has four categories of data:

1. **DICOM source instances** — file bytes and parsed metadata, held temporarily while importing.
2. **Reconstructed CT volume** — a 3D typed array plus physical geometry.
3. **Derived objects** — threshold masks, generated surface meshes, landmarks, and measurements.
4. **Demo context** — fictional patient/study details and a read-only mock medication list loaded from local JSON.

Do not persist raw DICOM data in `localStorage`, IndexedDB, or a remote database in V1. A browser reload clears the active study.

## 2. Core TypeScript domain types

The following types are an implementation contract, not a demand to copy the exact code verbatim. Keep field names consistent across features.

```ts
export type Modality = "CT";
export type TransferSyntax = "1.2.840.10008.1.2.1"; // Explicit VR Little Endian

export interface DicomInstanceMetadata {
  fileName: string;
  sopInstanceUid: string;
  seriesInstanceUid: string;
  modality: Modality;
  rows: number;
  columns: number;
  bitsAllocated: number;
  bitsStored: number;
  highBit: number;
  pixelRepresentation: 0 | 1;
  photometricInterpretation: "MONOCHROME1" | "MONOCHROME2";
  pixelSpacingMm: [rowSpacing: number, columnSpacing: number];
  imagePositionPatientLps: [number, number, number];
  imageOrientationPatient: [number, number, number, number, number, number];
  sliceThicknessMm?: number;
  rescaleSlope: number;
  rescaleIntercept: number;
  rescaleType?: string;
  transferSyntaxUid: TransferSyntax;
  instanceNumber?: number;
}

export interface SeriesSummary {
  seriesInstanceUid: string;
  seriesDescription: string;      // sanitized: control characters removed, max 64 chars
  modality: string;               // raw value, so ineligible (e.g. MR) series can be explained
  instanceCount: number;
  rows: number;
  columns: number;
  estimatedSliceSpacingMm: number | null; // median gap along the slice normal; null if not establishable
  pixelSpacingMm: [number, number];
  transferSyntaxUid: string;      // raw value, so unsupported syntaxes can be named in errors
  eligible: boolean;
  rejectionReasons: string[];
}

export interface VolumeGeometry {
  dimensions: [x: number, y: number, z: number];
  spacingMm: [x: number, y: number, z: number];
  originLpsMm: [number, number, number];
  columnAxisLps: [number, number, number]; // first Image Orientation Patient triplet
  rowAxisLps: [number, number, number];    // second Image Orientation Patient triplet
  sliceDirectionLps: [number, number, number];
  indexConvention: "x + columns * (y + rows * z)";
  coordinateSystem: "DICOM-LPS";
}

export interface CtVolume {
  id: string;
  seriesInstanceUid: string;
  geometry: VolumeGeometry;
  huData: Float32Array;             // quantitative HU, never window/levelled
  minimumHu: number;
  maximumHu: number;
  photometricInterpretation: "MONOCHROME1" | "MONOCHROME2"; // display-only: MONOCHROME1 inverts 2D grayscale
  createdAtIso: string;
  sourceInstanceCount: number;
  downsampling?: VolumeDownsampling; // present only when the series exceeded the voxel cap
}

// Each voxel is the mean of factorXY² × factorZ source voxels; incomplete edge blocks are dropped.
// geometry then has spacing × factor and its origin at the centre of source block (0, 0, 0).
export interface VolumeDownsampling {
  factorXY: number;               // 1–4, columns and rows
  factorZ: number;                // 1–4, slices (only if in-plane reduction alone is not enough)
  sourceDimensions: [x: number, y: number, z: number];
  sourceSpacingMm: [x: number, y: number, z: number];
}

export interface ThresholdPreset {
  id: "bone" | "arteries" | "custom";
  label: string;
  minimumHu: number;
  maximumHu: number; // inclusive; Infinity = no upper limit (Bone)
  colorHex: string;  // mirrors the structure colour tokens
}

// Editable controls behind AppState.threshold (src/features/surface-extraction/thresholdPresets.ts)
export interface ThresholdSettings {
  presetId: ThresholdPreset["id"];
  minimumHu: number;
  maximumHu: number;
  excludeBoneEdges: boolean;        // remove bone (≥ 650 HU + attached ≥ 400 HU within 6 mm, marrow filled) and a 1.5 mm margin
  tubularOnly: boolean;             // keep tube-shaped structures only (multi-scale Frangi vesselness)
  requireDenseBone: boolean;        // keep band voxels connected to ≥ 650 HU within 6 mm; fill enclosed marrow
  minimumComponentVoxels: number;   // remove 26-connected specks smaller than this; 0 = off
}
// Preset defaults: Arteries 150–650 HU, excludeBoneEdges + tubularOnly;
// Bone ≥ 400 HU, requireDenseBone; Custom 100–300 HU, no shape filters. Speck filter 50 everywhere.
// The surface is the iso-surface at minimumHu of the original HU, restricted to the mask (TRD Stage D).

export interface SurfaceMesh {
  id: string;
  sourceVolumeId: string;
  presetId: ThresholdPreset["id"];
  label: string;
  colorHex: string;
  minimumHu: number;
  maximumHu: number;
  positions: Float32Array;            // xyz, DICOM LPS mm
  indices: Uint32Array | Uint16Array; // Uint16 when vertexCount ≤ 65 536
  normals: Float32Array;              // unit, area-weighted, pointing out of the mask
  vertexCount: number;
  triangleCount: number;
  boundsMm: {
    min: [number, number, number];
    max: [number, number, number];
  };
  maskVoxelCount: number;             // source voxels in the final mask
  maskVolumeMm3: number;              // maskVoxelCount × voxel volume
  createdAtIso: string;
}

export interface Landmark {
  id: string;
  label: string;
  sliceIndex: number;
  pixelColumn: number;
  pixelRow: number;
  worldLpsMm: [number, number, number];
  createdAtIso: string;
}

export interface DistanceMeasurement {
  id: string;
  startLandmarkId: string;
  endLandmarkId: string;
  distanceMm: number;
  method: "euclidean-world-coordinate";
}
```

Landmarks (M5, `src/types/annotations.ts`, `src/features/measurement/landmarks.ts`) are placed on the axial slice: `pixelColumn`/`pixelRow` are integer voxel indices of the clicked pixel and `worldLpsMm = voxelToLps(geometry, pixelColumn, pixelRow, sliceIndex)`. Positions outside the volume are rejected. Default labels are `Point A` … `Point Z` (the first free letter), then `Point 27`, …; labels are trimmed, whitespace-collapsed and capped at 24 characters. `DistanceMeasurement` is **derived, not stored**: `measurementForSelection(landmarks, selectedLandmarkIds)` returns the Euclidean distance between the two selected landmarks' `worldLpsMm` (id `<startId>→<endId>`), or `null`. It therefore has no `createdAtIso` and can never go stale after a rename or delete. (Changed in M5.)

`SeriesSummary` describes every series found in a ZIP, eligible or not, so the importer can explain rejections (for example `Modality MR is not supported; V1 supports CT only.`). This is why `modality`, `transferSyntaxUid` and `estimatedSliceSpacingMm` are wider than in `DicomInstanceMetadata`, which only ever holds validated instances. (Changed in M1.)

If VTK.js produces triangle strips/polygons, convert and triangulate them before storing `indices` as the Three.js index buffer. Do not assume all PolyData cells are already a flat triangle list.

## 3. Demo fixture schemas

### `src/data/demo-patients.json`

```json
[
  {
    "id": "demo-case-head-001",
    "displayName": "Synthetic Case A",
    "ageYears": 54,
    "sex": "Not specified",
    "studyLabel": "Synthetic head and neck CT angiography",
    "modality": "CT",
    "indication": "Teaching scenario: 3D anatomy and landmark measurement",
    "synthetic": true,
    "notice": "Fictional teaching record; not a real patient."
  }
]
```

These values are illustrative and should be edited to match the instructor's chosen narrative. The displayed alias must not be read from DICOM Patient Name or Patient ID tags.

### `src/data/demo-medications.json`

```json
[
  {
    "id": "demo-med-001",
    "caseId": "demo-case-head-001",
    "displayName": "Demo Medication A",
    "mockCategory": "Mock controlled category A",
    "status": "Active",
    "synthetic": true
  },
  {
    "id": "demo-med-002",
    "caseId": "demo-case-head-001",
    "displayName": "Demo Medication B",
    "mockCategory": "Mock reference category B",
    "status": "Historical",
    "synthetic": true
  }
]
```

This file is a UI demonstration fixture only. Do not add real active ingredients, strengths, dose schedules, prescribing guidance, interaction warnings, or links to commercial drug databases. If the medication dataset is not explicitly assessed by the course, it may be omitted from the visible workbench while remaining documented as an optional fixture.

Both files ship with the values above (M6). `src/features/case-context/caseContext.ts` types them as `DemoCase` and `DemoMedication` and validates them at load. An entry is dropped, not shown, unless it has `synthetic: true`, all required non-empty fields, `modality: "CT"` (cases), and a `status` of `Active` or `Historical` with a known `caseId` (medications). Entries with identity or prescribing keys (patient name/ID, birth, MRN, address, phone, ingredient, strength, dose, schedule, route, frequency, interaction, prescri…) are also dropped. V1 shows the first valid case (`DEMO_CONTEXT`) as the alias in the top bar and in the read-only Case context panel, together with its medications. The alias is never derived from the imported DICOM.

### Export formats (M6)

- **PNG** (`dicom-webvr-3d-view-synthetic.png`): the current 3D view at drawing-buffer resolution, with a notice band underneath: `DICOM-WebVR/3D · Academic simulation · Synthetic data · Not for clinical use`. The browser's canvas encoder writes no text, time or EXIF chunks, and no DICOM metadata is added.
- **STL** (`dicom-webvr-3d-<presetId>-surface-synthetic.stl`): binary STL of one selected surface. The 80-byte header is fixed: `DICOM-WebVR/3D academic simulation; synthetic data; LPS mm; not clinical` (it never starts with `solid`). It is followed by a `uint32` triangle count and 50 bytes per facet: a unit normal, three vertices and a 0 attribute. Vertices are the stored LPS millimetres unchanged (1 unit = 1 mm, +Z superior). Facets are oriented outwards using the vertex normals.
- Exports run only on an explicit click and download locally through a short-lived object URL. The URL is revoked after 10 s, or at once on Clear Case or a new import.

## 4. Relationships

```mermaid
erDiagram
    SERIES ||--|{ DICOM_INSTANCE : contains
    SERIES ||--|| CT_VOLUME : reconstructs
    CT_VOLUME ||--o{ THRESHOLD_PRESET : processes_with
    CT_VOLUME ||--o{ SURFACE_MESH : generates
    CT_VOLUME ||--o{ LANDMARK : locates
    LANDMARK ||--o{ DISTANCE_MEASUREMENT : endpoint
    DEMO_CASE ||--o{ DEMO_MEDICATION : lists
```

- A series contains one or more eligible DICOM instances.
- Exactly one selected series creates one active volume.
- A volume can produce multiple masks and surface meshes.
- A landmark is always attached to the active volume coordinate system.
- A distance measurement references two existing landmarks.
- Demo case context is linked to a local synthetic case ID, not to a DICOM patient identifier.

## 5. DICOM geometry and numerical rules

### Slice ordering

Do not sort by filename or `InstanceNumber` as the primary method. Let `r` and `c` be the two direction-cosine triplets from Image Orientation Patient. Compute the slice normal `n = normalize(r × c)`. For every slice position `p`, compute `s = dot(p, n)`. Sort by `s` ascending (or descending consistently) and record the chosen orientation.

### Pixel-to-patient mapping

For column `i`, row `j`, image origin `IPP`, the first and second direction-cosine triplets from Image Orientation Patient, and Pixel Spacing `[rowSpacing, columnSpacing]`, map the pixel centre using the DICOM convention:

`P = IPP + i × columnSpacing × firstDirectionCosine + j × rowSpacing × secondDirectionCosine`.

In `VolumeGeometry`, call the first triplet `columnAxisLps` (direction of increasing column index) and the second `rowAxisLps` (direction of increasing row index). Use this same mapping for every slice and its physical position.

### HU conversion

`HU = storedPixelValue × RescaleSlope + RescaleIntercept` for supported CT pixels. Apply per instance, since values may differ by slice. Validate the rescale type/context before labelling values HU. Do not apply a display window/level transform to the quantitative HU data array.

### Slice spacing

Use physical positions projected onto the slice normal to estimate distance between adjacent instances. `SliceThickness` describes nominal reconstructed slice thickness and is not necessarily the same as centre-to-centre spacing. Measurements use the assembled volume geometry, not a guessed z spacing.

Volume assembly (M2, `src/utils/volumeGeometry.ts`) requires a regular, unsheared stack and otherwise rejects the series with a reason:

- slice spacing = median gap along `n`; every gap must be within `max(0.001 mm, 1 % of the median)` of it;
- no two slices may share a position (gap ≤ 0.001 mm);
- every slice origin must lie on the line through the first origin along `n` within 0.01 mm (rejects gantry tilt / shear).

`VolumeGeometry.dimensions = [columns, rows, slices]`, `spacingMm = [columnSpacing, rowSpacing, sliceSpacing]`, `originLpsMm` = IPP of the first slice after the ascending sort, and `sliceDirectionLps = n`, so voxel `(x, y, z)` maps to `origin + x·spacingX·columnAxis + y·spacingY·rowAxis + z·spacingZ·n`.

### LPS and Three.js coordinates

DICOM patient coordinates are LPS. Pick one explicit conversion into the Three.js scene coordinate convention (for example LPS to RAS, then scene axes). Put it in one tested utility and never apply additional unexplained sign flips in rendering components. All measurements must be calculated in one patient/world coordinate system before display.

Chosen convention (M4, `src/features/viewer-3d/sceneCoordinates.ts`): scene `+x` = patient Left, `+y` = Superior, `+z` = Anterior, i.e. `scene = R · (p − c)` with `R = [[1,0,0],[0,0,1],[0,−1,0]]` (a proper rotation, det +1) and `c` = LPS centre of the volume (`volumeCentreLps`). Mesh arrays stay in LPS; only the model group's matrix (`lpsToSceneMatrix`, `sceneMatrix.ts`) applies `R` and `c`. The default camera is on `+z` with `+y` up (anterior view: patient right on the viewer's left). `sceneToLps` is the inverse, for picking. Measurements are computed in LPS, never in scene units.

## 6. In-memory application state

Suggested reducer state:

```ts
export interface AppState {
  view: "welcome" | "series-selection" | "workbench";
  importStatus:
    | "idle"
    | "extracting"
    | "parsing"
    | "validating"
    | "building-volume"
    | "ready"
    | "error";
  importError: ImportError | null; // { code, message, details? } from src/types/import.ts
  seriesOptions: SeriesSummary[];
  selectedSeriesUid: string | null;
  activeVolume: CtVolume | null;
  activeSurfaces: SurfaceMesh[];
  landmarks: Landmark[];
  selectedLandmarkIds: [string | null, string | null]; // [start, end]; the newest two picks
  landmarkMode: boolean; // "Add landmark" placement mode (M5)
  selectedSliceIndex: number;
  windowLevel: { window: number; level: number };
  threshold: ThresholdSettings;
  surfaceStatus:
    | { state: "idle" }
    | { state: "generating"; presetId; label; minimumHu; maximumHu; stage: SurfaceStage | null }
    | { state: "empty" | "error"; message: string };
  hiddenPresetIds: ThresholdPreset["id"][]; // display-only surface visibility (M4)
  clipping: ClippingSettings; // src/features/viewer-3d/clipping.ts (M5)
}

interface ClippingSettings {
  enabled: boolean;
  axis: "axial" | "coronal" | "sagittal"; // plane normal along LPS +S, +A (−P), +L
  removeSide: "positive" | "negative";   // which side of the plane is cut away
  offsetMm: number;                      // plane position along the axis, from the volume centre
}
```

As of M5 `src/app/appState.ts` implements every field above. `measurements` was dropped from state: the single active distance is derived from `selectedLandmarkIds` (see `DistanceMeasurement`). Placing a landmark auto-selects it (newest two kept), so two clicks give a distance. Deleting a landmark also removes it from the selection. `clipping` replaces the earlier `{ enabled, offset, normal }` draft: V1 offers only the three anatomical planes, and `offsetMm` is clamped to the volume's extent along the axis (`clippingRangeMm`). `clippingPlaneInScene` converts it to a Three.js plane (`normal · p + constant ≥ 0` is kept) in scene coordinates. Clipping applies to surface meshes only; landmarks, the measurement line and labels are never clipped. Landmarks, selection, mode and clipping reset when a new volume loads. `activeSurfaces` holds at most one surface per preset (regenerating replaces it) and is cleared when a new volume loads.

Worker messages should be discriminated unions with a job ID so stale work can be ignored when a case is cleared or a new threshold request supersedes an old one.

Import worker protocol (`src/workers/messages.ts`):

| Direction | Message | Notes |
| --- | --- | --- |
| main → worker | `{ type: "inspect-zip", jobId, zipBuffer }` | `zipBuffer` is transferred. The worker retains the parsed instances of eligible series only. |
| main → worker | `{ type: "build-volume", jobId, seriesInstanceUid }` | Builds from the retained instances; releases them after success. |
| worker → main | `{ type: "import-progress", jobId, stage }` | `stage`: `extracting` · `parsing` · `validating` · `building-volume`. |
| worker → main | `{ type: "inspect-zip-result", jobId, result: ImportResult }` | |
| worker → main | `{ type: "build-volume-result", jobId, result: VolumeBuildResult }` | `VolumeBuildResult = { ok: true; volume: CtVolume } \| { ok: false; error: ImportError }`; `volume.huData.buffer` is transferred. Assembly failures use code `volume-assembly-failed`. |
| worker → main | `{ type: "worker-failure", jobId, message }` | Unexpected exception; no file content is logged. |

Surface worker protocol (`src/workers/messages.ts`, M3):

| Direction | Message | Notes |
| --- | --- | --- |
| main → worker | `{ type: "set-volume", jobId, volumeId, geometry, huData }` | `huData` is **copied** (the 2D viewer keeps its own); sent once per volume per worker. |
| main → worker | `{ type: "extract-surface", jobId, volumeId, params: SurfaceRequestParams }` | `params` = band, label, colour, `excludeBone`, `tubularOnly`, `requireDenseBone` (booleans), `minimumComponentVoxels`. |
| worker → main | `{ type: "surface-progress", jobId, stage }` | `stage`: `building-mask` · `shape-filter` (only with `tubularOnly`) · `filtering` · `marching-cubes` · `building-mesh`. |
| worker → main | `{ type: "extract-surface-result", jobId, result }` | `result = { ok: true; mesh: SurfaceMesh } \| { ok: false; kind: "invalid-band" \| "empty-mask" \| "failed"; message }`; mesh buffers are transferred. |
| worker → main | `{ type: "worker-failure", jobId, message }` | Unexpected exception. |

Cancellation: Marching Cubes cannot be interrupted inside the worker, so a superseding request, Cancel, a new import or Clear Case **terminates** the surface worker; the next request starts a new one and re-sends the volume.

## 7. Validation constraints

- `rows`, `columns`, instance count, pixel spacing, orientation, and transfer syntax must be validated before allocating `huData`.
- The product-level V1 cap is 15 million voxels and 200 MB compressed ZIP. Larger series are block-averaged on import (in-plane first, then slices, each by at most 4×) until they fit, with a visible "Reduced resolution" notice; only series that do not fit even then are rejected (`CtVolume.downsampling`). ZIP entries may expand to at most 1 GB in total (ZIP-bomb guard).
- A series needs at least 2 slices and a non-zero median slice spacing to be eligible.
- `minimumHu` must be less than `maximumHu`.
- Distances must be finite, non-negative, and calculated from world coordinates in mm.
- A landmark must reference a valid `sliceIndex`, `pixelColumn`, and `pixelRow` within the volume.
- Mesh indices must be within bounds, positions finite, and the mesh must contain at least one triangle (`validateMesh`). An empty mask is reported as `empty-mask`, not as an error, and existing surfaces are kept.
- Imported DICOM Patient Name, Patient ID, Birth Date, and other identifying tags must not be propagated into UI, logs, demo JSON, or exports.

## 8. Persistence and cleanup

V1 has no database. The active volume, masks, surfaces, and annotations are transient in-memory objects. On Clear Case:

1. Cancel or invalidate active worker job IDs.
2. Terminate dedicated workers if safe to do so.
3. Dispose of Three.js geometry, materials, render targets, and controls.
4. Release object URLs (export downloads, `revokePendingDownloads`) and remove canvas listeners.
5. Clear large typed arrays and reducer state.
6. Return to Welcome.

No patient/image state is written to `localStorage` or sent over the network.
