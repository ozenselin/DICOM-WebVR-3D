import { Plane, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  clippingPlaneInScene,
  clippingRangeMm,
  isKeptByClipping,
  type ClippingSettings,
} from '../../../src/features/viewer-3d/clipping';
import { lpsToScene, volumeCentreLps } from '../../../src/features/viewer-3d/sceneCoordinates';
import { axialGeometry } from '../../fixtures/syntheticVolume';

const geometry = axialGeometry([21, 41, 11], [1, 0.5, 2], [-10, -10, -10]); // centre (0, 0, 0)
const settings = (overrides: Partial<ClippingSettings>): ClippingSettings => ({
  enabled: true,
  axis: 'coronal',
  removeSide: 'positive',
  offsetMm: 0,
  ...overrides,
});

describe('clipping plane', () => {
  it('coronal / remove anterior keeps posterior points and removes anterior ones', () => {
    const s = settings({});
    expect(isKeptByClipping(s, [0, 5, 0], geometry)).toBe(true); // +P = posterior
    expect(isKeptByClipping(s, [0, -5, 0], geometry)).toBe(false); // anterior
  });

  it('honours the side, the axis and the offset', () => {
    expect(isKeptByClipping(settings({ removeSide: 'negative' }), [0, 5, 0], geometry)).toBe(false);
    const axialRemoveSuperior = settings({ axis: 'axial', offsetMm: 4 });
    expect(isKeptByClipping(axialRemoveSuperior, [0, 0, 3], geometry)).toBe(true);
    expect(isKeptByClipping(axialRemoveSuperior, [0, 0, 5], geometry)).toBe(false);
    const sagittalRemoveRight = settings({
      axis: 'sagittal',
      removeSide: 'negative',
      offsetMm: -2,
    });
    expect(isKeptByClipping(sagittalRemoveRight, [-1, 0, 0], geometry)).toBe(true); // left of −2
    expect(isKeptByClipping(sagittalRemoveRight, [-3, 0, 0], geometry)).toBe(false);
  });

  it('keeps everything when disabled', () => {
    expect(isKeptByClipping(settings({ enabled: false }), [0, -5, 0], geometry)).toBe(true);
  });

  it('matches Three.js Plane semantics in scene space', () => {
    const s = settings({ axis: 'axial', offsetMm: 4 });
    const { normal, constant } = clippingPlaneInScene(s);
    const plane = new Plane(new Vector3(...normal), constant);
    const centre = volumeCentreLps(geometry);
    const keptScene = new Vector3(...lpsToScene([0, 0, 3], centre));
    const removedScene = new Vector3(...lpsToScene([0, 0, 5], centre));
    expect(plane.distanceToPoint(keptScene)).toBeGreaterThan(0);
    expect(plane.distanceToPoint(removedScene)).toBeLessThan(0);
    expect(normal).toEqual([0, -1, 0]); // removing superior: keep the −y (inferior) side
  });

  it('offset range spans the volume along the chosen axis', () => {
    expect(clippingRangeMm(geometry, 'sagittal')).toEqual({ min: -10, max: 10 });
    expect(clippingRangeMm(geometry, 'coronal')).toEqual({ min: -10, max: 10 });
    expect(clippingRangeMm(geometry, 'axial')).toEqual({ min: -10, max: 10 });
  });
});
