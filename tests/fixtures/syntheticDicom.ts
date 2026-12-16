/**
 * Builds tiny, fully synthetic DICOM Part 10 files in memory for tests.
 * Writes Explicit VR Little Endian (the body layout for every transfer syntax
 * used here except deflate/implicit, which tests do not need). No real data.
 */

const EXPLICIT_VR_LITTLE_ENDIAN = '1.2.840.10008.1.2.1';
const CT_IMAGE_STORAGE = '1.2.840.10008.5.1.4.1.1.2';
const LONG_LENGTH_VRS = new Set(['OB', 'OW', 'OF', 'SQ', 'UT', 'UN']);

export interface SyntheticDicomOptions {
  seriesInstanceUid?: string;
  sopInstanceUid?: string;
  /** null omits the tag. */
  modality?: string | null;
  sopClassUid?: string;
  transferSyntaxUid?: string;
  seriesDescription?: string | null;
  rows?: number;
  columns?: number;
  pixelSpacing?: string | null;
  imagePositionPatient?: [number, number, number] | null;
  imageOrientationPatient?: string | null;
  sliceThickness?: string | null;
  samplesPerPixel?: number;
  photometricInterpretation?: string;
  numberOfFrames?: number | null;
  bitsAllocated?: number;
  bitsStored?: number;
  highBit?: number;
  pixelRepresentation?: number;
  rescaleSlope?: string | null;
  rescaleIntercept?: string | null;
  rescaleType?: string | null;
  instanceNumber?: number | null;
  /** Synthetic patient name, used to verify identifying tags are never propagated. */
  patientName?: string | null;
  pixelData?: 'native' | 'encapsulated' | 'none';
  /**
   * Raw 16-bit words for native Pixel Data, row-major (written as `value & 0xffff`,
   * so negative numbers become two's complement). Defaults to zeros.
   */
  pixelValues?: ArrayLike<number>;
  /** Overrides the native Pixel Data byte length (to simulate truncated data). */
  pixelDataByteLength?: number;
}

interface Element {
  group: number;
  element: number;
  vr: string;
  value: Uint8Array;
  /** Writes an undefined-length element (encapsulated pixel data). */
  undefinedLength?: boolean;
}

export function buildSyntheticDicom(options: SyntheticDicomOptions = {}): Uint8Array {
  const o = {
    seriesInstanceUid: '2.25.1001',
    sopInstanceUid: '2.25.1001.1',
    modality: 'CT',
    sopClassUid: CT_IMAGE_STORAGE,
    transferSyntaxUid: EXPLICIT_VR_LITTLE_ENDIAN,
    seriesDescription: 'Synthetic test series',
    rows: 4,
    columns: 3,
    pixelSpacing: '0.9\\0.9',
    imagePositionPatient: [0, 0, 0] as [number, number, number],
    imageOrientationPatient: '1\\0\\0\\0\\1\\0',
    sliceThickness: '1',
    samplesPerPixel: 1,
    photometricInterpretation: 'MONOCHROME2',
    numberOfFrames: null,
    bitsAllocated: 16,
    bitsStored: 12,
    highBit: 11,
    pixelRepresentation: 0,
    rescaleSlope: '1',
    rescaleIntercept: '-1024',
    rescaleType: 'HU',
    instanceNumber: 1,
    patientName: 'SYNTHETIC^TEST',
    pixelData: 'native' as const,
    ...options,
  };

  const meta: Element[] = [
    el(0x0002, 0x0001, 'OB', new Uint8Array([0, 1])),
    el(0x0002, 0x0002, 'UI', uid(o.sopClassUid)),
    el(0x0002, 0x0003, 'UI', uid(o.sopInstanceUid)),
    el(0x0002, 0x0010, 'UI', uid(o.transferSyntaxUid)),
    el(0x0002, 0x0012, 'UI', uid('2.25.999')),
  ];
  const metaLength = meta.reduce((sum, e) => sum + encodedLength(e), 0);
  meta.unshift(el(0x0002, 0x0000, 'UL', u32(metaLength)));

  const body: (Element | null)[] = [
    el(0x0008, 0x0016, 'UI', uid(o.sopClassUid)),
    el(0x0008, 0x0018, 'UI', uid(o.sopInstanceUid)),
    o.modality === null ? null : el(0x0008, 0x0060, 'CS', str(o.modality)),
    o.seriesDescription === null ? null : el(0x0008, 0x103e, 'LO', str(o.seriesDescription)),
    o.patientName === null ? null : el(0x0010, 0x0010, 'PN', str(o.patientName)),
    o.sliceThickness === null ? null : el(0x0018, 0x0050, 'DS', str(o.sliceThickness)),
    el(0x0020, 0x000e, 'UI', uid(o.seriesInstanceUid)),
    o.instanceNumber === null ? null : el(0x0020, 0x0013, 'IS', str(String(o.instanceNumber))),
    o.imagePositionPatient === null
      ? null
      : el(0x0020, 0x0032, 'DS', str(o.imagePositionPatient.join('\\'))),
    o.imageOrientationPatient === null
      ? null
      : el(0x0020, 0x0037, 'DS', str(o.imageOrientationPatient)),
    el(0x0028, 0x0002, 'US', u16(o.samplesPerPixel)),
    el(0x0028, 0x0004, 'CS', str(o.photometricInterpretation)),
    o.numberOfFrames === null ? null : el(0x0028, 0x0008, 'IS', str(String(o.numberOfFrames))),
    el(0x0028, 0x0010, 'US', u16(o.rows)),
    el(0x0028, 0x0011, 'US', u16(o.columns)),
    o.pixelSpacing === null ? null : el(0x0028, 0x0030, 'DS', str(o.pixelSpacing)),
    el(0x0028, 0x0100, 'US', u16(o.bitsAllocated)),
    el(0x0028, 0x0101, 'US', u16(o.bitsStored)),
    el(0x0028, 0x0102, 'US', u16(o.highBit)),
    el(0x0028, 0x0103, 'US', u16(o.pixelRepresentation)),
    o.rescaleIntercept === null ? null : el(0x0028, 0x1052, 'DS', str(o.rescaleIntercept)),
    o.rescaleSlope === null ? null : el(0x0028, 0x1053, 'DS', str(o.rescaleSlope)),
    o.rescaleType === null ? null : el(0x0028, 0x1054, 'LO', str(o.rescaleType)),
    pixelDataElement(
      o.pixelData,
      o.pixelDataByteLength ?? o.rows * o.columns * Math.ceil(o.bitsAllocated / 8),
      o.pixelValues,
    ),
  ];

  const elements = [...meta, ...body.filter((e): e is Element => e !== null)];
  const chunks: Uint8Array[] = [new Uint8Array(128), str('DICM')];
  for (const element of elements) chunks.push(encode(element));
  return concat(chunks);
}

