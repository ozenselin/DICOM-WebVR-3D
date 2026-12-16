import { IMPORT_STAGES, IMPORT_STATUS_LABEL, type ImportStatus } from '../app/appState';
import type { ImportStage } from '../types/import';
import styles from './components.module.css';

/** Stage-based progress: names the current step; never shows a fake percentage. */
export function StageProgress({ status }: { status: ImportStatus }) {
  const index = IMPORT_STAGES.indexOf(status as ImportStage);
  if (index < 0) return null;
  return (
    <div className={styles.stageProgress} role="status" aria-live="polite">
      <div className={styles.stageLabel}>
        <span>{IMPORT_STATUS_LABEL[status]}…</span>
        <span className={styles.stageCount}>
          Step {index + 1} of {IMPORT_STAGES.length}
        </span>
      </div>
      <ol className={styles.stageTrack} aria-hidden="true">
        {IMPORT_STAGES.map((stage, i) => (
          <li key={stage} className={i <= index ? styles.stageDone : undefined} />
        ))}
      </ol>
    </div>
  );
}
