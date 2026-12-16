import { useCallback } from 'react';
import { AxialSliceViewer } from '../features/slice-viewer/AxialSliceViewer';
import type { WindowLevel } from '../features/slice-viewer/windowLevel';
import type { CtVolume } from '../types/volume';
import { useAppState } from './AppStateProvider';
import styles from './Workbench.module.css';

const formatVector = (v: readonly number[]) => v.map((n) => n.toFixed(3)).join(', ');
const formatMm = (v: readonly number[]) => v.map((n) => n.toFixed(2)).join(' × ');

/** Screen C — Imaging workbench (design.md §3). 3D surfaces arrive in M3/M4. */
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
        />
      </aside>

      <section className={styles.viewport3d} aria-label="3D view">
        <div className={styles.placeholder}>
          <p className={styles.placeholderTitle}>3D surfaces not generated yet</p>
          <p className={styles.placeholderText}>
            Bone and arterial surface extraction is added in a later milestone. The volume below is
            loaded and ready for it.
          </p>
        </div>
      </section>

      <aside className={styles.panel} aria-label="Volume information">
        <h2 className={styles.panelTitle}>Volume</h2>
        <dl className={styles.facts} data-testid="volume-facts">
          <dt>Dimensions</dt>
          <dd>
            {columns} × {rows} × {slices}
          </dd>
          <dt>Voxel spacing</dt>
          <dd>{formatMm(geometry.spacingMm)} mm</dd>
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
