/**
 * Binary STL writer for one surface mesh (PRD FR-13). Coordinates are written
 * as they are stored: DICOM LPS millimetres, so +Z is superior (Z-up in most
 * slicers) and 1 STL unit = 1 mm. The header is a fixed academic notice: no
 * DICOM metadata, case alias or timestamps are written (rules.md §10).
 */
const HEADER_BYTES = 80;
const TRIANGLE_BYTES = 50;

export const STL_HEADER =
  'DICOM-WebVR/3D academic simulation; synthetic data; LPS mm; not clinical';

export interface StlSource {
  positions: Float32Array;
  indices: Uint32Array | Uint16Array;
  /** Optional outward vertex normals; used to orient each facet outwards. */
  normals?: Float32Array;
}

export function stlByteLength(triangleCount: number): number {
  return HEADER_BYTES + 4 + TRIANGLE_BYTES * triangleCount;
}

export function buildBinaryStl({ positions, indices, normals }: StlSource): ArrayBuffer {
  if (indices.length % 3 !== 0) throw new Error('STL export needs a triangle index list.');
  const triangleCount = indices.length / 3;
  const buffer = new ArrayBuffer(stlByteLength(triangleCount));
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Binary STL headers must not start with "solid" (that marks ASCII STL).
  for (let i = 0; i < Math.min(STL_HEADER.length, HEADER_BYTES); i += 1) {
    bytes[i] = STL_HEADER.charCodeAt(i) & 0x7f;
  }
  view.setUint32(HEADER_BYTES, triangleCount, true);

  let offset = HEADER_BYTES + 4;
  for (let t = 0; t < triangleCount; t += 1) {
    const a = indices[t * 3];
    let b = indices[t * 3 + 1];
    let c = indices[t * 3 + 2];
    let [nx, ny, nz] = facetNormal(positions, a, b, c);
    if (normals) {
      const sx = normals[a * 3] + normals[b * 3] + normals[c * 3];
      const sy = normals[a * 3 + 1] + normals[b * 3 + 1] + normals[c * 3 + 1];
      const sz = normals[a * 3 + 2] + normals[b * 3 + 2] + normals[c * 3 + 2];
      if (nx * sx + ny * sy + nz * sz < 0) {
        // Keep the STL rule: counter-clockwise seen from outside, normal outwards.
        [b, c] = [c, b];
        [nx, ny, nz] = [-nx, -ny, -nz];
      }
    }
    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);
    offset += 12;
    for (const vertex of [a, b, c]) {
      view.setFloat32(offset, positions[vertex * 3], true);
      view.setFloat32(offset + 4, positions[vertex * 3 + 1], true);
      view.setFloat32(offset + 8, positions[vertex * 3 + 2], true);
      offset += 12;
    }
    view.setUint16(offset, 0, true); // attribute byte count
    offset += 2;
  }
  return buffer;
}

function facetNormal(p: Float32Array, a: number, b: number, c: number): [number, number, number] {
  const ux = p[b * 3] - p[a * 3];
  const uy = p[b * 3 + 1] - p[a * 3 + 1];
  const uz = p[b * 3 + 2] - p[a * 3 + 2];
  const vx = p[c * 3] - p[a * 3];
  const vy = p[c * 3 + 1] - p[a * 3 + 1];
  const vz = p[c * 3 + 2] - p[a * 3 + 2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz);
  return length > 0 ? [nx / length, ny / length, nz / length] : [0, 0, 0];
}
