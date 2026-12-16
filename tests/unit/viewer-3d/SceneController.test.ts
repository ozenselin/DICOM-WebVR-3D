import { Mesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  SceneController,
  type RendererLike,
} from '../../../src/features/viewer-3d/SceneController';
import type { SurfaceMesh } from '../../../src/types/mesh';
import { axialGeometry } from '../../fixtures/syntheticVolume';

function fakeRenderer() {
  const renderer = {
    domElement: document.createElement('canvas'),
    autoClear: true,
    localClippingEnabled: false,
    info: {} as RendererLike['info'],
    render: vi.fn(),
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
    setClearColor: vi.fn(),
    setViewport: vi.fn(),
    setScissor: vi.fn(),
    setScissorTest: vi.fn(),
    clearDepth: vi.fn(),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };
  return renderer;
}

/** One triangle at LPS (centre + offsets). */
function surface(id: string, presetId: SurfaceMesh['presetId'] = 'bone'): SurfaceMesh {
  return {
    id,
    sourceVolumeId: 'v',
    presetId,
    label: presetId,
    colorHex: '#dde5ee',
    minimumHu: 650,
    maximumHu: Infinity,
    positions: new Float32Array([10, 0, 0, 0, 0, 0, 0, 0, 1]),
    indices: new Uint16Array([0, 1, 2]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    vertexCount: 3,
    triangleCount: 1,
    boundsMm: { min: [0, 0, 0], max: [10, 0, 1] },
    maskVoxelCount: 1,
    maskVolumeMm3: 1,
    createdAtIso: '2026-01-01T00:00:00.000Z',
  };
}

const geometry = axialGeometry([11, 11, 11], [1, 1, 1], [-5, -5, -5]); // centre at LPS origin

function meshes(controller: SceneController): Mesh[] {
  const found: Mesh[] = [];
  controller.scene.traverse((object) => {
    if (object instanceof Mesh && object.name !== '' && object.parent?.type === 'Group')
      found.push(object as Mesh);
  });
  return found;
}

describe('SceneController', () => {
  it('frames the volume from the anterior side with superior up', () => {
    const controller = new SceneController(fakeRenderer());
    controller.resize(800, 600);
    controller.setVolume(geometry);
    expect(controller.camera.position.x).toBeCloseTo(0, 9);
    expect(controller.camera.position.y).toBeCloseTo(0, 9);
    expect(controller.camera.position.z).toBeGreaterThan(Math.hypot(5, 5, 5));
    expect(controller.camera.up.toArray()).toEqual([0, 1, 0]);
    expect(controller.controls.target.toArray()).toEqual([0, 0, 0]);
    controller.dispose();
  });

  it('places LPS mesh vertices through the LPS → scene transform', () => {
    const controller = new SceneController(fakeRenderer());
    controller.setVolume(geometry);
    controller.setSurfaces([surface('a')], new Set());
    const [mesh] = meshes(controller);
    mesh.updateWorldMatrix(true, false);
    const position = mesh.geometry.getAttribute('position');
    const left = new Vector3().fromBufferAttribute(position, 0).applyMatrix4(mesh.matrixWorld);
    const superior = new Vector3().fromBufferAttribute(position, 2).applyMatrix4(mesh.matrixWorld);
    expect(left.toArray().map((v) => v + 0)).toEqual([10, 0, 0]); // LPS +x (Left) → scene +x
    expect(superior.toArray().map((v) => v + 0)).toEqual([0, 1, 0]); // LPS +z (Superior) → +y
    controller.dispose();
  });

  it('adds, hides and removes surfaces, disposing GPU resources of removed ones', () => {
    const controller = new SceneController(fakeRenderer());
    controller.setVolume(geometry);
    controller.setSurfaces([surface('a', 'arteries'), surface('b', 'bone')], new Set(['b']));
    expect(controller.stats()).toMatchObject({
      surfaceMeshCount: 2,
      visibleSurfaceCount: 1,
      triangleCount: 1,
    });

    const [first] = meshes(controller).filter((m) => m.name === 'arteries');
    const geometryDispose = vi.spyOn(first.geometry, 'dispose');
    const materialDispose = vi.spyOn(first.material as { dispose: () => void }, 'dispose');

    // Regenerating Arteries yields a new mesh id: the old one must be disposed.
    controller.setSurfaces([surface('a2', 'arteries'), surface('b', 'bone')], new Set());
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
    expect(controller.stats().surfaceMeshCount).toBe(2);
    expect(meshes(controller)).toHaveLength(2);
    controller.dispose();
  });

  it('keeps the same Three objects for unchanged surfaces', () => {
    const controller = new SceneController(fakeRenderer());
    const a = surface('a');
    controller.setSurfaces([a], new Set());
    const [before] = meshes(controller);
    controller.setSurfaces([a], new Set(['a']));
    const [after] = meshes(controller);
    expect(after).toBe(before);
    expect(after.visible).toBe(false);
    controller.dispose();
  });

  it('renders the main view and the orientation inset on demand', () => {
    const renderer = fakeRenderer();
    const controller = new SceneController(renderer);
    renderer.render.mockClear();
    controller.render();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    controller.dispose();
  });

  it('double-click resets the camera', () => {
    const renderer = fakeRenderer();
    const controller = new SceneController(renderer);
    controller.setVolume(geometry);
    const home = controller.camera.position.clone();
    controller.camera.position.set(50, 20, -10);
    renderer.domElement.dispatchEvent(new MouseEvent('dblclick'));
    expect(controller.camera.position.distanceTo(home)).toBeCloseTo(0, 9);
    controller.dispose();
  });

  it('dispose releases every surface, the grid, the renderer and its context', () => {
    const renderer = fakeRenderer();
    const controller = new SceneController(renderer);
    controller.setVolume(geometry);
    controller.setSurfaces([surface('a')], new Set());
    const [mesh] = meshes(controller);
    const geometryDispose = vi.spyOn(mesh.geometry, 'dispose');
    controller.dispose();
    expect(geometryDispose).toHaveBeenCalled();
    expect(controller.stats().surfaceMeshCount).toBe(0);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    let grids = 0;
    controller.scene.traverse((o) => {
      if (o.type === 'GridHelper') grids += 1;
    });
    expect(grids).toBe(0);
    // Rendering after dispose is a no-op; disposing twice is safe.
    renderer.render.mockClear();
    controller.render();
    controller.dispose();
    expect(renderer.render).not.toHaveBeenCalled();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });

  describe('exportPng', () => {
    it('copies the freshly rendered view and adds the notice band underneath', async () => {
      const renderer = fakeRenderer();
      const controller = new SceneController(renderer);
      controller.resize(200, 100);
      renderer.domElement.width = 400; // device pixel ratio 2
      renderer.domElement.height = 200;
      const calls: string[] = [];
      const context = {
        drawImage: vi.fn(() => calls.push('draw')),
        fillRect: vi.fn(),
        fillText: vi.fn(),
        set fillStyle(_v: string) {},
        set font(_v: string) {},
        set textBaseline(_v: string) {},
      };
      const getContext = vi
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        // Cast to the last getContext overload; only the 2D calls are used.
        .mockReturnValue(context as unknown as GPUCanvasContext);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) =>
        callback(new Blob(['png'], { type: 'image/png' })),
      );
      renderer.render.mockImplementation(() => calls.push('render'));

      const blob = await controller.exportPng('Academic notice');
      expect(blob.type).toBe('image/png');
      expect(calls.indexOf('render')).toBeLessThan(calls.indexOf('draw'));
      expect(context.drawImage).toHaveBeenCalledWith(renderer.domElement, 0, 0);
      const target = getContext.mock.contexts[0] as HTMLCanvasElement;
      expect([target.width, target.height]).toEqual([400, 256]);
      expect(context.fillText).toHaveBeenCalledWith('Academic notice', 24, 228);
      controller.dispose();
      vi.restoreAllMocks();
    });

    it('rejects when 2D canvas is unavailable or the view is disposed', async () => {
      const controller = new SceneController(fakeRenderer());
      controller.resize(100, 100);
      await expect(controller.exportPng('n')).rejects.toThrow('not available');
      controller.dispose();
      await expect(controller.exportPng('n')).rejects.toThrow('closed');
    });
  });

  describe('clipping and annotations', () => {
    const landmark = (id: string, worldLpsMm: [number, number, number]) => ({
      id,
      label: id,
      sliceIndex: 0,
      pixelColumn: 0,
      pixelRow: 0,
      worldLpsMm,
      createdAtIso: '2026-01-01T00:00:00.000Z',
    });

    it('clips surface materials only, including surfaces added later, and shows the cue', () => {
      const controller = new SceneController(fakeRenderer());
      controller.setVolume(geometry);
      controller.setSurfaces([surface('a', 'arteries')], new Set());
      controller.setClipping({ normal: [0, 0, -1], constant: 0 });
      controller.setSurfaces([surface('a', 'arteries'), surface('b', 'bone')], new Set());
      for (const mesh of meshes(controller)) {
        const planes = (
          mesh.material as { clippingPlanes: { normal: Vector3; constant: number }[] }
        ).clippingPlanes;
        expect(planes).toHaveLength(1);
        expect(planes[0].normal.toArray()).toEqual([0, 0, -1]);
      }
      expect(controller.stats().clippingEnabled).toBe(true);
      controller.setClipping(null);
      for (const mesh of meshes(controller)) {
        expect((mesh.material as { clippingPlanes: unknown[] }).clippingPlanes).toEqual([]);
      }
      expect(controller.stats().clippingEnabled).toBe(false);
      controller.dispose();
    });

    it('places markers at the landmark LPS positions and draws the measurement line', () => {
      const controller = new SceneController(fakeRenderer());
      controller.setVolume(geometry);
      controller.setAnnotations({
        landmarks: [landmark('A', [1, 2, 3]), landmark('B', [-4, 0, 3])],
        selectedIds: ['A', 'B'],
        measurement: { startId: 'A', endId: 'B', label: 'A → B: 5.4 mm' },
      });
      expect(controller.stats()).toMatchObject({
        landmarkMarkerCount: 2,
        measurementLineVisible: true,
      });
      // Marker world position = LPS → scene (centre is the LPS origin here), whatever the camera does.
      controller.camera.position.set(123, -45, 67);
      controller.controls.update();
      let marker: Mesh | undefined;
      controller.scene.traverse((o) => {
        if (o.name === 'landmark:A') marker = o as Mesh;
      });
      if (!marker) throw new Error('marker not found');
      marker.updateWorldMatrix(true, false);
      const world = new Vector3().setFromMatrixPosition(marker.matrixWorld);
      expect(world.toArray().map((v) => v + 0)).toEqual([1, 3, -2]);

      controller.setAnnotations({ landmarks: [], selectedIds: [], measurement: null });
      expect(controller.stats()).toMatchObject({
        landmarkMarkerCount: 0,
        measurementLineVisible: false,
      });
      controller.dispose();
    });

    it('hides the measurement line when an endpoint is missing', () => {
      const controller = new SceneController(fakeRenderer());
      controller.setAnnotations({
        landmarks: [landmark('A', [0, 0, 0])],
        selectedIds: ['A', 'B'],
        measurement: { startId: 'A', endId: 'B', label: 'x' },
      });
      expect(controller.stats().measurementLineVisible).toBe(false);
      controller.dispose();
    });
  });
});
