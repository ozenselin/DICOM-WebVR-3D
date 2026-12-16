/**
 * vtk.js is used only here, only for surface extraction (TRD §6). The filter
 * runs in a local frame — origin 0, the volume's spacing, identity direction —
 * so the DICOM affine is applied by our own tested code (surfaceMesh.ts) and
 * never depends on how vtk.js treats image direction.
 */
import vtkDataArray from '@kitware/vtk.js/Common/Core/DataArray';
import vtkImageData from '@kitware/vtk.js/Common/DataModel/ImageData';
import type { vtkPolyData } from '@kitware/vtk.js/Common/DataModel/PolyData';
import vtkImageMarchingCubes from '@kitware/vtk.js/Filters/General/ImageMarchingCubes';

export interface LocalSurface {
  /** xyz triplets in the padded grid's local frame (mm; grid point (i,j,k) = (i·sx, j·sy, k·sz)). */
  points: Float32Array;
  /** Triangle vertex indices, three per triangle. */
  triangles: Uint32Array;
}

/** Iso-value between mask outside (0) and inside (1). */
export const MASK_CONTOUR_VALUE = 0.5;

/** A scalar grid with a one-voxel border (a 0/1 mask or an iso field from buildIsoField). */
export interface PaddedGrid {
  data: Uint8Array | Float32Array;
  dimensions: readonly [number, number, number];
}

export function extractLocalSurface(
  grid: PaddedGrid,
  spacingMm: readonly [number, number, number],
  contourValue = MASK_CONTOUR_VALUE,
): LocalSurface {
  const mask = grid;
  const image = vtkImageData.newInstance();
  image.setDimensions([...mask.dimensions]);
  image.setSpacing([...spacingMm]);
  image.setOrigin([0, 0, 0]);
  image
    .getPointData()
    .setScalars(
      vtkDataArray.newInstance({ name: 'field', numberOfComponents: 1, values: mask.data }),
    );

  const filter = vtkImageMarchingCubes.newInstance({
    contourValue,
    computeNormals: false,
    mergePoints: true,
  });
  filter.setInputData(image);
  filter.update();
  const polyData = filter.getOutputData<vtkPolyData>();

  const points = Float32Array.from(polyData.getPoints().getData());
  const triangles = unpackTriangles(polyData.getPolys().getData());

  filter.delete();
  image.delete();
  return { points, triangles };
}

/** vtk cell arrays are packed as [n, i0, …, in-1, n, …]; Marching Cubes emits only triangles. */
export function unpackTriangles(cells: ArrayLike<number>): Uint32Array {
  const out = new Uint32Array(Math.floor(cells.length / 4) * 3);
  let read = 0;
  let write = 0;
  while (read < cells.length) {
    const size = cells[read];
    if (size !== 3) throw new Error(`Expected triangle cells, found a cell with ${size} points.`);
    out[write] = cells[read + 1];
    out[write + 1] = cells[read + 2];
    out[write + 2] = cells[read + 3];
    read += 4;
    write += 3;
  }
  return write === out.length ? out : out.slice(0, write);
}
