import { useEffect } from 'react';
import { useAppState } from '../../app/AppStateProvider';
import { Button } from '../../components/Button';
import { MAX_LANDMARK_LABEL_LENGTH, formatLps, nextLandmarkLabel } from './landmarks';
import styles from './panels.module.css';

/** Left-panel LANDMARKS section (design.md §6): add mode, list, selection, rename, delete. */
export function LandmarksPanel() {
  const { state, dispatch } = useAppState();
  const { landmarks, selectedLandmarkIds, landmarkMode } = state;

  useEffect(() => {
    if (!landmarkMode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dispatch({ type: 'landmark-mode-set', enabled: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [landmarkMode, dispatch]);

  return (
    <section className={styles.section} aria-label="Landmarks">
      <div className={styles.headerRow}>
        <h2 className={styles.title}>Landmarks</h2>
        <Button
          variant={landmarkMode ? 'primary' : 'secondary'}
          aria-pressed={landmarkMode}
          onClick={() => dispatch({ type: 'landmark-mode-set', enabled: !landmarkMode })}
        >
          {landmarkMode ? 'Done adding' : 'Add landmark'}
        </Button>
      </div>
      {landmarkMode && (
        <p className={styles.instruction} role="status">
          Click the axial slice to place {nextLandmarkLabel(landmarks)}. Press Esc or “Done adding”
          to stop.
        </p>
      )}
      {landmarks.length === 0 ? (
        <p className={styles.helper}>
          No landmarks yet. Landmarks are placed on the axial slice and stored in patient
          coordinates (LPS mm).
        </p>
      ) : (
        <ul className={styles.list} aria-label="Landmark list">
          {landmarks.map((landmark) => {
            const slot = selectedLandmarkIds.indexOf(landmark.id);
            const selected = slot >= 0;
            return (
              <li
                key={landmark.id}
                className={selected ? styles.itemSelected : styles.item}
                data-testid="landmark-item"
              >
                <div className={styles.itemRow}>
                  <button
                    type="button"
                    className={styles.selectButton}
                    aria-pressed={selected}
                    aria-label={`Select ${landmark.label} for measurement`}
                    onClick={() =>
                      dispatch({ type: 'landmark-selection-toggled', id: landmark.id })
                    }
                  >
                    {selected ? (slot === 0 ? 'Start' : 'End') : 'Select'}
                  </button>
                  <input
                    key={landmark.label}
                    className={styles.labelInput}
                    defaultValue={landmark.label}
                    maxLength={MAX_LANDMARK_LABEL_LENGTH}
                    aria-label={`Label for ${landmark.label}`}
                    onBlur={(e) =>
                      dispatch({ type: 'landmark-renamed', id: landmark.id, label: e.target.value })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                  />
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={`Delete ${landmark.label}`}
                    onClick={() => dispatch({ type: 'landmark-removed', id: landmark.id })}
                  >
                    ✕
                  </button>
                </div>
                <div className={styles.meta}>
                  <button
                    type="button"
                    className={styles.linkButton}
                    aria-label={`Show slice ${landmark.sliceIndex + 1}`}
                    onClick={() =>
                      dispatch({ type: 'slice-selected', sliceIndex: landmark.sliceIndex })
                    }
                  >
                    Slice {landmark.sliceIndex + 1}
                  </button>{' '}
                  · px {landmark.pixelColumn}, {landmark.pixelRow} · LPS{' '}
                  {formatLps(landmark.worldLpsMm)} mm
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
