import { useAppState } from '../../app/AppStateProvider';
import type { VolumeGeometry } from '../../types/volume';
import styles from '../measurement/panels.module.css';
import {
  AXIS_LABEL,
  SIDE_LABEL,
  clippingRangeMm,
  type ClippingAxis,
  type ClippingSide,
} from './clipping';

const AXES: ClippingAxis[] = ['axial', 'coronal', 'sagittal'];
const SIDES: ClippingSide[] = ['positive', 'negative'];

/** Right-panel CLIPPING section: visual cutaway plane (design.md §6, §7). */
export function ClippingPanel({ geometry }: { geometry: VolumeGeometry }) {
  const { state, dispatch } = useAppState();
  const { clipping } = state;
  const range = clippingRangeMm(geometry, clipping.axis);
  const min = Math.floor(range.min);
  const max = Math.ceil(range.max);

  return (
    <section className={styles.section} aria-label="Clipping">
      <h2 className={styles.title}>Clipping</h2>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={clipping.enabled}
          onChange={(e) =>
            dispatch({ type: 'clipping-changed', changes: { enabled: e.target.checked } })
          }
        />
        Visual clipping plane
      </label>
      <div className={styles.fieldRow}>
        <label className={styles.field}>
          <span className={styles.label}>Plane</span>
          <select
            value={clipping.axis}
            disabled={!clipping.enabled}
            onChange={(e) =>
              dispatch({
                type: 'clipping-changed',
                changes: { axis: e.target.value as ClippingAxis, offsetMm: 0 },
              })
            }
          >
            {AXES.map((axis) => (
              <option key={axis} value={axis}>
                {AXIS_LABEL[axis]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Remove</span>
          <select
            value={clipping.removeSide}
            disabled={!clipping.enabled}
            onChange={(e) =>
              dispatch({
                type: 'clipping-changed',
                changes: { removeSide: e.target.value as ClippingSide },
              })
            }
          >
            {SIDES.map((side) => (
              <option key={side} value={side}>
                {SIDE_LABEL[clipping.axis][side]} side
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={styles.field}>
        <span className={styles.label}>
          Offset from centre:{' '}
          <span data-testid="clipping-offset">{clipping.offsetMm.toFixed(0)} mm</span> (towards{' '}
          {SIDE_LABEL[clipping.axis].positive.toLowerCase()})
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={Math.min(max, Math.max(min, clipping.offsetMm))}
          disabled={!clipping.enabled}
          aria-label="Clipping offset (mm)"
          onChange={(e) =>
            dispatch({ type: 'clipping-changed', changes: { offsetMm: Number(e.target.value) } })
          }
        />
      </label>
      <p className={styles.helper}>
        A visual cutaway of the rendered surfaces. It does not create a capped cross-section.
        Landmarks stay visible.
      </p>
    </section>
  );
}
