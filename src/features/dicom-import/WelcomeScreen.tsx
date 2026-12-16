import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useAppState } from '../../app/AppStateProvider';
import { IMPORT_STAGES } from '../../app/appState';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { StageProgress } from '../../components/StageProgress';
import type { ImportStage } from '../../types/import';
import { isWebGl2Available } from '../../utils/browserSupport';
import { checkWorkerSupport, type WorkerSupportStatus } from '../../workers/workerSupport';
import styles from './WelcomeScreen.module.css';

const SUPPORT_LABEL: Record<WorkerSupportStatus, string> = {
  checking: 'Checking…',
  available: 'Available',
  unavailable: 'Unavailable',
};

/** Screen A — Welcome / Import (user-journey.md §3). */
export function WelcomeScreen() {
  const { state, importer } = useAppState();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [workerStatus, setWorkerStatus] = useState<WorkerSupportStatus>('checking');
  const [webGl2] = useState(isWebGl2Available);
  const busy = IMPORT_STAGES.includes(state.importStatus as ImportStage);

  useEffect(() => {
    let cancelled = false;
    void checkWorkerSupport().then((status) => {
      if (!cancelled) setWorkerStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const startImport = (file: File | undefined) => {
    if (file && !busy) void importer.importFile(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    startImport(event.dataTransfer.files[0]);
  };

  return (
    <div className={styles.welcome}>
      <p className={styles.notice}>
        Academic demonstration only. Synthetic data. Not for diagnosis or clinical decisions.
      </p>

      <div
        className={[styles.dropZone, dragOver ? styles.dragOver : '', busy ? styles.busy : '']
          .filter(Boolean)
          .join(' ')}
        data-testid="drop-zone"
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <span className={styles.dropIcon} aria-hidden="true">
          ⇪
        </span>
        <p className={styles.dropTitle}>Open CT ZIP</p>
        <p className={styles.dropHint}>Drag a ZIP here, or choose one from your computer.</p>
        <Button variant="primary" disabled={busy} onClick={() => inputRef.current?.click()}>
          Choose CT ZIP
        </Button>
        <input
          ref={inputRef}
          className={styles.hiddenInput}
          type="file"
          accept=".zip,application/zip"
          aria-label="CT ZIP file"
          data-testid="zip-input"
          onChange={(event) => {
            startImport(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <p className={styles.supported}>
          Supported: classic CT DICOM, uncompressed Explicit VR Little Endian, one series at a time.
          Files stay on this computer.
        </p>
      </div>

      {busy && (
        <div className={styles.progressRow}>
          <StageProgress status={state.importStatus} />
          <Button variant="destructive" onClick={importer.clearCase}>
            Cancel
          </Button>
        </div>
      )}
      {state.importError && <ErrorBanner error={state.importError} />}

      <dl className={styles.statusRow} aria-label="Browser support">
        <div>
          <dt>WebGL 2</dt>
          <dd data-testid="webgl-status">{webGl2 ? 'Available' : 'Unavailable'}</dd>
        </div>
        <div>
          <dt>Web Workers</dt>
          <dd data-testid="worker-status">{SUPPORT_LABEL[workerStatus]}</dd>
        </div>
      </dl>
      {!webGl2 && (
        <p className={styles.warning}>
          WebGL 2 is required for the 3D view. Use a current desktop Chrome or Edge with hardware
          acceleration enabled.
        </p>
      )}
    </div>
  );
}
