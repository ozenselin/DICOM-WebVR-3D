/**
 * Reconstructed CT volume types (schema.md §2). All geometry is DICOM LPS
 * millimetres; conversion to scene coordinates happens in one later utility.
 */

export interface VolumeGeometry {
  dimensions: [x: number, y: number, z: number];
  spacingMm: [x: number, y: number, z: number];
  originLpsMm: [number, number, number];
  columnAxisLps: [number, number, number]; // first Image Orientation Patient triplet
  rowAxisLps: [number, number, number]; // second Image Orientation Patient triplet
  sliceDirectionLps: [number, number, number];
  indexConvention: 'x + columns * (y + rows * z)';
  coordinateSystem: 'DICOM-LPS';
}

export interface CtVolume {
  id: string;
  seriesInstanceUid: string;
  geometry: VolumeGeometry;
  /** Quantitative HU values; never window/levelled. */
  huData: Float32Array;
  minimumHu: number;
  maximumHu: number;
  /** Display-only: MONOCHROME1 inverts grayscale in the 2D viewer. */
  photometricInterpretation: 'MONOCHROME1' | 'MONOCHROME2';
  createdAtIso: string;
  sourceInstanceCount: number;
  /** Present when the series exceeded MAX_VOXELS and was block-averaged to fit. */
  downsampling?: VolumeDownsampling;
}

/** How a large series was reduced: each voxel is the mean of factorXY² × factorZ source voxels. */
export interface VolumeDownsampling {
  factorXY: number;
  factorZ: number;
  sourceDimensions: [x: number, y: number, z: number];
  sourceSpacingMm: [x: number, y: number, z: number];
}
