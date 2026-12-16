/** Detects WebGL 2 support (required for the 3D viewer; PRD §11). */
export function isWebGl2Available(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return canvas.getContext('webgl2') !== null;
  } catch {
    return false;
  }
}
