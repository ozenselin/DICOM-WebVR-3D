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
  EdgesGeometry,
  Group,
  GridHelper,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Quaternion,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Landmark } from '../../types/annotations';
import type { SurfaceMesh } from '../../types/mesh';
import type { VolumeGeometry } from '../../types/volume';
import { volumeCentreLps, volumeSceneBounds } from './sceneCoordinates';
import { lpsToSceneMatrix } from './sceneMatrix';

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
> & { autoClear: boolean; localClippingEnabled: boolean };

/** Scene-space clipping plane (normal · p + constant ≥ 0 is kept), or null when off. */
export type ScenePlane = { normal: readonly number[]; constant: number } | null;

export interface AnnotationInput {
  landmarks: readonly Landmark[];
  selectedIds: readonly (string | null)[];
  /** Label drawn at the midpoint of the measurement line; null hides the line. */
  measurement: { startId: string; endId: string; label: string } | null;
}

const BACKGROUND = 0x0a111a; // --color-viewport-3d
const GRID_COLOUR = 0x1e2b39; // --color-grid
const FIELD_OF_VIEW_DEG = 35;
const INSET_SIZE_PX = 96;
const LANDMARK_COLOUR = 0xf3c66c; // --color-landmark
const LANDMARK_SELECTED_COLOUR = 0xffe2a3;
const CLIP_COLOUR = 0x55c6d6; // --color-primary
/** Annotations draw on top of surfaces so they are never hidden inside bone. */
const ANNOTATION_RENDER_ORDER = 10;

interface SurfaceEntry {
  surface: SurfaceMesh;
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
}

export interface SceneStats {
  surfaceMeshCount: number;
  visibleSurfaceCount: number;
  triangleCount: number;
  landmarkMarkerCount: number;
  measurementLineVisible: boolean;
  clippingEnabled: boolean;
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
  private readonly clipPlane = new Plane(new Vector3(0, 0, 1), 0);
  private clippingEnabled = false;
  private readonly clipCue = createClipCue();
  private readonly annotations = new Group();
  private readonly annotationDisposables: { dispose: () => void }[] = [];
  private readonly markerGeometry = new SphereGeometry(1, 20, 14);
  private readonly markerMaterial = new MeshBasicMaterial({
    color: LANDMARK_COLOUR,
    depthTest: false,
  });
  private readonly markerSelectedMaterial = new MeshBasicMaterial({
    color: LANDMARK_SELECTED_COLOUR,
    depthTest: false,
  });
  private markerRadiusMm = 2;
  private landmarkMarkerCount = 0;
  private measurementVisible = false;

  private readonly renderer: RendererLike;

