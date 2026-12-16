# Presentation package (M8)

Material for the lecturer presentation and live demo. Everything here works offline.

| File | What it is |
|---|---|
| [slides-outline.md](slides-outline.md) | 10 slides with on-slide text, visual, speaker notes, timing and sources, plus 3 backup slides. |
| [demo-script.md](demo-script.md) | 4–5 minute live demo: pre-flight checklist, timed script, recovery plan, likely questions, rehearsal log. |
| [diagrams/architecture.svg](diagrams/architecture.svg) | Architecture: main thread, two workers, local inputs and outputs, no network. |
| [diagrams/pipeline.svg](diagrams/pipeline.svg) | Processing pipeline from ZIP to Three.js scene, with measured results. |
| [screenshots/](screenshots/) | 8 screenshots of the production build (1440 × 900), synthetic data only. |

## Screenshots

| File | Shows | Used on |
|---|---|---|
| `01-welcome.png` | Welcome screen with the academic notice | Backup |
| `02-imported-workbench.png` | Primary phantom imported, axial slice, empty 3D view | Slide 3 |
| `03-arteries.png` | Arterial threshold surface | Slide 6, B1 |
| `04-arteries-and-bone.png` | Arteries and bone | Slides 1, 6 |
| `05-clipping-cutaway.png` | Coronal clipping plane revealing arteries inside the skull | Slide 7, B1 |
| `06-landmarks-distance.png` | Two landmarks, 3D markers and the millimetre distance | Slide 7, B1 |
| `07-exported-view.png` | A PNG exported by the app, with its notice band | Slide 10 |
| `08-import-error.png` | A synthetic MR series rejected with a specific reason | Slide 8, B2 |

## Regenerating captures

```bash
npm run capture:demo
```

This builds the app and runs `tests/e2e/capture.spec.ts` against the production build (`vite preview`, port 4173). It needs the primary ZIP (`sample-data/CTA_HEAD_PHANTOM.zip` or `DICOM_PRIMARY_ZIP`). It overwrites `screenshots/` and writes the backup video and step timings to `presentation-capture/`, which is not committed (the video is about 4 MB and easy to regenerate). `CAPTURE_PACE_MS` sets the pause after each step (default 1500 ms). Video recording needs Playwright's ffmpeg: `npx playwright install ffmpeg`, once.

All images come from the CC0 synthetic phantom or from generated test series; no real patient data is shown. Dataset licence and attribution: `sample-data/README.md` (source: Innerscene, CC0 1.0).
