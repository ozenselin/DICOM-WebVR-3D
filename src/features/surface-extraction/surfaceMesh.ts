/**
 * Turns a local-frame Marching Cubes surface into a validated LPS SurfaceMesh:
 * applies the volume affine, computes outward vertex normals and bounds, and
 * picks the smallest index type.
 */
import type { VolumeGeometry } from '../../types/volume';
import type { LocalSurface } from './marchingCubes';

export interface MeshArrays {
  positions: Float32Array;
  indices: Uint32Array | Uint16Array;
  normals: Float32Array;
  vertexCount: number;
  triangleCount: number;
  boundsMm: { min: [number, number, number]; max: [number, number, number] };
}

/**
 * Local padded-grid point (lx, ly, lz) mm corresponds to source voxel
 * (lx/sx − 1, ly/sy − 1, lz/sz − 1), so its LPS position is
 * origin + (lx − sx)·columnAxis + (ly − sy)·rowAxis + (lz − sz)·sliceDirection.
 */
export function localToLps(local: Float32Array, geometry: VolumeGeometry): Float32Array {
  const [sx, sy, sz] = geometry.spacingMm;
  const o = geometry.originLpsMm;
  const c = geometry.columnAxisLps;
  const r = geometry.rowAxisLps;
  const n = geometry.sliceDirectionLps;
  const out = new Float32Array(local.length);
  for (let i = 0; i < local.length; i += 3) {
    const a = local[i] - sx;
    const b = local[i + 1] - sy;
    const d = local[i + 2] - sz;
    out[i] = o[0] + a * c[0] + b * r[0] + d * n[0];
    out[i + 1] = o[1] + a * c[1] + b * r[1] + d * n[1];
    out[i + 2] = o[2] + a * c[2] + b * r[2] + d * n[2];
  }
  return out;
}

/** Area-weighted vertex normals from triangle winding, normalised. */
export function computeVertexNormals(
  positions: Float32Array,
  triangles: Uint32Array,
): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 3;
    const b = triangles[t + 1] * 3;
    const c = triangles[t + 2] * 3;
    const e1x = positions[b] - positions[a];
    const e1y = positions[b + 1] - positions[a + 1];
    const e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a];
    const e2y = positions[c + 1] - positions[a + 1];
    const e2z = positions[c + 2] - positions[a + 2];
    // Cross product length = 2 × triangle area, so summing it weights by area.
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    for (const v of [a, b, c]) {
      normals[v] += nx;
      normals[v + 1] += ny;
      normals[v + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (length > 0) {
      normals[i] /= length;
      normals[i + 1] /= length;
      normals[i + 2] /= length;
    }
  }
  return normals;
}

export function computeBounds(positions: Float32Array): MeshArrays['boundsMm'] {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[i + axis];
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  return { min, max };
}

/** Throws with a reason if the mesh is empty, has out-of-range indices or non-finite positions. */
export function validateMesh(positions: Float32Array, triangles: Uint32Array): void {
  if (positions.length === 0 || positions.length % 3 !== 0) {
    throw new Error('The surface has no valid vertices.');
  }
  if (triangles.length === 0 || triangles.length % 3 !== 0) {
    throw new Error('The surface has no triangles.');
  }
  const vertexCount = positions.length / 3;
  for (const index of triangles) {
    if (index >= vertexCount) throw new Error(`Triangle index ${index} is out of range.`);
  }
  for (const value of positions) {
    if (!Number.isFinite(value)) throw new Error('The surface contains non-finite coordinates.');
  }
}

/**
 * Marching Cubes in vtk.js winds triangles so that their normals point
 * towards decreasing scalar values, i.e. out of the mask. `flipWinding`
 * reverses each triangle if the local frame were ever left-handed.
 */
export function buildMeshArrays(local: LocalSurface, geometry: VolumeGeometry): MeshArrays {
  const positions = localToLps(local.points, geometry);
  validateMesh(positions, local.triangles);
  const triangles = isLeftHanded(geometry) ? flipWinding(local.triangles) : local.triangles;
  const vertexCount = positions.length / 3;
  const normals = computeVertexNormals(positions, triangles);
  const indices = vertexCount <= 0x10000 ? Uint16Array.from(triangles) : triangles;
  return {
    positions,
    indices,
    normals,
    vertexCount,
    triangleCount: triangles.length / 3,
    boundsMm: computeBounds(positions),
  };
}

/** True when columnAxis × rowAxis points against sliceDirection (mirrors the local frame). */
export function isLeftHanded(geometry: VolumeGeometry): boolean {
  const c = geometry.columnAxisLps;
  const r = geometry.rowAxisLps;
  const n = geometry.sliceDirectionLps;
  const crossX = c[1] * r[2] - c[2] * r[1];
  const crossY = c[2] * r[0] - c[0] * r[2];
  const crossZ = c[0] * r[1] - c[1] * r[0];
  return crossX * n[0] + crossY * n[1] + crossZ * n[2] < 0;
}

function flipWinding(triangles: Uint32Array): Uint32Array {
  const out = new Uint32Array(triangles.length);
  for (let t = 0; t < triangles.length; t += 3) {
    out[t] = triangles[t];
    out[t + 1] = triangles[t + 2];
    out[t + 2] = triangles[t + 1];
  }
  return out;
}