  constructor(renderer: RendererLike) {
    this.renderer = renderer;
    this.renderer.autoClear = false;
    this.renderer.setClearColor(BACKGROUND, 1);
    this.scene.background = new Color(BACKGROUND);

    this.model.matrixAutoUpdate = false;
    this.scene.add(this.model);
    this.model.add(this.annotations);
    this.clipCue.group.visible = false;
    this.scene.add(this.clipCue.group);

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
    this.markerRadiusMm = Math.max(1, bounds.radius * 0.012);
    this.clipCue.group.scale.setScalar(bounds.radius * 2.1);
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
        entry.mesh.material.clippingPlanes = this.clippingEnabled ? [this.clipPlane] : [];
        this.surfaces.set(surface.id, entry);
        this.model.add(entry.mesh);
      }
      entry.mesh.visible = !hiddenIds.has(surface.id);
    }
    this.render();
  }

  /** Applies a visual clipping plane to the surfaces only (landmarks and the grid are not clipped). */
  setClipping(plane: ScenePlane): void {
    const enabled = plane !== null;
    if (plane) {
      this.clipPlane.normal.set(plane.normal[0], plane.normal[1], plane.normal[2]).normalize();
      this.clipPlane.constant = plane.constant;
      // Cue: a square in the plane, centred on the point of the plane closest to the origin.
      this.clipCue.group.quaternion.copy(
        new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), this.clipPlane.normal),
      );
      this.clipCue.group.position
        .copy(this.clipPlane.normal)
        .multiplyScalar(-this.clipPlane.constant);
    }
    if (enabled !== this.clippingEnabled) {
      this.clippingEnabled = enabled;
      for (const { mesh } of this.surfaces.values()) {
        mesh.material.clippingPlanes = enabled ? [this.clipPlane] : [];
        mesh.material.needsUpdate = true;
      }
    }
    this.clipCue.group.visible = enabled;
    this.render();
  }

  /** Rebuilds landmark markers, labels and the measurement line (LPS, inside the model group). */
  setAnnotations({ landmarks, selectedIds, measurement }: AnnotationInput): void {
    this.clearAnnotations();
    const radius = this.markerRadiusMm;
    for (const landmark of landmarks) {
      const selected = selectedIds.includes(landmark.id);
      const marker = new Mesh(
        this.markerGeometry,
        selected ? this.markerSelectedMaterial : this.markerMaterial,
      );
      marker.name = `landmark:${landmark.id}`;
      marker.position.set(...landmark.worldLpsMm);
      marker.scale.setScalar(selected ? radius * 1.35 : radius);
      marker.renderOrder = ANNOTATION_RENDER_ORDER;
      this.annotations.add(marker);
      const label = createTextSprite(landmark.label, LANDMARK_COLOUR, radius * 3);
      if (label) {
        label.position.set(...landmark.worldLpsMm);
        label.position.z += radius * 2.5; // above the marker (LPS +z = superior)
        label.renderOrder = ANNOTATION_RENDER_ORDER + 1;
        this.addAnnotation(label);
      }
    }
    this.landmarkMarkerCount = landmarks.length;

    const start = measurement && landmarks.find((l) => l.id === measurement.startId);
    const end = measurement && landmarks.find((l) => l.id === measurement.endId);
    this.measurementVisible = Boolean(measurement && start && end);
    if (measurement && start && end) {
      const lineGeometry = new BufferGeometry().setFromPoints([
        new Vector3(...start.worldLpsMm),
        new Vector3(...end.worldLpsMm),
      ]);
      const lineMaterial = new LineDashedMaterial({
        color: LANDMARK_COLOUR,
        dashSize: radius * 1.5,
        gapSize: radius,
        depthTest: false,
      });
      const line = new Line(lineGeometry, lineMaterial);
      line.computeLineDistances();
      line.renderOrder = ANNOTATION_RENDER_ORDER;
      this.addAnnotation(line);
      const label = createTextSprite(measurement.label, LANDMARK_COLOUR, radius * 3.2);
      if (label) {
        label.position
          .set(...start.worldLpsMm)
          .add(new Vector3(...end.worldLpsMm))
          .multiplyScalar(0.5);
        label.position.z += radius * 2.5;
        label.renderOrder = ANNOTATION_RENDER_ORDER + 1;
        this.addAnnotation(label);
      }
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

  /**
   * PNG of the current view with a notice band underneath (PRD §4). Renders and
   * copies in the same task, so no preserveDrawingBuffer is needed. The PNG
   * carries no text chunks or DICOM metadata (canvas encoding adds none).
   */
  exportPng(notice: string): Promise<Blob> {
    if (this.disposed) return Promise.reject(new Error('The 3D view has been closed.'));
    this.render();
    const source = this.renderer.domElement;
    const scale = source.width / this.width;
    const band = Math.round(28 * scale);
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height + band;
    const context = canvas.getContext('2d');
    if (!context) return Promise.reject(new Error('PNG export is not available in this browser.'));
    context.drawImage(source, 0, 0);
    context.fillStyle = '#111b26';
    context.fillRect(0, source.height, canvas.width, band);
    context.fillStyle = '#e9b66b';
    context.font = `600 ${Math.round(13 * scale)}px system-ui, sans-serif`;
    context.textBaseline = 'middle';
    context.fillText(notice, Math.round(12 * scale), source.height + band / 2);
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))),
        'image/png',
      ),
    );
  }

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
      landmarkMarkerCount: this.landmarkMarkerCount,
      measurementLineVisible: this.measurementVisible,
      clippingEnabled: this.clippingEnabled,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    for (const [id, entry] of this.surfaces) this.removeSurface(id, entry);
    this.disposeGrid();
    this.clearAnnotations();
    this.markerGeometry.dispose();
    this.markerMaterial.dispose();
    this.markerSelectedMaterial.dispose();
    this.clipCue.dispose();
    this.inset.dispose();
    this.controls.removeEventListener('change', this.render);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('dblclick', this.onDoubleClick);
    this.disposed = true;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** Adds an object whose geometry/material (and sprite texture) belong to it alone. */
  private addAnnotation(object: Line | Sprite): void {
    this.annotations.add(object);
    if (object instanceof Line)
      this.annotationDisposables.push(object.geometry, object.material as LineDashedMaterial);
    else
      this.annotationDisposables.push(
        object.material.map ?? { dispose: () => undefined },
        object.material,
      );
  }

  private clearAnnotations(): void {
    this.annotations.clear();
    for (const item of this.annotationDisposables) item.dispose();
    this.annotationDisposables.length = 0;
    this.landmarkMarkerCount = 0;
    this.measurementVisible = false;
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
    const sprite = createTextSprite(letter, colour, 0.55);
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

/** Clipping plane cue: a translucent unit square and its outline, scaled to the volume. */
function createClipCue() {
  const group = new Group();
  const planeGeometry = new PlaneGeometry(1, 1);
  const fill = new MeshBasicMaterial({
    color: CLIP_COLOUR,
    transparent: true,
    opacity: 0.08,
    side: DoubleSide,
    depthWrite: false,
  });
  const edges = new EdgesGeometry(planeGeometry);
  const outline = new LineBasicMaterial({ color: CLIP_COLOUR, transparent: true, opacity: 0.7 });
  group.add(new Mesh(planeGeometry, fill), new LineSegments(edges, outline));
  return {
    group,
    dispose: () => {
      planeGeometry.dispose();
      fill.dispose();
      edges.dispose();
      outline.dispose();
    },
  };
}

/** A camera-facing text label; `height` is in scene units. Null where no 2D canvas exists (jsdom). */
function createTextSprite(text: string, colour: number, height: number): Sprite | null {
  if (typeof document === 'undefined') return null;
  const fontPx = 40;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.font = `600 ${fontPx}px system-ui, sans-serif`;
  const width = Math.ceil(context.measureText(text).width) + 16;
  canvas.width = width;
  canvas.height = fontPx + 16;
  context.font = `600 ${fontPx}px system-ui, sans-serif`;
  context.textBaseline = 'middle';
  context.lineWidth = 6;
  context.strokeStyle = 'rgba(5, 8, 13, 0.85)';
  context.strokeText(text, 8, canvas.height / 2);
  context.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
  context.fillText(text, 8, canvas.height / 2);
  const material = new SpriteMaterial({ map: new CanvasTexture(canvas), depthTest: false });
  const sprite = new Sprite(material);
  sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
  return sprite;
}
