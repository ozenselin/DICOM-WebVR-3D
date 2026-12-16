/**
 * Application state (schema.md §6). Fields for surfaces, landmarks,
 * thresholds and clipping are added with their milestones (M3–M5).
 */
import { sanitizeLandmarkLabel, toggleSelection } from '../features/measurement/landmarks';
import type { SurfaceStage } from '../features/surface-extraction/surfaceParams';
import { DEFAULT_CLIPPING, type ClippingSettings } from '../features/viewer-3d/clipping';
import type { Landmark } from '../types/annotations';
import {
  DEFAULT_THRESHOLD,
  thresholdSettingsFor,
  type ThresholdPresetId,
  type ThresholdSettings,
} from '../features/surface-extraction/thresholdPresets';
import type { SeriesSummary } from '../types/dicom';
import type { SurfaceMesh } from '../types/mesh';
import type { ImportError, ImportStage } from '../types/import';
import type { CtVolume } from '../types/volume';
import { DEFAULT_WINDOW_LEVEL, type WindowLevel } from '../features/slice-viewer/windowLevel';

export type AppView = 'welcome' | 'series-selection' | 'workbench';
export type ImportStatus = 'idle' | ImportStage | 'ready' | 'error';

export type SurfaceStatus =
  | { state: 'idle' }
  | {
      state: 'generating';
      presetId: ThresholdPresetId;
      label: string;
      minimumHu: number;
      maximumHu: number;
      stage: SurfaceStage | null;
    }
  | { state: 'empty' | 'error'; message: string };

export interface AppState {
  view: AppView;
  importStatus: ImportStatus;
  importError: ImportError | null;
  seriesOptions: SeriesSummary[];
  selectedSeriesUid: string | null;
  activeVolume: CtVolume | null;
  selectedSliceIndex: number;
  windowLevel: WindowLevel;
  threshold: ThresholdSettings;
  /** At most one surface per preset; regenerating replaces it. */
  activeSurfaces: SurfaceMesh[];
  surfaceStatus: SurfaceStatus;
  /** Presets whose surface is hidden in the 3D view (visibility is display-only). */
  hiddenPresetIds: ThresholdPresetId[];
  landmarks: Landmark[];
  /** Two selection slots; the distance is shown when both are set. */
  selectedLandmarkIds: [string | null, string | null];
  /** Add-landmark mode: a click on the axial slice places a landmark. */
  landmarkMode: boolean;
  clipping: ClippingSettings;
}

export const initialAppState: AppState = {
  view: 'welcome',
  importStatus: 'idle',
  importError: null,
  seriesOptions: [],
  selectedSeriesUid: null,
  activeVolume: null,
  selectedSliceIndex: 0,
  windowLevel: DEFAULT_WINDOW_LEVEL,
  threshold: DEFAULT_THRESHOLD,
  activeSurfaces: [],
  surfaceStatus: { state: 'idle' },
  hiddenPresetIds: [],
  landmarks: [],
  selectedLandmarkIds: [null, null],
  landmarkMode: false,
  clipping: DEFAULT_CLIPPING,
};

