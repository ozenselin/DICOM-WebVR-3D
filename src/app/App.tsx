import { Button } from '../components/Button';
import { DEMO_CONTEXT } from '../features/case-context/caseContext';
import { WelcomeScreen } from '../features/dicom-import/WelcomeScreen';
import { SeriesSelectionScreen } from '../features/series-selection/SeriesSelectionScreen';
import { AppStateProvider, useAppState } from './AppStateProvider';
import { Workbench } from './Workbench';
import styles from './App.module.css';

export function App() {
  return (
    <AppStateProvider>
      <AppShell />
    </AppStateProvider>
  );
}

function AppShell() {
  const { state, importer } = useAppState();
  const volume = state.activeVolume;
  const hasCase = volume !== null || state.seriesOptions.length > 0;

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <h1 className={styles.title}>DICOM-WebVR/3D</h1>
        {volume && DEMO_CONTEXT.demoCase && (
          <span className={styles.caseAlias} data-testid="case-alias">
            {DEMO_CONTEXT.demoCase.displayName}
          </span>
        )}
        {volume ? (
          <span className={styles.scanSummary} data-testid="scan-summary">
            CT · {volume.sourceInstanceCount} slices · {volume.geometry.dimensions[0]} ×{' '}
            {volume.geometry.dimensions[1]} px
          </span>
        ) : (
          <span className={styles.subtitle}>Local CT-to-3D teaching workbench</span>
        )}
        <span className={styles.spacer} />
        {hasCase && (
          <Button variant="destructive" onClick={importer.clearCase}>
            Clear case
          </Button>
        )}
      </header>

      <p className={styles.desktopOnly} role="note">
        This workbench needs a desktop window at least 1280 px wide.
      </p>

      <main className={styles.main}>
        {state.view === 'welcome' && <WelcomeScreen />}
        {state.view === 'series-selection' && <SeriesSelectionScreen />}
        {state.view === 'workbench' && volume && <Workbench volume={volume} />}
      </main>

      <footer className={styles.footer}>
        Academic simulation only · No real patient data · Not for clinical use
      </footer>
    </div>
  );
}
