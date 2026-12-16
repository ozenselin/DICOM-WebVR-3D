# AI Coding Rules — `rules.md`

**Project:** DICOM-WebVR/3D  
**Applies to:** Claude Code, Windsurf, or any coding assistant working in this repository

## 1. Read before editing

At the beginning of every task, read:

1. `docs/PRD.md`
2. `docs/TRD.md`
3. `docs/user-journey.md`
4. `docs/design.md`
5. `docs/schema.md`
6. `docs/implementation-plan.md`
7. `docs/tracker.md`
8. `docs/rules.md`

Then inspect the relevant source files and tests. Do not assume the tracker or earlier conversation is more current than the repository.

## 2. Product boundaries

- This is an academic demonstration, not clinical software.
- Use synthetic DICOM data and synthetic patient/context fixtures only in the repository, tests, fixtures, screenshots and presentation material.
- Decision (2026-12-16): the user may open public, de-identified research CT datasets locally in the app (processing stays in the browser). Such data is never committed, bundled, used as a test fixture, or shown in project material.
- Do not add diagnostic labels, treatment advice, surgery recommendations, AI tumour detection, vessel-invasion claims, or clinical-margin calculations.
- Describe meshes as threshold-based surfaces, not clinically validated segmentations.
- Describe measurements as manual straight-line landmark distances in millimetres.
- Keep the academic-use disclaimer visible in the app and exports where appropriate.
- V1 is CT-only. Do not add MRI HU controls. MRI support requires a separate PRD/TRD decision.
- V1 is local-only. Do not add API endpoints, cloud processing, upload features, remote telemetry, authentication, or external storage.

## 3. Architecture boundaries

- Keep a modular monolithic React + TypeScript + Vite app.
- Three.js owns the visible 3D scene, camera, controls, clipping, picking, annotations, and export.
- vtk.js is used for image-volume isosurface extraction only; it does not become a second visible renderer.
- `dicom-parser` parses the approved DICOM subset; `fflate` extracts ZIP files.
- Expensive parsing, volume assembly, thresholding, and surface generation must run in Web Workers.
- Do not introduce a backend, database, microservices, Firebase, Supabase, Redis, Docker, Kubernetes, or serverless services in V1.
- Keep DICOM geometry conversion in one tested module. Do not scatter axis flips across components.
- Keep volume indexing convention stable and documented.

## 4. DICOM correctness rules

- Never sort the volume by filename as the primary rule.
- Use Image Orientation Patient to derive the slice normal and Image Position Patient to sort slices spatially.
- Never assume `SliceThickness` equals centre-to-centre slice spacing.
- Apply Rescale Slope and Rescale Intercept before HU thresholding, per instance.
- Do not apply window/level to the quantitative HU volume.
- Respect Bits Allocated, Bits Stored, High Bit, Pixel Representation, and endianness.
- Do not interpret encapsulated/compressed Pixel Data as raw pixels.
- Do not silently accept unsupported transfer syntax, mixed modalities, enhanced multi-frame images, irregular geometry, or missing calibration metadata.
- Do not combine separate Series Instance UIDs or contrast phases into one volume.
- Do not expose or log Patient Name, Patient ID, Birth Date, or other identifying tags. Use a synthetic alias from local JSON.
- Do not claim HU unless the modality, metadata, and supported conversion justify that label.

## 5. Medical/clinical safety and synthetic data

- Use only the approved synthetic phantom datasets for default tests and demos.
- Preserve each dataset's licence and source attribution in `sample-data/README.md` and presentation notes.
- Never commit real patient DICOM files or data of uncertain provenance.
- The medication context is fictional and read-only. Do not insert real active ingredients, doses, prescribing advice, or drug-interaction logic.
- Never describe the application as validated, certified, diagnostic, or suitable for preoperative decisions.
- Do not create a feature that estimates surgical risk or vessel involvement from thresholded geometry.

## 6. Coding conventions

- TypeScript strict mode; avoid `any`. If a third-party API forces an unsafe type, isolate the cast and explain it.
- Use descriptive names and small functions with one responsibility.
- Prefer explicit domain types in `src/types/` and pure utilities in `src/utils/`.
- Use React function components and hooks; avoid unnecessary class components.
- Keep components focused; do not put DICOM parsing or Marching Cubes logic inside React components.
- Keep worker message contracts typed and include job IDs to ignore stale results.
- Use English for code identifiers, comments, UI text, errors, tests, and documentation.
- Comments should explain reasoning or non-obvious geometry/format decisions; do not narrate obvious code.
- Handle expected errors at module boundaries and return actionable error types/messages.
- Dispose of Three.js objects and clear worker/array resources deliberately.
- Avoid speculative abstractions and premature generalization.

## 7. Change management

- Make the smallest change that satisfies the request.
- Do not rewrite or refactor unrelated modules.
- Do not change public TypeScript interfaces without checking `schema.md` and updating it in the same change.
- Do not change architecture, dependencies, file structure, supported DICOM formats, threshold semantics, or privacy behavior without explicitly reporting the proposed change first.
- Ask before adding a runtime dependency. Development-only dependencies also need a short justification in TRD.
- Do not change package versions unless needed to resolve a documented compatibility/security issue; retain the lockfile.
- Do not edit all eight project docs as a side effect of a small code change. Update only the docs affected by the change.
- If a requirement is unclear, make no hidden assumption; list the exact ambiguity and choose the least risky behavior only when the implementation can proceed safely.

## 8. Testing requirements

After a code change, run the narrowest relevant tests first, then the full checks when practical:

```bash
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run build
```

- Add or update tests with every behavior change.
- Add numeric tests for pixel decoding, HU conversion, slice order, physical spacing, coordinate transforms, and distances.
- Do not test only with screenshots or manually eyeballed geometry.
- Do not mark a tracker item Done unless the acceptance behavior is verified and test evidence is recorded.
- Do not change a failing test to make it pass unless the expected behavior was wrong and the reason is documented.
- All tests must run locally; do not require a remote service or upload of sample data.

## 9. UI and design rules

- Follow `design.md` tokens and component conventions.
- Keep the UI English-only and desktop-first.
- Show units for HU, mm, slice count, and voxel spacing.
- Provide progress/error/empty states for every expensive processing action.
- Do not show fake percentage progress.
- Do not let a long worker task freeze the React UI.
- Do not use colour as the sole way to identify a surface.
- Keep the synthetic/academic notice visible.

## 10. Data and export rules

- Do not store DICOM bytes in `localStorage` or upload them.
- Do not store patient-identifying metadata.
- Do not include DICOM metadata in STL or PNG unless explicitly reviewed and needed.
- Export only when the user explicitly clicks an export control.
- Release object URLs and dispose geometry/materials/renderers/workers on clear/unmount.
- Keep sample ZIPs out of Git; `.gitignore` must exclude local `sample-data/` contents.
- Exception for the GitHub Pages build only: the two CC0 synthetic phantoms may be published next to the app. `npm run samples:fetch` downloads them from the original source at build time with pinned SHA-256 hashes, so they are never committed. The app may request only these same-origin `samples/*.zip` files (`bundledSamples.ts`, the single allowed network request; enforced by `tests/integration/noNetwork.test.ts`).

## 11. Required response format for coding-agent tasks

Before editing, briefly report:
- the requirement being addressed;
- relevant files to inspect/change;
- implementation plan;
- tests to add/run.

After editing, report:
- files changed;
- behavior implemented;
- tests and commands run, with actual results;
- known limitations or failures;
- tracker/documentation updates.

Never claim tests passed unless they were run and passed. Never claim a medical algorithm is correct solely because the 3D scene rendered.
