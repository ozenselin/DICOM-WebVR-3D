import { describe, expect, it } from 'vitest';
import { STL_HEADER, buildBinaryStl, stlByteLength } from '../../../src/features/export/stl';

const triangle = {
  positions: new Float32Array([0, 0, 0, 2, 0, 0, 0, 3, 0]),
  indices: new Uint32Array([0, 1, 2]),
};

function readTriangle(view: DataView, index: number) {
  const base = 84 + index * 50;
  const floats = Array.from({ length: 12 }, (_, i) => view.getFloat32(base + i * 4, true));
  return {
    normal: floats.slice(0, 3),
    vertices: [floats.slice(3, 6), floats.slice(6, 9), floats.slice(9, 12)],
    attribute: view.getUint16(base + 48, true),
  };
}

describe('buildBinaryStl', () => {
  it('writes the binary STL layout: 80-byte header, count, 50 bytes per facet', () => {
    const buffer = buildBinaryStl(triangle);
    expect(buffer.byteLength).toBe(stlByteLength(1));
    expect(buffer.byteLength).toBe(134);
    const view = new DataView(buffer);
    expect(view.getUint32(80, true)).toBe(1);
    const facet = readTriangle(view, 0);
    expect(facet.normal).toEqual([0, 0, 1]);
    expect(facet.vertices).toEqual([
      [0, 0, 0],
      [2, 0, 0],
      [0, 3, 0],
    ]);
    expect(facet.attribute).toBe(0);
  });

  it('uses a fixed academic header that does not start with "solid" and holds no metadata', () => {
    const header = new TextDecoder().decode(new Uint8Array(buildBinaryStl(triangle), 0, 80));
    expect(STL_HEADER.length).toBeLessThanOrEqual(80);
    expect(header.startsWith('solid')).toBe(false);
    expect(header.replace(/\0+$/, '')).toBe(STL_HEADER);
  });

  it('keeps LPS millimetre coordinates unchanged', () => {
    const buffer = buildBinaryStl({
      positions: new Float32Array([-85.95, -97.95, -89.5, 85.95, 110.85, 109.5, 0, 0, 0]),
      indices: new Uint16Array([0, 1, 2]),
    });
    const { vertices } = readTriangle(new DataView(buffer), 0);
    expect(vertices[0][0]).toBeCloseTo(-85.95, 4);
    expect(vertices[1][1]).toBeCloseTo(110.85, 4);
    expect(vertices[1][2]).toBeCloseTo(109.5, 4);
  });

  it('orients facets outwards when vertex normals disagree with the winding', () => {
    const inward = new Float32Array([0, 0, -1, 0, 0, -1, 0, 0, -1]);
    const facet = readTriangle(new DataView(buildBinaryStl({ ...triangle, normals: inward })), 0);
    expect(facet.normal).toEqual([-0, -0, -1]);
    expect(facet.vertices).toEqual([
      [0, 0, 0],
      [0, 3, 0],
      [2, 0, 0],
    ]);
    const outward = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    expect(
      readTriangle(new DataView(buildBinaryStl({ ...triangle, normals: outward })), 0).normal,
    ).toEqual([0, 0, 1]);
  });

  it('writes a zero normal for degenerate triangles and rejects non-triangle index lists', () => {
    const degenerate = buildBinaryStl({
      positions: new Float32Array([1, 1, 1, 1, 1, 1, 2, 2, 2]),
      indices: new Uint32Array([0, 1, 2]),
    });
    expect(readTriangle(new DataView(degenerate), 0).normal).toEqual([0, 0, 0]);
    expect(() =>
      buildBinaryStl({ positions: triangle.positions, indices: new Uint32Array([0, 1]) }),
    ).toThrow('triangle');
  });

  it('handles an empty mesh', () => {
    const empty = buildBinaryStl({ positions: new Float32Array(), indices: new Uint32Array() });
    expect(empty.byteLength).toBe(84);
    expect(new DataView(empty).getUint32(80, true)).toBe(0);
  });
});