function pixelDataElement(
  kind: SyntheticDicomOptions['pixelData'],
  byteLength: number,
  values: ArrayLike<number> | undefined,
) {
  if (kind === 'none') return null;
  if (kind === 'native') {
    const bytes = new Uint8Array(byteLength + (byteLength % 2));
    const view = new DataView(bytes.buffer);
    if (values) {
      const count = Math.min(values.length, Math.floor(byteLength / 2));
      for (let i = 0; i < count; i += 1) view.setUint16(i * 2, values[i] & 0xffff, true);
    }
    return el(0x7fe0, 0x0010, 'OW', bytes);
  }
  // Encapsulated: empty basic offset table item, one fragment, sequence delimiter.
  const fragment = new Uint8Array(8);
  const value = concat([
    item(0xe000, new Uint8Array(0)),
    item(0xe000, fragment),
    item(0xe0dd, new Uint8Array(0)),
  ]);
  return { ...el(0x7fe0, 0x0010, 'OB', value), undefinedLength: true };
}

function item(element: number, value: Uint8Array): Uint8Array {
  const header = new Uint8Array(8);
  const view = new DataView(header.buffer);
  view.setUint16(0, 0xfffe, true);
  view.setUint16(2, element, true);
  view.setUint32(4, value.length, true);
  return concat([header, value]);
}

function el(group: number, element: number, vr: string, value: Uint8Array): Element {
  return { group, element, vr, value };
}

function encodedLength(e: Element): number {
  return (LONG_LENGTH_VRS.has(e.vr) ? 12 : 8) + e.value.length;
}

function encode(e: Element): Uint8Array {
  const long = LONG_LENGTH_VRS.has(e.vr);
  const header = new Uint8Array(long ? 12 : 8);
  const view = new DataView(header.buffer);
  view.setUint16(0, e.group, true);
  view.setUint16(2, e.element, true);
  header[4] = e.vr.charCodeAt(0);
  header[5] = e.vr.charCodeAt(1);
  if (long) view.setUint32(8, e.undefinedLength ? 0xffffffff : e.value.length, true);
  else view.setUint16(6, e.value.length, true);
  return concat([header, e.value]);
}

/** Text value padded with a space to even length. */
function str(text: string): Uint8Array {
  return pad(new TextEncoder().encode(text), 0x20);
}

/** UID value padded with NUL to even length. */
function uid(text: string): Uint8Array {
  return pad(new TextEncoder().encode(text), 0x00);
}

function pad(bytes: Uint8Array, padByte: number): Uint8Array {
  if (bytes.length % 2 === 0) return bytes;
  const padded = new Uint8Array(bytes.length + 1);
  padded.set(bytes);
  padded[bytes.length] = padByte;
  return padded;
}

function u16(value: number): Uint8Array {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
}

function u32(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * A series of axial slices `spacingMm` apart, with file names in reverse
 * spatial order. `perSlice(i)` overrides options for spatial slice i.
 */
export function buildSyntheticSeries(
  count: number,
  options: SyntheticDicomOptions = {},
  spacingMm = 1,
  perSlice?: (index: number) => SyntheticDicomOptions,
): Record<string, Uint8Array> {
  const seriesUid = options.seriesInstanceUid ?? '2.25.1001';
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < count; i += 1) {
    const name = `SERIES/IM${String(count - i).padStart(4, '0')}.dcm`;
    files[name] = buildSyntheticDicom({
      ...options,
      seriesInstanceUid: seriesUid,
      sopInstanceUid: `${seriesUid}.${i + 1}`,
      instanceNumber: count - i,
      imagePositionPatient: [0, 0, i * spacingMm],
      ...perSlice?.(i),
    });
  }
  return files;
}
