/**
 * Native (uncompressed) pixel decoding and HU conversion for one slice.
 * V1 supports 16-bit allocated, little-endian, High Bit = Bits Stored − 1
 * (enforced by instance validation), signed or unsigned.
 */

export interface PixelLayout {
  rows: number;
  columns: number;
  bitsAllocated: number;
  bitsStored: number;
  pixelRepresentation: 0 | 1;
}

export interface RescaleParameters {
  slope: number;
  intercept: number;
}

/**
 * Interprets a raw 16-bit word: keeps only the Bits Stored low bits (bits
 * above High Bit may hold overlay or garbage data) and sign-extends when
 * Pixel Representation is 1 (two's complement).
 */
export function decodeStoredValue(rawWord: number, bitsStored: number, signed: boolean): number {
  const mask = bitsStored >= 32 ? 0xffffffff : (1 << bitsStored) - 1;
  const value = rawWord & mask;
  if (signed && value & (1 << (bitsStored - 1))) {
    return value - (1 << bitsStored);
  }
  return value;
}

/** DICOM CT pixel value transformation: HU = stored × slope + intercept. */
export function storedValueToHu(stored: number, rescale: RescaleParameters): number {
  return stored * rescale.slope + rescale.intercept;
}

export interface SliceDecodeResult {
  minimumHu: number;
  maximumHu: number;
}

/**
 * Decodes one slice's native Pixel Data and writes HU values into
 * `target[targetOffset … targetOffset + rows·columns)`. Pixel order in the
 * file is row-major (column index fastest), which matches the volume's
 * `x + columns · y` in-slice indexing. Throws if Pixel Data is too short.
 */
export function decodeSliceToHu(
  fileBytes: Uint8Array,
  pixelDataOffset: number,
  pixelDataLength: number,
  layout: PixelLayout,
  rescale: RescaleParameters,
  target: Float32Array,
  targetOffset: number,
): SliceDecodeResult {
  if (layout.bitsAllocated !== 16) {
    throw new Error(`Bits Allocated ${layout.bitsAllocated} is not supported by the V1 decoder.`);
  }
  const pixelCount = layout.rows * layout.columns;
  const requiredBytes = pixelCount * 2;
  if (pixelDataLength < requiredBytes || pixelDataOffset + requiredBytes > fileBytes.length) {
    throw new Error(
      `Pixel Data holds ${pixelDataLength} bytes but ${requiredBytes} are required for ${layout.columns} × ${layout.rows} 16-bit pixels.`,
    );
  }

  const signed = layout.pixelRepresentation === 1;
  const { bitsStored } = layout;
  let minimumHu = Infinity;
  let maximumHu = -Infinity;
  let byteIndex = pixelDataOffset;
  for (let i = 0; i < pixelCount; i += 1) {
    // Explicit little-endian assembly; independent of platform endianness and alignment.
    const raw = fileBytes[byteIndex] | (fileBytes[byteIndex + 1] << 8);
    byteIndex += 2;
    const hu = storedValueToHu(decodeStoredValue(raw, bitsStored, signed), rescale);
    target[targetOffset + i] = hu;
    if (hu < minimumHu) minimumHu = hu;
    if (hu > maximumHu) maximumHu = hu;
  }
  return { minimumHu, maximumHu };
}
