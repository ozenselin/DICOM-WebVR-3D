import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { Landmark } from '../../types/annotations';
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
  landmarks?: readonly Landmark[];
  selectedLandmarkIds?: readonly (string | null)[];
  /** When true, a click on the slice calls onPlaceLandmark with the pixel under the cursor. */
  landmarkMode?: boolean;
  onPlaceLandmark?: (pixelColumn: number, pixelRow: number) => void;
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
  landmarks = [],
  selectedLandmarkIds = [],
  landmarkMode = false,
  onPlaceLandmark,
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

  /** Pixel under the pointer; the canvas box always has the image's aspect ratio (see .stage). */
  const pixelAt = (event: MouseEvent<HTMLCanvasElement>): [number, number] | null => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * columns);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * rows);
    return x < 0 || y < 0 || x >= columns || y >= rows ? null : [x, y];
  };

  const onMouseMove = (event: MouseEvent<HTMLCanvasElement>) => {
    const pixel = pixelAt(event);
    if (!pixel) {
      setCursor(null);
      return;
    }
    const [x, y] = pixel;
    setCursor({ x, y, hu: volume.huData[voxelIndex(geometry, x, y, sliceIndex)] });
  };

  const onClick = (event: MouseEvent<HTMLCanvasElement>) => {
    if (!landmarkMode || !onPlaceLandmark) return;
    const pixel = pixelAt(event);
    if (pixel) onPlaceLandmark(pixel[0], pixel[1]);
  };

  const onThisSlice = landmarks.filter((l) => l.sliceIndex === sliceIndex);
  const physicalAspect = (columns * colSpacing) / (rows * rowSpacing);
  const markerRadius = Math.max(columns, rows) / 70;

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
        <div
          className={styles.stage}
          style={{
            aspectRatio: `${columns * colSpacing} / ${rows * rowSpacing}`,
            maxWidth: `calc(60vh * ${physicalAspect})`,
          }}
        >
          <canvas
            ref={canvasRef}
            className={[styles.canvas, landmarkMode ? styles.placing : ''].join(' ')}
            width={columns}
            height={rows}
            data-testid="axial-canvas"
            aria-label={`Axial slice ${sliceIndex + 1} of ${sliceCount}`}
            onMouseMove={onMouseMove}
            onMouseLeave={() => setCursor(null)}
            onClick={onClick}
          />
          <svg
            className={styles.markers}
            viewBox={`0 0 ${columns} ${rows}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {onThisSlice.map((l) => {
              const selected = selectedLandmarkIds.includes(l.id);
              return (
                <g key={l.id} data-testid="slice-landmark-marker">
                  <circle
                    cx={l.pixelColumn + 0.5}
                    cy={l.pixelRow + 0.5}
                    r={markerRadius * (selected ? 1.4 : 1)}
                    className={selected ? styles.markerSelected : styles.marker}
                  />
                  <text
                    x={l.pixelColumn + 0.5 + markerRadius * 1.8}
                    y={l.pixelRow + 0.5 - markerRadius * 1.2}
                    className={styles.markerLabel}
                    style={{ fontSize: markerRadius * 3.2 }}
                  >
                    {l.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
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
