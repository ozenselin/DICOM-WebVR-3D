# Design System — `design.md`

**Product:** DICOM-WebVR/3D  
**Design direction:** Focused, dark medical-imaging workstation for an academic demo  
**Language:** English  
**Target viewport:** Desktop, 1280 × 800 minimum

## 1. Design principles

1. **Imaging canvas first:** the 3D view should receive the largest visual area.
2. **Clinical-workstation clarity without clinical claims:** use precise labels and units, but show an academic/synthetic-data notice.
3. **Stable hierarchy:** persistent tool panels, clear section labels, predictable controls.
4. **Data integrity:** show units (HU, mm, slices) next to values; never show unexplained numbers.
5. **Limited visual effects:** avoid decorative gradients, glass effects, heavy shadows, or animations that distract from the model.
6. **Honest state:** distinguish loading, threshold preview, final mesh, empty mask, and error.

## 2. Color tokens

Use CSS custom properties. Do not scatter raw hex values through components.

| Token | Hex | Usage |
|---|---|---|
| `--color-bg` | `#0B1118` | Application background |
| `--color-panel` | `#111B26` | Sidebar and panels |
| `--color-panel-raised` | `#172433` | Raised cards and menus |
| `--color-border` | `#2B3A4B` | Dividers and control borders |
| `--color-text` | `#E8EEF5` | Primary text |
| `--color-text-muted` | `#A3B0BF` | Secondary text |
| `--color-text-subtle` | `#78889B` | Helper text and metadata |
| `--color-primary` | `#55C6D6` | Main action, focus, active state |
| `--color-primary-hover` | `#79D5E0` | Hover state |
| `--color-warning` | `#E9B66B` | Caution / validation warning |
| `--color-danger` | `#E47777` | Error / destructive action |
| `--color-success` | `#73C69A` | Completed validation/process |
| `--color-bone` | `#DDE5EE` | Bone mesh |
| `--color-artery` | `#DF788A` | Arterial mesh |
| `--color-landmark` | `#F3C66C` | Landmark / measurement markers |
| `--color-grid` | `#1E2B39` | 3D scene grid, low contrast |

Structure colours must be accompanied by structure names and visibility controls; colour alone is not sufficient.

## 3. Typography

Use a system font stack to avoid a runtime network request:

```css
font-family: Inter, ui-sans-serif, system-ui, -apple-system,
  BlinkMacSystemFont, "Segoe UI", sans-serif;
```

For technical values use a system monospace stack:

```css
font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
```

| Style | Size | Weight | Usage |
|---|---:|---:|---|
| Page title | 22 px | 650 | App / screen title |
| Panel heading | 14 px | 650 | Side panel section |
| Body | 13 px | 400 | Standard interface text |
| Control label | 12 px | 600 | Form labels |
| Helper | 11 px | 400 | Hints and limitations |
| Numeric readout | 13 px | 550 | HU, mm, dimensions |
| Small badge | 10 px | 650 | Status only |

Avoid large marketing typography. This is a technical workbench, not a landing page.

## 4. Spacing, layout, and shape

- Base spacing unit: 4 px.
- Common spacing: 4, 8, 12, 16, 20, 24, 32 px.
- Main application top bar: 52–56 px high.
- Left panel: 280–320 px.
- Right panel: 280–320 px.
- 3D canvas: flexible central area; minimum usable width 520 px.
- Panel padding: 16 px.
- Section gap: 16 px.
- Control gap: 8 px.
- Border radius: 6 px for controls, 8 px for cards, 10 px for the main workspace shell.
- Border: 1 px solid `--color-border`.
- Shadow: use only a subtle `0 8px 24px rgba(0,0,0,0.18)` for floating menus; panels should be defined mainly by borders and background contrast.

At 1280 × 800, preserve the 3-column workbench with compact panels. Below the minimum width, show an explanatory message rather than attempting an unusable mobile layout.

## 5. Component conventions

### Buttons

- Primary: cyan background, dark text, 6 px radius, 36 px minimum height.
- Secondary: panel background, border, light text.
- Destructive: transparent/dark background with danger border/text.
- Icon-only buttons require an accessible label and tooltip.
- Disable controls when the prerequisite is missing; show a short reason next to the control.

