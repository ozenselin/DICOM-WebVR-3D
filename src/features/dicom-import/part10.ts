/** DICOM Part 10 files have a 128-byte preamble followed by the ASCII marker "DICM". */
const PREAMBLE_LENGTH = 128;
const DICM = [0x44, 0x49, 0x43, 0x4d] as const;

export function isDicomPart10(bytes: Uint8Array): boolean {
  if (bytes.length < PREAMBLE_LENGTH + DICM.length) return false;
  return DICM.every((byte, offset) => bytes[PREAMBLE_LENGTH + offset] === byte);
}
