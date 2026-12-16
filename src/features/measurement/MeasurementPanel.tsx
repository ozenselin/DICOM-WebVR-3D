import { useAppState } from '../../app/AppStateProvider';
import { measurementForSelection } from './landmarks';
import styles from './panels.module.css';

/** Right-panel MEASUREMENTS section: manual straight-line landmark distance in mm. */
export function MeasurementPanel() {
  const { state } = useAppState();
  const measurement = measurementForSelection(state.landmarks, state.selectedLandmarkIds);
  const label = (id: string) => state.landmarks.find((l) => l.id === id)?.label ?? '?';

  return (
    <section className={styles.section} aria-label="Measurements">
      <h2 className={styles.title}>Measurements</h2>
      {measurement ? (
        <div className={styles.readout} data-testid="landmark-distance">
          <span className={styles.readoutLabel}>Landmark distance</span>
          <span className={styles.readoutValue}>
            {label(measurement.startLandmarkId)} → {label(measurement.endLandmarkId)}:{' '}
            <strong data-testid="landmark-distance-mm">
              {measurement.distanceMm.toFixed(1)} mm
            </strong>
          </span>
        </div>
      ) : (
        <p className={styles.helper}>
          Select two landmarks in the list to measure the straight-line distance between them.
        </p>
      )}
      <p className={styles.helper}>
        Manual straight-line distance between two placed points, calculated in patient coordinates
        (LPS mm). It is not an automated or clinical measurement.
      </p>
    </section>
  );
}
