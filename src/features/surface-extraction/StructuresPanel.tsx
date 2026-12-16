import { useAppState } from '../../app/AppStateProvider';
import { Button } from '../../components/Button';
import type { SurfaceMesh } from '../../types/mesh';
import type { CtVolume } from '../../types/volume';
import { downloadBlob } from '../../utils/download';
import { stlFilename } from '../export/exportNotice';
import { buildBinaryStl } from '../export/stl';
import { SURFACE_STAGES, formatBand, type SurfaceStage } from './surfaceParams';
import {
  ATTACHED_BONE_HU,
  BONE_MARGIN_MM,
  BONE_REACH_MM,
  DENSE_BONE_HU,
  PRESET_ORDER,
  THRESHOLD_PRESETS,
  validateHuBand,
  type ThresholdSettings,
} from './thresholdPresets';
import styles from './StructuresPanel.module.css';

const STAGE_LABEL: Record<SurfaceStage, string> = {
  'building-mask': 'Building HU mask',
  'shape-filter': 'Keeping tube-shaped structures',
  filtering: 'Filtering mask',
  'marching-cubes': 'Running Marching Cubes',
  'building-mesh': 'Building mesh',
};

const numberOrNaN = (text: string) => (text.trim() === '' ? NaN : Number(text));

/** Right-panel STRUCTURES section (design.md §6): presets, HU band, generation, results. */
export function StructuresPanel({ volume }: { volume: CtVolume }) {
  const { state, dispatch, surfaces } = useAppState();
  const { threshold, surfaceStatus, activeSurfaces } = state;
  const generating = surfaceStatus.state === 'generating';
  const bandProblem = validateHuBand(threshold);
  const existing = activeSurfaces.some((s) => s.presetId === threshold.presetId);

  return (
    <section className={styles.panel} aria-label="Structures">
      <h2 className={styles.title}>Structures</h2>

      <div className={styles.presets} role="radiogroup" aria-label="Threshold preset">
        {PRESET_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={threshold.presetId === id}
            className={styles.preset}
            disabled={generating}
            onClick={() => dispatch({ type: 'threshold-preset-selected', presetId: id })}
          >
            <span
              className={styles.swatch}
              style={{ background: THRESHOLD_PRESETS[id].colorHex }}
              aria-hidden="true"
            />
            {THRESHOLD_PRESETS[id].label}
          </button>
        ))}
      </div>

      <div className={styles.band}>
        <label className={styles.field}>
          <span className={styles.label}>Lower (HU)</span>
          <input
            type="number"
            step={10}
            value={Number.isNaN(threshold.minimumHu) ? '' : threshold.minimumHu}
            disabled={generating}
            onChange={(e) =>
              dispatch({
                type: 'threshold-changed',
                changes: { minimumHu: numberOrNaN(e.target.value) },
              })
            }
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Upper (HU)</span>
          <input
            type="number"
            step={10}
            placeholder="no limit"
            value={Number.isFinite(threshold.maximumHu) ? threshold.maximumHu : ''}
            disabled={generating}
            onChange={(e) =>
              dispatch({
                type: 'threshold-changed',
                changes: {
                  maximumHu: e.target.value.trim() === '' ? Infinity : Number(e.target.value),
                },
              })
            }
          />
        </label>
      </div>

      <FilterCheck
        checked={threshold.tubularOnly}
        disabled={generating}
        onChange={(tubularOnly) =>
          dispatch({ type: 'threshold-changed', changes: { tubularOnly } })
        }
        title="Keep tube-shaped structures only"
        hint="Vessel filter: drops bone plates, enhancing organs and blobs that share the arterial HU range."
      />
      <FilterCheck
        checked={threshold.excludeBoneEdges}
        disabled={generating}
        onChange={(excludeBoneEdges) =>
          dispatch({ type: 'threshold-changed', changes: { excludeBoneEdges } })
        }
        title="Exclude bone and bone edges"
        hint={`Removes bone (≥ ${DENSE_BONE_HU} HU, plus ≥ ${ATTACHED_BONE_HU} HU attached to it) and a ${BONE_MARGIN_MM} mm margin of blurred bone edge.`}
      />
      <FilterCheck
        checked={threshold.requireDenseBone}
        disabled={generating}
        onChange={(requireDenseBone) =>
          dispatch({ type: 'threshold-changed', changes: { requireDenseBone } })
        }
        title="Attached to dense bone only"
        hint={`Keeps voxels within ${BONE_REACH_MM} mm of ≥ ${DENSE_BONE_HU} HU bone, so thin bone stays and contrast-filled vessels do not.`}
      />

      <label className={styles.inline}>
        <span className={styles.label}>Remove specks smaller than</span>
        <input
          type="number"
          min={0}
          step={10}
          value={threshold.minimumComponentVoxels}
          disabled={generating}
          onChange={(e) =>
            dispatch({
              type: 'threshold-changed',
              changes: { minimumComponentVoxels: Math.max(0, e.target.valueAsNumber || 0) },
            })
          }
        />
        <span className={styles.label}>voxels</span>
      </label>

      {bandProblem && <p className={styles.problem}>{bandProblem}</p>}

      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={generating || bandProblem !== null}
          onClick={() => void surfaces.generate(volume, threshold)}
        >
          {existing ? 'Regenerate surface' : 'Generate surface'}
        </Button>
        {generating && <Button onClick={surfaces.cancel}>Cancel</Button>}
      </div>

      {surfaceStatus.state === 'generating' && (
        <div className={styles.progress} role="status" aria-live="polite">
          <span>
            Generating surface… {surfaceStatus.label} ({formatBand(surfaceStatus)})
          </span>
          {surfaceStatus.stage && (
            <span className={styles.stage}>
              Step {SURFACE_STAGES.indexOf(surfaceStatus.stage) + 1} of {SURFACE_STAGES.length}:{' '}
              {STAGE_LABEL[surfaceStatus.stage]}
            </span>
          )}
        </div>
      )}
      {surfaceStatus.state === 'empty' && (
        <p className={styles.empty} role="status">
          {surfaceStatus.message}
        </p>
      )}
      {surfaceStatus.state === 'error' && (
        <p className={styles.error} role="alert">
          {surfaceStatus.message}
        </p>
      )}

      {activeSurfaces.length > 0 && (
        <ul className={styles.surfaces} aria-label="Generated surfaces">
          {activeSurfaces.map((mesh) => (
            <SurfaceSummary
              key={mesh.id}
              mesh={mesh}
              visible={!state.hiddenPresetIds.includes(mesh.presetId)}
              onToggle={() =>
                dispatch({ type: 'surface-visibility-toggled', presetId: mesh.presetId })
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function SurfaceSummary({
  mesh,
  visible,
  onToggle,
}: {
  mesh: SurfaceMesh;
  visible: boolean;
  onToggle: () => void;
}) {
  const size = mesh.boundsMm.max.map((max, axis) => max - mesh.boundsMm.min[axis]);
  return (
    <li className={styles.surface} data-testid={`surface-${mesh.presetId}`}>
      <div className={styles.surfaceHead}>
        <span className={styles.swatch} style={{ background: mesh.colorHex }} aria-hidden="true" />
        <span className={styles.surfaceName}>{mesh.label}</span>
        <span className={styles.badge}>Threshold-based surface</span>
      </div>
      <div className={styles.surfaceActions}>
        <label className={styles.visibility}>
          <input type="checkbox" checked={visible} onChange={onToggle} />
          Show {mesh.label} in 3D
        </label>
        <button
          type="button"
          className={styles.exportButton}
          aria-label={`Export ${mesh.label} surface as STL`}
          onClick={() => exportStl(mesh)}
        >
          Export STL
        </button>
      </div>
      <dl className={styles.facts}>
        <dt>HU band</dt>
        <dd>{formatBand(mesh)}</dd>
        <dt>Triangles</dt>
        <dd data-testid={`triangles-${mesh.presetId}`}>
          {mesh.triangleCount.toLocaleString('en-US')}
        </dd>
        <dt>Vertices</dt>
        <dd>{mesh.vertexCount.toLocaleString('en-US')}</dd>
        <dt>Mask volume</dt>
        <dd>{(mesh.maskVolumeMm3 / 1000).toFixed(1)} mL</dd>
        <dt>Extent</dt>
        <dd>{size.map((s) => s.toFixed(0)).join(' × ')} mm</dd>
      </dl>
    </li>
  );
}

/** Selected surface → binary STL in LPS mm, downloaded locally on an explicit click. */
function exportStl(mesh: SurfaceMesh) {
  const stl = buildBinaryStl(mesh);
  downloadBlob(new Blob([stl], { type: 'model/stl' }), stlFilename(mesh.presetId));
}

function FilterCheck({
  checked,
  disabled,
  onChange,
  title,
  hint,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: ThresholdSettings['tubularOnly']) => void;
  title: string;
  hint: string;
}) {
  return (
    <label className={styles.check}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {title}
        <span className={styles.hint}>{hint}</span>
      </span>
    </label>
  );
}