### Inputs and sliders

- Labels above controls.
- Always show units: HU for threshold controls, mm for measurements, slice index/count for slice navigation.
- Show the numeric value adjacent to the slider.
- Use two controls for a HU band (minimum and maximum); validate `min < max`.
- Keep focus outline visible.

### Panels and cards

- Panel header: section title + optional status or collapse control.
- Avoid nested cards inside cards.
- Error banners use a left icon and concise explanation; do not hide errors only in a toast.

### Status display

Use text labels: `Idle`, `Reading ZIP`, `Validating series`, `Building volume`, `Generating surface`, `Ready`, `Error`. Pair with a progress bar where measurable. Do not animate a fake percentage if progress is not known; use stage-based progress instead.

### Medical image canvas

- 2D viewport background: near black `#05080D`.
- 3D viewport background: `#0A111A`.
- Axes and grid subdued; never visually dominate the model.
- Bone surface: off-white.
- Arterial surface: muted rose.
- Landmarks: amber spheres with a visible label.
- Measurement line: amber dashed line with distance label.
- Clipping plane outline: cyan with a semi-transparent plane cue.

## 6. Workbench layout

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ DICOM-WebVR/3D   Synthetic Case A   CT · 200 slices             Clear Case │
├──────────────────┬────────────────────────────────┬─────────────────────────┤
│ AXIAL SLICE      │ 3D RECONSTRUCTION               │ STRUCTURES              │
│                  │                                │                         │
│ [slice canvas]   │                                │ [Arteries] [Bone]       │
│                  │        [3D model]               │ HU range controls       │
│ Slice 78 / 200   │                                │ Generate surface        │
│ [slice slider]   │  orbit / zoom / pan / reset     │ Visibility toggles      │
│                  │                                │                         │
│ Window / Level   │                                │ CLIPPING                │
│                  │                                │ [enable] [offset]       │
│ LANDMARKS        │                                │                         │
│ [add landmark]   │                                │ MEASUREMENTS             │
│ Point A          │                                │ A → B : 12.4 mm         │
│ Point B          │                                │                         │
│                  │                                │ CASE CONTEXT             │
│                  │                                │ Synthetic Patient       │
│                  │                                │ Mock medication list    │
├──────────────────┴────────────────────────────────┴─────────────────────────┤
│ Academic simulation only · No real patient data · Not for clinical use       │
└─────────────────────────────────────────────────────────────────────────────┘
```

The ASCII layout is a structural guide, not a pixel-perfect requirement. If screen height is constrained, allow vertical scrolling in side panels while keeping the 3D canvas stable.

## 7. Interaction states

- **Import idle:** dashed border, upload icon, no visual noise.
- **Drag over:** cyan border/background tint.
- **Processing:** progress stage and Cancel/Clear action.
- **Mesh generation:** show selected HU band and `Generating surface…` label.
- **Empty mask:** show an inline message and retain the current model.
- **Measurement mode:** cursor changes, add-landmark instructions appear, selected landmark uses amber highlight.
- **Clipping active:** show clipping control value and visible plane guide.
- **Academic disclaimer:** persistent but compact footer/banner; never dismiss permanently.

## 8. Motion

- Use transitions of 120–160 ms for hover/focus/background changes.
- No automatic camera motion, spinning models, parallax, animated gradients, or distracting 3D entrance effects.
- Mesh update may use a short fade only if it does not hide long processing or create flicker.

## 9. Responsive behavior

V1 is desktop-only. Main supported viewport is 1280 px and above. At smaller widths:

- Show a clear `Desktop display required` message or compact read-only error state.
- Do not silently stack panels into a mobile UI that makes the 3D viewport unusable.

## 10. Content and terminology rules

Use:
- `Synthetic case`, not `patient record` when referring to the bundled demo.
- `Threshold-based surface`, not `AI segmentation`.
- `Arterial-range mask`, not `artery diagnosis`.
- `Landmark distance`, not `tumour-vessel clearance`.
- `Visual clipping plane`, not `surgical slice`.
- `Academic demonstration only`, not `clinical review`.

Always show units where relevant and use the same terms in the UI, PRD, schema, and code identifiers.
