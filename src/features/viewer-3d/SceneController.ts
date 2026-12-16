/**
 * Owns the Three.js scene for the workbench (TRD §6 Stage E): camera,
 * lights, orbit controls, grid, orientation inset and one mesh per surface.
 * Renders on demand. Every GPU resource it creates is released in
 * `dispose()` or when the mesh that uses it is removed.
 */
import {
  AmbientLight,
  ArrowHelper,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  GridHelper,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SurfaceMesh } from '../../types/mesh';
import type { VolumeGeometry } from '../../types/volume';
import { lpsToSceneMatrix, volumeCentreLps, volumeSceneBounds } from './sceneCoordinates';

/** The subset of WebGLRenderer the controller uses (a fake is injected in unit tests). */
export type RendererLike = Pick<
  WebGLRenderer,
  | 'domElement'
  | 'render'
  | 'setSize'
  | 'setPixelRatio'
  | 'setClearColor'
  | 'setViewport'
  | 'setScissor'
  | 'setScissorTest'
  | 'clearDepth'
  | 'dispose'
  | 'forceContextLoss'
  | 'info'
> & { autoClear: boolean };

const BACKGROUND = 0x0a111a; // --color-viewport-3d
const GRID_COLOUR = 0x1e2b39; // --color-grid
const FIELD_OF_VIEW_DEG = 35;
const INSET_SIZE_PX = 96;

interface SurfaceEntry {
  surface: SurfaceMesh;
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
}

export interface SceneStats {
  surfaceMeshCount: number;
  visibleSurfaceCount: number;
  triangleCount: number;
}

