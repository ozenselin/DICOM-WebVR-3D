import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { CtVolume } from '../../types/volume';
import { dot } from '../../utils/sliceGeometry';
import { voxelIndex, voxelToLps } from '../../utils/volumeGeometry';
import {
  MIN_WINDOW_WIDTH,
  WINDOW_PRESETS,
  renderAxialSlice,
  type WindowLevel,
} from './windowLevel';
import styles from './AxialSliceViewer.module.css';

export interface AxialSliceViewerProps {
  volume: CtVolume;
  sliceIndex: number;
  windowLevel: WindowLevel;
  onSliceChange: (sliceIndex: number) => void;
  /** Relative step (wheel); applied by the reducer so rapid events never read a stale index. */
  onSliceStep: (delta: number) => void;
  onWindowLevelChange: (windowLevel: WindowLevel) => void;
}

interface CursorSample {
  x: number;
  y: number;
  hu: number;
}

const CUSTOM_PRESET = 'custom';

/**
 * 2D axial viewer (design.md §4). Renders one HU slice with display-only
 * window/level; the HU volume is read, never modified.
 */
export function AxialSliceViewer({
  volume,
  sliceIndex,
  windowLevel,
  onSliceChange,
  onSliceStep,
  onWindowLevelChange,
}: AxialSliceViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cursor, setCursor] = useState<CursorSample | null>(null);
  const { geometry } = volume;
  const [columns, rows, sliceCount] = geometry.dimensions;
  const [colSpacing, rowSpacing] = geometry.spacingMm;
  const invert = volume.photometricInterpretation === 'MONOCHROME1';

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const image = context.createImageData(columns, rows);
    renderAxialSlice(volume.huData, columns, rows, sliceIndex, windowLevel, invert, image.data);
    context.putImageData(image, 0, 0);
  }, [volume, columns, rows, sliceIndex, windowLevel, invert]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      onSliceStep(event.deltaY > 0 ? 1 : -1);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [onSliceStep]);

  const slicePositionMm = useMemo(
    () => dot(voxelToLps(geometry, [0, 0, sliceIndex]), geometry.sliceDirectionLps),
    [geometry, sliceIndex],
  );

  const presetId =
    WINDOW_PRESETS.find((p) => p.window === windowLevel.window && p.level === windowLevel.level)
      ?.id ?? CUSTOM_PRESET;

  const onMouseMove = (event: MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * columns);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * rows);
    if (x < 0 || y < 0 || x >= columns || y >= rows) {
      setCursor(null);
      return;
    }
    setCursor({ x, y, hu: volume.huData[voxelIndex(geometry, x, y, sliceIndex)] });
  };

  const setWindow = (value: number) => {
    if (Number.isFinite(value)) {
      onWindowLevelChange({ ...windowLevel, window: Math.max(MIN_WINDOW_WIDTH, value) });
    }
  };
  const setLevel = (value: number) => {
    if (Number.isFinite(value)) onWindowLevelChange({ ...windowLevel, level: value });
  };

  return (
    <section className={styles.viewer} aria-label="Axial slice viewer">
      <div className={styles.viewport}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          width={columns}
          height={rows}
          style={{ aspectRatio: `${columns * colSpacing} / ${rows * rowSpacing}` }}
          data-testid="axial-canvas"
          aria-label={`Axial slice ${sliceIndex + 1} of ${sliceCount}`}
          onMouseMove={onMouseMove}
          onMouseLeave={() => setCursor(null)}
        />
        <span className={styles.overlayTopLeft}>Axial</span>
        <span className={styles.overlayBottomLeft} data-testid="slice-label">
          Slice {sliceIndex + 1} / {sliceCount} · {slicePositionMm.toFixed(1)} mm
        </span>
        <span className={styles.overlayBottomRight} data-testid="hu-readout">
          {cursor ? `${Math.round(cursor.hu)} HU @ ${cursor.x}, ${cursor.y}` : 'HU —'}
        </span>
      </div>

      <label className={styles.sliderRow}>
        <span className={styles.label}>Slice</span>
        <input
          type="range"
          min={0}
          max={sliceCount - 1}
          step={1}
          value={sliceIndex}
          aria-label="Axial slice"
          data-testid="slice-slider"
          onChange={(event) => onSliceChange(Number(event.target.value))}
        />
      </label>

      <div className={styles.windowControls}>
        <label className={styles.field}>
          <span className={styles.label}>Window preset</span>
          <select
            value={presetId}
            onChange={(event) => {
              const preset = WINDOW_PRESETS.find((p) => p.id === event.target.value);
              if (preset) onWindowLevelChange({ window: preset.window, level: preset.level });
            }}
          >
            {WINDOW_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label} ({preset.window}/{preset.level})
              </option>
            ))}
            {presetId === CUSTOM_PRESET && <option value={CUSTOM_PRESET}>Custom</option>}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Window (HU)</span>
          <input
            type="number"
            min={MIN_WINDOW_WIDTH}
            step={10}
            value={windowLevel.window}
            onChange={(event) => setWindow(event.target.valueAsNumber)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Level (HU)</span>
          <input
            type="number"
            step={10}
            value={windowLevel.level}
            onChange={(event) => setLevel(event.target.valueAsNumber)}
          />
        </label>
      </div>
      <p className={styles.helper}>
        Window/level changes the display only. HU values and later thresholds are unaffected.
      </p>
    </section>
  );
}
