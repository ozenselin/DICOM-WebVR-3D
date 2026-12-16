import { describe, expect, it } from 'vitest';
import { appReducer, initialAppState, type AppState } from '../../src/app/appState';
import type { SeriesSummary } from '../../src/types/dicom';
import type { SurfaceMesh } from '../../src/types/mesh';
import type { CtVolume } from '../../src/types/volume';

function series(uid: string, eligible = true): SeriesSummary {
  return {
    seriesInstanceUid: uid,
    seriesDescription: 'Synthetic',
    modality: 'CT',
    instanceCount: 3,
    rows: 4,
    columns: 3,
    pixelSpacingMm: [0.9, 0.9],
    estimatedSliceSpacingMm: 1,
    transferSyntaxUid: '1.2.840.10008.1.2.1',
    eligible,
    rejectionReasons: eligible ? [] : ['Not CT'],
  };
}

function volume(slices = 10): CtVolume {
  return {
    id: 'v',
    seriesInstanceUid: '2.25.1',
    geometry: {
      dimensions: [3, 4, slices],
      spacingMm: [1, 1, 1],
      originLpsMm: [0, 0, 0],
      columnAxisLps: [1, 0, 0],
      rowAxisLps: [0, 1, 0],
      sliceDirectionLps: [0, 0, 1],
      indexConvention: 'x + columns * (y + rows * z)',
      coordinateSystem: 'DICOM-LPS',
    },
    huData: new Float32Array(12 * slices),
    minimumHu: -1000,
    maximumHu: 1000,
    photometricInterpretation: 'MONOCHROME2',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    sourceInstanceCount: slices,
  };
}

const withVolume = (): AppState =>
  appReducer(initialAppState, { type: 'volume-ready', volume: volume() });