export type AppAction =
  | { type: 'import-started' }
  | { type: 'import-stage'; stage: ImportStage }
  | { type: 'import-failed'; error: ImportError }
  | { type: 'series-found'; series: SeriesSummary[] }
  | { type: 'series-selected'; seriesInstanceUid: string }
  | { type: 'series-selection-cancelled' }
  | { type: 'volume-ready'; volume: CtVolume }
  | { type: 'slice-selected'; sliceIndex: number }
  | { type: 'slice-stepped'; delta: number }
  | { type: 'window-level-changed'; windowLevel: WindowLevel }
  | { type: 'threshold-preset-selected'; presetId: ThresholdPresetId }
  | { type: 'threshold-changed'; changes: Partial<Omit<ThresholdSettings, 'presetId'>> }
  | {
      type: 'surface-started';
      presetId: ThresholdPresetId;
      label: string;
      minimumHu: number;
      maximumHu: number;
    }
  | { type: 'surface-stage'; stage: SurfaceStage }
  | { type: 'surface-ready'; mesh: SurfaceMesh }
  | { type: 'surface-failed'; kind: 'empty' | 'error'; message: string }
  | { type: 'surface-cancelled' }
  | { type: 'surface-visibility-toggled'; presetId: ThresholdPresetId }
  | { type: 'landmark-mode-set'; enabled: boolean }
  | { type: 'landmark-added'; landmark: Landmark }
  | { type: 'landmark-renamed'; id: string; label: string }
  | { type: 'landmark-removed'; id: string }
  | { type: 'landmark-selection-toggled'; id: string }
  | { type: 'clipping-changed'; changes: Partial<ClippingSettings> }
  | { type: 'case-cleared' };

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'import-started':
      return { ...initialAppState, importStatus: 'extracting' };
    case 'import-stage':
      return { ...state, importStatus: action.stage, importError: null };
    case 'import-failed':
      return {
        ...initialAppState,
        importStatus: 'error',
        importError: action.error,
      };
    case 'series-found':
      return {
        ...state,
        seriesOptions: action.series,
        view: action.series.filter((s) => s.eligible).length > 1 ? 'series-selection' : state.view,
        importStatus: 'validating',
      };
    case 'series-selected':
      return { ...state, selectedSeriesUid: action.seriesInstanceUid };
    case 'series-selection-cancelled':
      return initialAppState;
    case 'volume-ready': {
      const sliceCount = action.volume.geometry.dimensions[2];
      return {
        ...state,
        view: 'workbench',
        importStatus: 'ready',
        importError: null,
        activeVolume: action.volume,
        activeSurfaces: [],
        surfaceStatus: { state: 'idle' },
        hiddenPresetIds: [],
        landmarks: [],
        selectedLandmarkIds: [null, null],
        landmarkMode: false,
        clipping: DEFAULT_CLIPPING,
        selectedSeriesUid: action.volume.seriesInstanceUid,
        selectedSliceIndex: Math.floor(sliceCount / 2),
      };
    }
    case 'slice-selected':
      return selectSlice(state, action.sliceIndex);
    case 'slice-stepped':
      return selectSlice(state, state.selectedSliceIndex + action.delta);
    case 'window-level-changed':
      return { ...state, windowLevel: action.windowLevel };
    case 'threshold-preset-selected':
      return { ...state, threshold: thresholdSettingsFor(action.presetId) };
    case 'threshold-changed':
      return { ...state, threshold: { ...state.threshold, ...action.changes } };
    case 'surface-started':
      return {
        ...state,
        surfaceStatus: {
          state: 'generating',
          presetId: action.presetId,
          label: action.label,
          minimumHu: action.minimumHu,
          maximumHu: action.maximumHu,
          stage: null,
        },
      };
    case 'surface-stage':
      return state.surfaceStatus.state === 'generating'
        ? { ...state, surfaceStatus: { ...state.surfaceStatus, stage: action.stage } }
        : state;
    case 'surface-ready': {
      if (action.mesh.sourceVolumeId !== state.activeVolume?.id) return state;
      const others = state.activeSurfaces.filter((s) => s.presetId !== action.mesh.presetId);
      return {
        ...state,
        activeSurfaces: [...others, action.mesh],
        surfaceStatus: { state: 'idle' },
        // A freshly generated surface is shown.
        hiddenPresetIds: state.hiddenPresetIds.filter((id) => id !== action.mesh.presetId),
      };
    }
    case 'surface-failed':
      return { ...state, surfaceStatus: { state: action.kind, message: action.message } };
    case 'surface-cancelled':
      return { ...state, surfaceStatus: { state: 'idle' } };
    case 'surface-visibility-toggled':
      return {
        ...state,
        hiddenPresetIds: state.hiddenPresetIds.includes(action.presetId)
          ? state.hiddenPresetIds.filter((id) => id !== action.presetId)
          : [...state.hiddenPresetIds, action.presetId],
      };
    case 'landmark-mode-set':
      return state.activeVolume ? { ...state, landmarkMode: action.enabled } : state;
    case 'landmark-added': {
      if (!state.activeVolume) return state;
      return {
        ...state,
        landmarks: [...state.landmarks, action.landmark],
        // The new landmark joins the selection, so placing two shows their distance.
        selectedLandmarkIds: toggleSelection(state.selectedLandmarkIds, action.landmark.id),
      };
    }
    case 'landmark-renamed':
      return {
        ...state,
        landmarks: state.landmarks.map((l) =>
          l.id === action.id ? { ...l, label: sanitizeLandmarkLabel(action.label, l.label) } : l,
        ),
      };
    case 'landmark-removed': {
      const [first, second] = state.selectedLandmarkIds;
      const kept = [first, second].filter((id) => id !== null && id !== action.id);
      return {
        ...state,
        landmarks: state.landmarks.filter((l) => l.id !== action.id),
        selectedLandmarkIds: [kept[0] ?? null, kept[1] ?? null],
      };
    }
    case 'landmark-selection-toggled':
      return state.landmarks.some((l) => l.id === action.id)
        ? { ...state, selectedLandmarkIds: toggleSelection(state.selectedLandmarkIds, action.id) }
        : state;
    case 'clipping-changed':
      return { ...state, clipping: { ...state.clipping, ...action.changes } };
    case 'case-cleared':
      return initialAppState;
  }
}

/** Clamps to the loaded volume's slice range; a no-op without a volume. */
function selectSlice(state: AppState, requested: number): AppState {
  if (!state.activeVolume) return state;
  const last = state.activeVolume.geometry.dimensions[2] - 1;
  const sliceIndex = Math.min(last, Math.max(0, Math.round(requested)));
  return sliceIndex === state.selectedSliceIndex
    ? state
    : { ...state, selectedSliceIndex: sliceIndex };
}

/** Number of import stages shown as stage-based progress (no fake percentages). */
export const IMPORT_STAGES: readonly ImportStage[] = [
  'extracting',
  'parsing',
  'validating',
  'building-volume',
];

export const IMPORT_STATUS_LABEL: Record<ImportStatus, string> = {
  idle: 'Idle',
  extracting: 'Reading ZIP',
  parsing: 'Parsing DICOM files',
  validating: 'Validating series',
  'building-volume': 'Building volume',
  ready: 'Ready',
  error: 'Error',
};
