import { MAX_VOXELS } from '../utils/limits';
import { lazy, Suspense, useCallback, useMemo } from 'react';
import { CaseContextPanel } from '../features/case-context/CaseContextPanel';
import { LandmarksPanel } from '../features/measurement/LandmarksPanel';
import {
  createLandmark,
  measurementForSelection,
  nextLandmarkLabel,
} from '../features/measurement/landmarks';
import { MeasurementPanel } from '../features/measurement/MeasurementPanel';
import { AxialSliceViewer } from '../features/slice-viewer/AxialSliceViewer';
import { ClippingPanel } from '../features/viewer-3d/ClippingPanel';
import { StructuresPanel } from '../features/surface-extraction/StructuresPanel';
import type { WindowLevel } from '../features/slice-viewer/windowLevel';
import type { CtVolume } from '../types/volume';
import { useAppState } from './AppStateProvider';
import styles from './Workbench.module.css';

// Three.js is loaded only when the workbench opens (keeps the initial bundle small).
const Viewport3D = lazy(() =>
  import('../features/viewer-3d/Viewport3D').then((module) => ({ default: module.Viewport3D })),
);

const formatVector = (v: readonly number[]) => v.map((n) => n.toFixed(3)).join(', ');
const formatMm = (v: readonly number[]) => v.map((n) => n.toFixed(2)).join(' × ');

/** Screen C — Imaging workbench (design.md §3, §6). */
export function Workbench({ volume }: { volume: CtVolume }) {
  const { state, dispatch } = useAppState();
  const onSliceChange = useCallback(
    (sliceIndex: number) => dispatch({ type: 'slice-selected', sliceIndex }),
    [dispatch],
  );
  const onSliceStep = useCallback(
    (delta: number) => dispatch({ type: 'slice-stepped', delta }),
    [dispatch],
  );
  const onWindowLevelChange = useCallback(
    (windowLevel: WindowLevel) => dispatch({ type: 'window-level-changed', windowLevel }),
    [dispatch],
  );
  const { geometry } = volume;
  const [columns, rows, slices] = geometry.dimensions;
  const { landmarks, selectedLandmarkIds, selectedSliceIndex } = state;

  const onPlaceLandmark = useCallback(
    (pixelColumn: number, pixelRow: number) => {
      const landmark = createLandmark(
        geometry,
        selectedSliceIndex,
        pixelColumn,
        pixelRow,
        nextLandmarkLabel(landmarks),
      );
      if (landmark) dispatch({ type: 'landmark-added', landmark });
    },
    [dispatch, geometry, landmarks, selectedSliceIndex],
  );

  const measurement = useMemo(() => {
    const m = measurementForSelection(landmarks, selectedLandmarkIds);
    if (!m) return null;
    const name = (id: string) => landmarks.find((l) => l.id === id)?.label ?? '?';
    return {
      startId: m.startLandmarkId,
      endId: m.endLandmarkId,
      label: `${name(m.startLandmarkId)} → ${name(m.endLandmarkId)}: ${m.distanceMm.toFixed(1)} mm`,
    };
  }, [landmarks, selectedLandmarkIds]);

  return (
    <div className={styles.workbench}>
      <aside className={styles.panel} aria-label="2D slice">
        <h2 className={styles.panelTitle}>2D slice</h2>
        <AxialSliceViewer
          volume={volume}
          sliceIndex={state.selectedSliceIndex}
          windowLevel={state.windowLevel}
          onSliceChange={onSliceChange}
          onSliceStep={onSliceStep}
          onWindowLevelChange={onWindowLevelChange}
          landmarks={landmarks}
          selectedLandmarkIds={selectedLandmarkIds}
          landmarkMode={state.landmarkMode}
          onPlaceLandmark={onPlaceLandmark}
        />
        <LandmarksPanel />
      </aside>

      <section className={styles.viewport3d} aria-label="3D view">
        <Suspense fallback={<p className={styles.placeholderText}>Loading 3D viewer…</p>}>
          <Viewport3D
            geometry={geometry}
            surfaces={state.activeSurfaces}
            hiddenPresetIds={state.hiddenPresetIds}
            surfaceStatus={state.surfaceStatus}
            clipping={state.clipping}
            landmarks={landmarks}
            selectedLandmarkIds={selectedLandmarkIds}
            measurement={measurement}
          />
        </Suspense>
      </section>

      <aside className={styles.panel} aria-label="Structures and volume information">
        <StructuresPanel volume={volume} />
        <ClippingPanel geometry={geometry} />
        <MeasurementPanel />
        <CaseContextPanel />
        <h2 className={styles.panelTitle}>Volume</h2>
        {volume.downsampling && (
          <p className={styles.reducedNotice} role="status" data-testid="downsample-notice">
            Reduced resolution: the series ({volume.downsampling.sourceDimensions.join(' × ')}) is
            larger than the {MAX_VOXELS.toLocaleString('en-US')}-voxel limit, so each voxel is the
            average of {volume.downsampling.factorXY} × {volume.downsampling.factorXY}
            {volume.downsampling.factorZ > 1 ? ` × ${volume.downsampling.factorZ}` : ''} source
            voxels. Positions and distances stay in true millimetres; fine detail is smoothed.
          </p>
        )}
        <dl className={styles.facts} data-testid="volume-facts">
          <dt>Dimensions</dt>
          <dd>
            {columns} × {rows} × {slices}
          </dd>
          <dt>Voxel spacing</dt>
          <dd>{formatMm(geometry.spacingMm)} mm</dd>
          {volume.downsampling && (
            <>
              <dt>Source</dt>
              <dd>
                {volume.downsampling.sourceDimensions.join(' × ')} at{' '}
                {formatMm(volume.downsampling.sourceSpacingMm)} mm
              </dd>
            </>
          )}
          <dt>HU range</dt>
          <dd>
            {Math.round(volume.minimumHu)} to {Math.round(volume.maximumHu)}
          </dd>
          <dt>Instances</dt>
          <dd>{volume.sourceInstanceCount}</dd>
          <dt>Photometric</dt>
          <dd>{volume.photometricInterpretation}</dd>
          <dt>Origin (LPS mm)</dt>
          <dd>{geometry.originLpsMm.map((n) => n.toFixed(2)).join(', ')}</dd>
          <dt>Column axis</dt>
          <dd>{formatVector(geometry.columnAxisLps)}</dd>
          <dt>Row axis</dt>
          <dd>{formatVector(geometry.rowAxisLps)}</dd>
          <dt>Slice direction</dt>
          <dd>{formatVector(geometry.sliceDirectionLps)}</dd>
        </dl>
        <p className={styles.helper}>
          Slices are ordered by position along the slice normal, not by file name or instance
          number.
        </p>
      </aside>
    </div>
  );
}