describe('appReducer', () => {
  it('starts an import from a clean state', () => {
    const dirty: AppState = { ...withVolume(), importError: { code: 'not-a-zip', message: 'x' } };
    const state = appReducer(dirty, { type: 'import-started' });
    expect(state).toEqual({ ...initialAppState, importStatus: 'extracting' });
  });

  it('stays on the welcome view when exactly one series is eligible', () => {
    const state = appReducer(initialAppState, {
      type: 'series-found',
      series: [series('a'), series('b', false)],
    });
    expect(state.view).toBe('welcome');
    expect(state.seriesOptions).toHaveLength(2);
  });

  it('switches to series selection when several series are eligible', () => {
    const state = appReducer(initialAppState, {
      type: 'series-found',
      series: [series('a'), series('b')],
    });
    expect(state.view).toBe('series-selection');
  });

  it('opens the workbench at the middle slice when the volume is ready', () => {
    const state = withVolume();
    expect(state.view).toBe('workbench');
    expect(state.importStatus).toBe('ready');
    expect(state.selectedSliceIndex).toBe(5);
    expect(state.selectedSeriesUid).toBe('2.25.1');
  });

  it('clamps and rounds slice selection', () => {
    expect(
      appReducer(withVolume(), { type: 'slice-selected', sliceIndex: 99 }).selectedSliceIndex,
    ).toBe(9);
    expect(
      appReducer(withVolume(), { type: 'slice-selected', sliceIndex: -3 }).selectedSliceIndex,
    ).toBe(0);
    expect(
      appReducer(withVolume(), { type: 'slice-selected', sliceIndex: 2.4 }).selectedSliceIndex,
    ).toBe(2);
  });

  it('applies successive relative steps from the current slice and clamps them', () => {
    let state = withVolume();
    state = appReducer(state, { type: 'slice-stepped', delta: 1 });
    state = appReducer(state, { type: 'slice-stepped', delta: 1 });
    expect(state.selectedSliceIndex).toBe(7);
    expect(appReducer(state, { type: 'slice-stepped', delta: 50 }).selectedSliceIndex).toBe(9);
  });

  it('ignores slice selection without a volume', () => {
    expect(appReducer(initialAppState, { type: 'slice-selected', sliceIndex: 3 })).toBe(
      initialAppState,
    );
  });

  it('records failures on the welcome view and drops the case', () => {
    const state = appReducer(withVolume(), {
      type: 'import-failed',
      error: { code: 'volume-assembly-failed', message: 'nope' },
    });
    expect(state.view).toBe('welcome');
    expect(state.activeVolume).toBeNull();
    expect(state.importStatus).toBe('error');
    expect(state.importError?.message).toBe('nope');
  });

  it('updates window/level without touching the volume', () => {
    const before = withVolume();
    const state = appReducer(before, {
      type: 'window-level-changed',
      windowLevel: { window: 1800, level: 400 },
    });
    expect(state.windowLevel).toEqual({ window: 1800, level: 400 });
    expect(state.activeVolume).toBe(before.activeVolume);
  });

  it('clears the whole case', () => {
    expect(appReducer(withVolume(), { type: 'case-cleared' })).toEqual(initialAppState);
  });

  describe('surfaces', () => {
    const mesh = (presetId: SurfaceMesh['presetId'], id: string, volumeId = 'v'): SurfaceMesh => ({
      id,
      sourceVolumeId: volumeId,
      presetId,
      label: presetId,
      colorHex: '#ffffff',
      minimumHu: 0,
      maximumHu: 1,
      positions: new Float32Array(9),
      indices: new Uint16Array([0, 1, 2]),
      normals: new Float32Array(9),
      vertexCount: 3,
      triangleCount: 1,
      boundsMm: { min: [0, 0, 0], max: [1, 1, 1] },
      maskVoxelCount: 1,
      maskVolumeMm3: 1,
      createdAtIso: '2026-01-01T00:00:00.000Z',
    });

    it('selecting a preset loads its defaults; edits change only the given fields', () => {
      let state = appReducer(withVolume(), { type: 'threshold-preset-selected', presetId: 'bone' });
      expect(state.threshold).toEqual({
        presetId: 'bone',
        minimumHu: 400,
        maximumHu: Infinity,
        excludeBoneEdges: false,
        tubularOnly: false,
        requireDenseBone: true,
        minimumComponentVoxels: 50,
      });
      state = appReducer(state, { type: 'threshold-changed', changes: { minimumHu: 700 } });
      expect(state.threshold.minimumHu).toBe(700);
      expect(state.threshold.presetId).toBe('bone');
    });

    it('tracks generation stages and replaces the surface of the same preset', () => {
      let state = appReducer(withVolume(), {
        type: 'surface-started',
        presetId: 'arteries',
        label: 'Arteries',
        minimumHu: 250,
        maximumHu: 550,
      });
      state = appReducer(state, { type: 'surface-stage', stage: 'marching-cubes' });
      expect(state.surfaceStatus).toMatchObject({ state: 'generating', stage: 'marching-cubes' });
      state = appReducer(state, { type: 'surface-ready', mesh: mesh('arteries', 'a1') });
      state = appReducer(state, { type: 'surface-ready', mesh: mesh('bone', 'b1') });
      state = appReducer(state, { type: 'surface-ready', mesh: mesh('arteries', 'a2') });
      expect(state.activeSurfaces.map((s) => s.id)).toEqual(['b1', 'a2']);
      expect(state.surfaceStatus).toEqual({ state: 'idle' });
    });

    it('ignores surfaces from a previous volume', () => {
      const state = appReducer(withVolume(), {
        type: 'surface-ready',
        mesh: mesh('bone', 'x', 'old'),
      });
      expect(state.activeSurfaces).toEqual([]);
    });

    it('keeps existing surfaces on an empty mask or error', () => {
      let state = appReducer(withVolume(), { type: 'surface-ready', mesh: mesh('bone', 'b1') });
      state = appReducer(state, { type: 'surface-failed', kind: 'empty', message: 'No voxels' });
      expect(state.surfaceStatus).toEqual({ state: 'empty', message: 'No voxels' });
      expect(state.activeSurfaces).toHaveLength(1);
    });

    it('toggles visibility per preset and shows a regenerated surface again', () => {
      let state = appReducer(withVolume(), { type: 'surface-ready', mesh: mesh('bone', 'b1') });
      state = appReducer(state, { type: 'surface-visibility-toggled', presetId: 'bone' });
      expect(state.hiddenPresetIds).toEqual(['bone']);
      state = appReducer(state, { type: 'surface-visibility-toggled', presetId: 'bone' });
      expect(state.hiddenPresetIds).toEqual([]);
      state = appReducer(state, { type: 'surface-visibility-toggled', presetId: 'bone' });
      state = appReducer(state, { type: 'surface-ready', mesh: mesh('bone', 'b2') });
      expect(state.hiddenPresetIds).toEqual([]);
    });

    it('a new volume clears surfaces', () => {
      let state = appReducer(withVolume(), { type: 'surface-ready', mesh: mesh('bone', 'b1') });
      state = appReducer(state, { type: 'volume-ready', volume: volume() });
      expect(state.activeSurfaces).toEqual([]);
    });
  });

  describe('landmarks and clipping', () => {
    const landmark = (id: string) => ({
      id,
      label: `Point ${id}`,
      sliceIndex: 1,
      pixelColumn: 1,
      pixelRow: 1,
      worldLpsMm: [1, 1, 1] as [number, number, number],
      createdAtIso: '2026-01-01T00:00:00.000Z',
    });

    it('adds landmarks and selects the newest two', () => {
      let state = withVolume();
      for (const id of ['A', 'B', 'C']) {
        state = appReducer(state, { type: 'landmark-added', landmark: landmark(id) });
      }
      expect(state.landmarks.map((l) => l.id)).toEqual(['A', 'B', 'C']);
      expect(state.selectedLandmarkIds).toEqual(['B', 'C']);
    });

    it('ignores landmarks and add mode without a volume', () => {
      expect(appReducer(initialAppState, { type: 'landmark-added', landmark: landmark('A') })).toBe(
        initialAppState,
      );
      expect(appReducer(initialAppState, { type: 'landmark-mode-set', enabled: true })).toBe(
        initialAppState,
      );
    });

    it('renames with sanitising and removes from list and selection', () => {
      let state = appReducer(withVolume(), { type: 'landmark-added', landmark: landmark('A') });
      state = appReducer(state, { type: 'landmark-added', landmark: landmark('B') });
      state = appReducer(state, { type: 'landmark-renamed', id: 'A', label: '  Carotid  ' });
      expect(state.landmarks[0].label).toBe('Carotid');
      state = appReducer(state, { type: 'landmark-renamed', id: 'A', label: '   ' });
      expect(state.landmarks[0].label).toBe('Carotid');
      state = appReducer(state, { type: 'landmark-removed', id: 'A' });
      expect(state.landmarks.map((l) => l.id)).toEqual(['B']);
      expect(state.selectedLandmarkIds).toEqual(['B', null]);
    });

    it('toggles selection only for existing landmarks', () => {
      let state = appReducer(withVolume(), { type: 'landmark-added', landmark: landmark('A') });
      state = appReducer(state, { type: 'landmark-selection-toggled', id: 'A' });
      expect(state.selectedLandmarkIds).toEqual([null, null]);
      expect(appReducer(state, { type: 'landmark-selection-toggled', id: 'nope' })).toBe(state);
    });

    it('changes clipping and resets annotations for a new volume', () => {
      let state = appReducer(withVolume(), {
        type: 'clipping-changed',
        changes: { enabled: true, offsetMm: 12 },
      });
      state = appReducer(state, { type: 'landmark-added', landmark: landmark('A') });
      state = appReducer(state, { type: 'landmark-mode-set', enabled: true });
      expect(state.clipping).toMatchObject({ enabled: true, offsetMm: 12, axis: 'coronal' });
      state = appReducer(state, { type: 'volume-ready', volume: volume() });
      expect(state.landmarks).toEqual([]);
      expect(state.landmarkMode).toBe(false);
      expect(state.clipping.enabled).toBe(false);
    });
  });
});
