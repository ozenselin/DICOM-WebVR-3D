# Live demo script (4–5 minutes)

This follows the instructor demonstration path in [user-journey.md §6](../user-journey.md) and the local demo script in [implementation-plan.md §7](../implementation-plan.md). The same steps run automatically in `tests/e2e/demoPath.spec.ts` (checks) and `tests/e2e/capture.spec.ts` (screenshots and backup video).

## Before the session

**The day before**
- [ ] `git status` is clean and `npm ci` has been run on the presentation laptop.
- [ ] `npm run test:e2e:prod` passes on that laptop (it builds the app and runs the demo path against the production build).
- [ ] `npm run capture:demo` has produced `presentation-capture/demo-backup.webm` on that laptop; copy it next to the slides.
- [ ] The primary ZIP is at a known local path (e.g. `sample-data/CTA_HEAD_PHANTOM.zip`). Do not download it during the session.

**30 minutes before**
- [ ] Connect power. Close other heavy apps and browser tabs.
- [ ] Turn Wi-Fi off, or be ready to: the demo needs no network.
- [ ] Start the production build: `npm run build && npm run preview -- --host 127.0.0.1`, then open `http://127.0.0.1:4173` in Chrome. (`npm run dev` also works; the production build starts faster and matches the benchmark.)
- [ ] Do one full dry run, then press **Clear case** and leave the app on the Welcome screen.
- [ ] Browser zoom 100 %, window at least 1280 px wide (ideally 1440 × 900 or larger); test on the projector resolution.
- [ ] Slides open on the second screen, with the backup video and screenshots ready.

## Script

| # | Time | Do | Say (key points) | Point at |
|---|---|---|---|---|
| 1 | 0:00–0:20 | Welcome screen visible. | "CT is a stack of 2D images. This app turns a synthetic CT series into a 3D teaching model, entirely in the browser." | The academic notice and the footer. |
| 2 | 0:20–0:50 | Drag the ZIP onto the drop zone (or **Choose CT ZIP**). | "200 slices, 0.9 mm pixels, 1 mm apart. The name in the top bar is a synthetic case alias; nothing is read from DICOM patient fields." | Top bar (alias, slice count); **Volume** facts (spacing, origin). |
| 3 | 0:50–1:35 | Scroll the axial slice with the mouse wheel; drag the slider. | "The files are sorted by their position in space, not by file name. Here the file names actually run backwards." | Slice label (`Slice n / 200 · position mm`), HU readout under the cursor. |
| 4 | 1:35–2:35 | **Arteries** → **Generate surface**; then **Bone** → **Generate surface**. | "A Hounsfield band selects contrast-filled vessels, 150–650 HU. Thin bone shares that range, so bone is removed and a vesselness filter keeps only tube shapes. Bone is 400 HU and above, attached to dense bone. Marching Cubes turns each result into a smooth surface, in a background worker, so the page stays responsive." | The HU band, the triangle count, the "Threshold-based surface" badge. |
| 5 | 2:35–3:20 | Orbit (left-drag), zoom (wheel), **Reset view**. Untick **Show Bone in 3D**, tick it again. Tick **Visual clipping plane**, move the offset slider. | "The clipping plane is a visual cutaway that reveals the arteries inside the skull; it is not a surgical cut." | The cyan plane outline; the arteries inside the bone. |
| 6 | 3:20–4:05 | **Add landmark**, click a point on the slice, move to another slice, click again, press **Esc**. Rotate the 3D view. | "The distance is a manual straight-line measurement between the two points, in patient millimetres. Rotating the view does not change it. It is not an automated or clinical measurement." | The distance readout (right panel), the dashed line and labels in 3D. |
| 7 | 4:05–4:35 | **Export PNG**; then **Export STL** on the Arteries surface. Open the PNG briefly. | "Exports are local downloads. The image carries the academic notice; the STL is in millimetres and contains no patient metadata." | The notice band in the exported PNG. |
| — | 4:35–4:50 | **Clear case**. | "Clearing the case releases the volume and the GPU memory. Nothing was sent anywhere." | Welcome screen again. |

Total: about 4 min 35 s of speaking, 4 min 50 s with Clear case. Machine time for all steps is under 10 s on the reference laptop (see below), so the pace is set by the narration.

## If something goes wrong

| Symptom | Response |
|---|---|
| The ZIP shows an error | Read the message aloud: it states why the input is unsupported. Do not switch to another viewer. Re-select the known-good ZIP. If it still fails, go to backup slide B1. |
| "3D view unavailable" (WebGL) | Hardware acceleration is off or blocked. Continue with the 2D steps, then switch to the backup video for the 3D part. |
| Surface generation seems stuck | Wait 10 s (normal is under 2 s). If nothing appears, press **Clear case**, re-import once, then use the backup video. Do not change thresholds live to "fix" it. |
| Landmark click does nothing | Check that **Add landmark** shows **Done adding** (placement mode is on) and that the click is inside the image. |
| Projector too narrow (< 1280 px) | The app shows "This workbench needs a desktop window at least 1280 px wide". Mirror at a higher resolution or reduce browser zoom. |

## Likely questions

- **Why vtk.js and Three.js?** vtk.js gives a tested Marching Cubes; Three.js gives direct control over the scene, clipping, picking and annotations. vtk.js runs only in the worker and never renders.
- **How do you know the slice order and HU values are right?** They were compared against an independent pydicom reading of the same files (dimensions, spacing, origin, HU minimum/maximum, the sum of all voxels and probe voxels), and the file names run in reverse, so a file-name sort would visibly fail.
- **Why are arteries not always clean?** Thresholds have no anatomy. Partial-volume voxels at bone edges fall in the arterial band; the bone-edge guard removes most of them, and the surface is labelled threshold-based.
- **Could this run on real patient data?** Technically it reads standard CT DICOM, but V1 is restricted to synthetic data and has no clinical validation. Real data would need ethics approval and de-identification, and is out of scope.
- **Does anything leave the laptop?** No. The tests fail on any request to another origin, a static scan finds no network API in the bundle, and the exports were checked for DICOM identity values.
- **How big can a scan be?** V1 caps volumes at 15 million voxels and ZIPs at 200 MB, to stay within browser memory.

## Rehearsal log

| Date | Who / how | Total | Notes |
|---|---|---|---|
| 2026-12-16 | Automated capture run (`npm run capture:demo`, production build, M1 MacBook Air, 1.5 s pause after each step) | 20.5 s wall time, of which ≈ 6.9 s app actions | All steps passed; per-step times in `presentation-capture/timings.json` (slowest: generating bone, 1.5 s including the UI click). Screenshots in `screenshots/` come from this run. |
| | Presenter, spoken run 1 | | |
| | Presenter, spoken run 2 (on the presentation laptop and projector) | | |
