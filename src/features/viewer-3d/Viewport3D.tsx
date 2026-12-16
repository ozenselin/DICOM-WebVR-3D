import { useEffect, useMemo, useRef, useState } from 'react';
import { WebGLRenderer } from 'three';
import type { SurfaceStatus } from '../../app/appState';
import type { Landmark } from '../../types/annotations';
import type { SurfaceMesh } from '../../types/mesh';
import type { VolumeGeometry } from '../../types/volume';
import { isWebGl2Available } from '../../utils/browserSupport';
import { downloadBlob } from '../../utils/download';
import { EXPORT_NOTICE, PNG_FILENAME } from '../export/exportNotice';
import { formatBand } from '../surface-extraction/surfaceParams';
import type { ThresholdPresetId } from '../surface-extraction/thresholdPresets';
import { clippingPlaneInScene, type ClippingSettings } from './clipping';
import { SceneController, type SceneStats } from './SceneController';
import styles from './Viewport3D.module.css';

export interface Viewport3DProps {
  geometry: VolumeGeometry;
  surfaces: readonly SurfaceMesh[];
  hiddenPresetIds: readonly ThresholdPresetId[];
  surfaceStatus: SurfaceStatus;
  clipping: ClippingSettings;
  landmarks: readonly Landmark[];
  selectedLandmarkIds: readonly (string | null)[];
  /** Two selected landmarks and their formatted distance, or null. */
  measurement: { startId: string; endId: string; label: string } | null;
}

/** Development-only hook for the e2e suite (pixels and scene counts; no patient data). */
export interface SceneDebugHook {
  stats: () => SceneStats;
  /** Geometries and textures currently held by the WebGL renderer. */
  gpuMemory: () => { geometries: number; textures: number };
  /** Renders, then returns the fraction of pixels that differ from the background and a hash. */
  sample: () => { foregroundFraction: number; hash: number };
}

declare global {
  interface Window {
    __dicomWebvrScene?: SceneDebugHook;
  }
}

type RendererState = 'ready' | 'unsupported' | 'failed';

/** Centre 3D viewport (design.md §6): orbit / zoom / pan / reset, orientation axes, grid. */
export function Viewport3D({
  geometry,
  surfaces,
  hiddenPresetIds,
  surfaceStatus,
  clipping,
  landmarks,
  selectedLandmarkIds,
  measurement,
}: Viewport3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const [rendererState, setRendererState] = useState<RendererState>(() =>
    isWebGl2Available() ? 'ready' : 'unsupported',
  );
  const [exportError, setExportError] = useState<string | null>(null);

  // Create the renderer and controller once per mount; dispose everything on unmount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || rendererState !== 'ready') return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true });
    } catch {
      // Context creation failed (e.g. GPU blocklisted); report it after this effect.
      queueMicrotask(() => setRendererState('failed'));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true;
    renderer.domElement.className = styles.canvas;
    renderer.domElement.dataset.testid = 'viewport-3d-canvas';
    container.prepend(renderer.domElement);
    const controller = new SceneController(renderer);
    controllerRef.current = controller;

    const resize = () => controller.resize(container.clientWidth, container.clientHeight);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    if (import.meta.env.DEV) {
      window.__dicomWebvrScene = {
        stats: () => controller.stats(),
        gpuMemory: () => ({ ...renderer.info.memory }),
        sample: () => sampleCanvas(renderer, controller),
      };
    }

    return () => {
      observer.disconnect();
      if (import.meta.env.DEV) delete window.__dicomWebvrScene;
      controller.dispose();
      renderer.domElement.remove();
      controllerRef.current = null;
    };
  }, [rendererState]);

  useEffect(() => {
    controllerRef.current?.setVolume(geometry);
  }, [geometry, rendererState]);

  const hiddenIds = useMemo(
    () => new Set(surfaces.filter((s) => hiddenPresetIds.includes(s.presetId)).map((s) => s.id)),
    [surfaces, hiddenPresetIds],
  );
  useEffect(() => {
    controllerRef.current?.setSurfaces(surfaces, hiddenIds);
  }, [surfaces, hiddenIds, rendererState]);

  useEffect(() => {
    controllerRef.current?.setClipping(clipping.enabled ? clippingPlaneInScene(clipping) : null);
  }, [clipping, rendererState]);

  useEffect(() => {
    controllerRef.current?.setAnnotations({
      landmarks,
      selectedIds: selectedLandmarkIds,
      measurement,
    });
    // geometry: marker size depends on the volume frame.
  }, [landmarks, selectedLandmarkIds, measurement, geometry, rendererState]);

  if (rendererState !== 'ready') {
    return (
      <div className={styles.viewport}>
        <div className={styles.centreMessage} role="alert">
          <p className={styles.messageTitle}>3D view unavailable</p>
          <p className={styles.messageText}>
            {rendererState === 'unsupported'
              ? 'This browser does not provide WebGL 2. Use a current desktop Chrome or Edge with hardware acceleration enabled.'
              : 'The WebGL renderer could not be created. Check that hardware acceleration is enabled, then clear the case and reload.'}
          </p>
        </div>
      </div>
    );
  }

  const visibleCount = surfaces.length - hiddenIds.size;
  const exportPng = () => {
    const controller = controllerRef.current;
    if (!controller) return;
    setExportError(null);
    controller.exportPng(EXPORT_NOTICE).then(
      (blob) => downloadBlob(blob, PNG_FILENAME),
      (error: unknown) =>
        setExportError(error instanceof Error ? error.message : 'PNG export failed.'),
    );
  };
  return (
    <div className={styles.viewport} ref={containerRef} data-testid="viewport-3d">
      {surfaceStatus.state === 'generating' && (
        <div className={styles.chip} role="status">
          Generating surface… {surfaceStatus.label} ({formatBand(surfaceStatus)})
        </div>
      )}
      {surfaces.length === 0 && surfaceStatus.state !== 'generating' && (
        <div className={styles.centreMessage} data-testid="viewport-3d-status">
          <p className={styles.messageTitle}>No surfaces generated yet</p>
          <p className={styles.messageText}>
            Choose a structure preset on the right and generate a threshold-based surface.
          </p>
        </div>
      )}
      {surfaces.length > 0 && visibleCount === 0 && (
        <div className={styles.centreMessage} data-testid="viewport-3d-status">
          <p className={styles.messageTitle}>All surfaces hidden</p>
          <p className={styles.messageText}>Turn a surface back on under Structures.</p>
        </div>
      )}
      <div className={styles.toolbar}>
        <button
          type="button"
          className={styles.toolButton}
          onClick={() => controllerRef.current?.resetCamera()}
        >
          Reset view
        </button>
        <button type="button" className={styles.toolButton} onClick={exportPng}>
          Export PNG
        </button>
      </div>
      {exportError && (
        <p className={styles.chip} role="alert">
          {exportError}
        </p>
      )}
      <p className={styles.hint}>
        Left-drag: orbit · Wheel: zoom · Right-drag: pan · Double-click: reset · Axes: L = patient
        left, A = anterior, S = superior
      </p>
    </div>
  );
}

function sampleCanvas(renderer: WebGLRenderer, controller: SceneController) {
  controller.render(); // readPixels must run in the same task as the render
  const gl = renderer.getContext();
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const pixels = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let foreground = 0;
  let hash = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    // Background #0a111a; grid and inset are dim. Count clearly lit pixels only.
    if (r + g + b > 150) foreground += 1;
    hash = (hash * 31 + r + g * 7 + b * 13) >>> 0;
  }
  return { foregroundFraction: foreground / (width * height), hash };
}
