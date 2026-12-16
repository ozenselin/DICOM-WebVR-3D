import { useState } from 'react';
import { useAppState } from '../../app/AppStateProvider';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { StageProgress } from '../../components/StageProgress';
import styles from './SeriesSelectionScreen.module.css';

/** Screen B — Series selection; shown only when several eligible series exist. */
export function SeriesSelectionScreen() {
  const { state, importer } = useAppState();
  const eligible = state.seriesOptions.filter((series) => series.eligible);
  const [chosen, setChosen] = useState<string | null>(eligible[0]?.seriesInstanceUid ?? null);
  const busy = state.importStatus === 'building-volume';

  return (
    <div className={styles.screen}>
      <h2 className={styles.heading}>Select one CT series</h2>
      <p className={styles.warning}>Select one series. Do not combine phases or reconstructions.</p>

      <fieldset className={styles.list} disabled={busy}>
        <legend className={styles.legend}>Eligible series</legend>
        {eligible.map((series) => (
          <label key={series.seriesInstanceUid} className={styles.card}>
            <input
              type="radio"
              name="series"
              value={series.seriesInstanceUid}
              checked={chosen === series.seriesInstanceUid}
              onChange={() => setChosen(series.seriesInstanceUid)}
            />
            <span className={styles.cardBody}>
              <span className={styles.title}>{series.seriesDescription || 'Untitled series'}</span>
              <span className={styles.meta}>
                {series.modality} · {series.instanceCount} instances · {series.columns} ×{' '}
                {series.rows} px · {series.pixelSpacingMm[1]} × {series.pixelSpacingMm[0]} mm ·{' '}
                {series.estimatedSliceSpacingMm?.toFixed(2) ?? '—'} mm slice spacing
              </span>
              <span className={styles.syntax}>Transfer syntax {series.transferSyntaxUid}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {busy && <StageProgress status={state.importStatus} />}
      {state.importError && <ErrorBanner error={state.importError} />}

      <div className={styles.actions}>
        <Button onClick={importer.clearCase}>Back</Button>
        <Button
          variant="primary"
          disabled={!chosen || busy}
          onClick={() => chosen && void importer.selectSeries(chosen)}
        >
          Load selected series
        </Button>
      </div>
    </div>
  );
}