export class SceneController {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, 0.1, 10_000);
  readonly controls: OrbitControls;
  private readonly model = new Group();
  private readonly surfaces = new Map<string, SurfaceEntry>();
  private grid: GridHelper | null = null;
  private frame: { radius: number; gridY: number } | null = null;
  private width = 1;
  private height = 1;
  private disposed = false;
  private readonly inset = createOrientationInset();
  private readonly onDoubleClick = () => this.resetCamera();

  private readonly renderer: RendererLike;

  constructor(renderer: RendererLike) {
    this.renderer = renderer;
    this.renderer.autoClear = false;
    this.renderer.setClearColor(BACKGROUND, 1);
    this.scene.background = new Color(BACKGROUND);

    this.model.matrixAutoUpdate = false;
    this.scene.add(this.model);

    // Soft fill plus a head-light that follows the camera.
    this.scene.add(new AmbientLight(0xffffff, 0.45));
    const headLight = new DirectionalLight(0xffffff, 1.6);
    headLight.position.set(0.3, 0.5, 1);
    this.camera.add(headLight);
    this.scene.add(this.camera);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false; // no automatic camera motion (design.md §8)
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', this.render);
    this.renderer.domElement.addEventListener('dblclick', this.onDoubleClick);
  }

  /** Centres the model on the volume, places the grid below it and frames the camera. */
  setVolume(geometry: VolumeGeometry): void {
    this.model.matrix.copy(lpsToSceneMatrix(volumeCentreLps(geometry)));
    this.model.matrixWorldNeedsUpdate = true;

    const bounds = volumeSceneBounds(geometry);
    const span = Math.max(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]);
    const gridY = bounds.min[1] - 2;
    this.disposeGrid();
    const size = Math.ceil((span * 1.4) / 10) * 10;
    this.grid = new GridHelper(size, Math.max(4, Math.round(size / 10)), GRID_COLOUR, GRID_COLOUR);
    this.grid.position.y = gridY;
    this.scene.add(this.grid);

    this.frame = { radius: bounds.radius, gridY };
    this.camera.near = bounds.radius / 100;
    this.camera.far = bounds.radius * 20;
    this.controls.minDistance = bounds.radius * 0.2;
    this.controls.maxDistance = bounds.radius * 8;
    this.resetCamera();
  }

  /** Default anterior view: camera on +z (anterior), superior up, whole volume in view. */
  resetCamera(): void {
    const radius = this.frame?.radius ?? 100;
    const distance = (radius / Math.sin(((FIELD_OF_VIEW_DEG / 2) * Math.PI) / 180)) * 1.05;
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(0, 0, distance);
    this.controls.target.set(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.render();
  }

  /** Adds new surfaces, removes (and disposes) missing ones, applies visibility. */
  setSurfaces(surfaces: readonly SurfaceMesh[], hiddenIds: ReadonlySet<string>): void {
    const wanted = new Set(surfaces.map((s) => s.id));
    for (const [id, entry] of this.surfaces) {
      if (!wanted.has(id)) this.removeSurface(id, entry);
    }
    for (const surface of surfaces) {
      let entry = this.surfaces.get(surface.id);
      if (!entry) {
        entry = { surface, mesh: createSurfaceMesh(surface) };
        this.surfaces.set(surface.id, entry);
        this.model.add(entry.mesh);
      }
      entry.mesh.visible = !hiddenIds.has(surface.id);
    }
    this.render();
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  readonly render = (): void => {
    if (this.disposed) return;
    const r = this.renderer;
    r.setScissorTest(false);
    r.setViewport(0, 0, this.width, this.height);
    r.render(this.scene, this.camera);

    // Orientation inset (bottom-left), rotated with the main camera.
    const size = Math.min(INSET_SIZE_PX, this.width, this.height);
    r.setScissorTest(true);
    r.setScissor(8, 8, size, size);
    r.setViewport(8, 8, size, size);
    r.clearDepth();
    const direction = new Vector3()
      .subVectors(this.camera.position, this.controls.target)
      .normalize();
    this.inset.camera.position.copy(direction.multiplyScalar(3));
    this.inset.camera.up.copy(this.camera.up);
    this.inset.camera.lookAt(0, 0, 0);
    r.render(this.inset.scene, this.inset.camera);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.width, this.height);
  };

  stats(): SceneStats {
    let visible = 0;
    let triangles = 0;
    for (const { mesh, surface } of this.surfaces.values()) {
      if (mesh.visible) {
        visible += 1;
        triangles += surface.triangleCount;
      }
    }
    return {
      surfaceMeshCount: this.surfaces.size,
      visibleSurfaceCount: visible,
      triangleCount: triangles,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    for (const [id, entry] of this.surfaces) this.removeSurface(id, entry);
    this.disposeGrid();
    this.inset.dispose();
    this.controls.removeEventListener('change', this.render);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('dblclick', this.onDoubleClick);
    this.disposed = true;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private removeSurface(id: string, entry: SurfaceEntry): void {
    this.model.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    entry.mesh.material.dispose();
    this.surfaces.delete(id);
  }

  private disposeGrid(): void {
    if (!this.grid) return;
    this.scene.remove(this.grid);
    this.grid.geometry.dispose();
    this.grid.material.dispose();
    this.grid = null;
  }
}

function createSurfaceMesh(surface: SurfaceMesh): Mesh<BufferGeometry, MeshStandardMaterial> {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(surface.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(surface.normals, 3));
  geometry.setIndex(new BufferAttribute(surface.indices, 1));
  geometry.computeBoundingSphere();
  const material = new MeshStandardMaterial({
    color: surface.colorHex,
    roughness: 0.55,
    metalness: 0.05,
    // Double-sided so clipped surfaces (M5) still show their inside.
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = surface.label;
  return mesh;
}

/** Three axis arrows (+x L, +y S, +z A) with letter sprites, in their own small scene. */
function createOrientationInset() {
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.6, 1.6, 1.6, -1.6, 0.1, 10);
  const disposables: { dispose: () => void }[] = [];
  const axes: [Vector3, number, string][] = [
    [new Vector3(1, 0, 0), 0xe47777, 'L'],
    [new Vector3(0, 1, 0), 0x73c69a, 'S'],
    [new Vector3(0, 0, 1), 0x55c6d6, 'A'],
  ];
  for (const [direction, colour, letter] of axes) {
    const arrow = new ArrowHelper(direction, new Vector3(), 1, colour, 0.3, 0.18);
    scene.add(arrow);
    disposables.push(arrow);
    const sprite = createLetterSprite(letter, colour);
    if (sprite) {
      sprite.position.copy(direction.clone().multiplyScalar(1.35));
      scene.add(sprite);
      disposables.push(sprite.material.map ?? { dispose: () => undefined }, sprite.material);
    }
  }
  return {
    scene,
    camera,
    dispose: () => {
      for (const item of disposables) item.dispose();
      scene.clear();
    },
  };
}

function createLetterSprite(letter: string, colour: number): Sprite | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) return null; // jsdom
  context.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
  context.font = 'bold 44px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(letter, 32, 34);
  const material = new SpriteMaterial({ map: new CanvasTexture(canvas), depthTest: false });
  const sprite = new Sprite(material);
  sprite.scale.set(0.55, 0.55, 0.55);
  return sprite;
}
