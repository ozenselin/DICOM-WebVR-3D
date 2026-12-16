/**
 * Application state (schema.md §6). Fields for surfaces, landmarks,
 * thresholds and clipping are added with their milestones (M3–M5).
 */
import type { SeriesSummary } from '../types/dicom';
import type { ImportError, ImportStage } from '../types/import';
import type { CtVolume } from '../types/volume';
import { DEFAULT_WINDOW_LEVEL, type WindowLevel } from '../features/slice-viewer/windowLevel';

export type AppView = 'welcome' | 'series-selection' | 'workbench';
export type ImportStatus = 'idle' | ImportStage | 'ready' | 'error';

export interface AppState {
  view: AppView;
  importStatus: ImportStatus;
  importError: ImportError | null;
  seriesOptions: SeriesSummary[];
  selectedSeriesUid: string | null;
  activeVolume: CtVolume | null;
  selectedSliceIndex: number;
  windowLevel: WindowLevel;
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
