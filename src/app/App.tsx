import { useEffect, useState } from 'react';
import { checkWorkerSupport, type WorkerSupportStatus } from '../workers/workerSupport';
import styles from './App.module.css';

const WORKER_STATUS_LABEL: Record<WorkerSupportStatus, string> = {
  checking: 'Checking…',
  available: 'Available',
  unavailable: 'Unavailable',
};

/**
 * M0 application shell. Feature views (Welcome/Import, Series selection,
 * Imaging workbench) are added in later milestones.
 */
export function App() {
  const [workerStatus, setWorkerStatus] = useState<WorkerSupportStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    void checkWorkerSupport().then((status) => {
      if (!cancelled) setWorkerStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <h1 className={styles.title}>DICOM-WebVR/3D</h1>
        <span className={styles.subtitle}>Local CT-to-3D teaching workbench</span>
      </header>

      <main className={styles.main}>
        <p className={styles.notice}>
          Academic demonstration only. Synthetic data. Not for diagnosis or clinical decisions.
        </p>
        <dl className={styles.statusRow}>
          <dt>Web Workers</dt>
          <dd data-testid="worker-status">{WORKER_STATUS_LABEL[workerStatus]}</dd>
        </dl>
      </main>

      <footer className={styles.footer}>
        Academic simulation only · No real patient data · Not for clinical use
      </footer>
    </div>
  );
}
