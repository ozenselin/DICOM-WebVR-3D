/** V1 safety limits (PRD §11, TRD §7). */

/** Maximum compressed ZIP size: 200 MB (binary megabytes). */
export const MAX_ZIP_BYTES = 200 * 1024 * 1024;

/** Maximum total uncompressed size of ZIP entries; guards against ZIP bombs. */
export const MAX_UNCOMPRESSED_ZIP_BYTES = 1024 * 1024 * 1024;

/** Maximum voxels in one volume (rows × columns × slices). */
export const MAX_VOXELS = 15_000_000;

/**
 * Larger series are reduced to fit MAX_VOXELS by block averaging (in-plane
 * first, then slices), each by at most this factor. Beyond that, the series is
 * rejected. With the 1 GB ZIP cap this covers any series the importer can read.
 */
export const MAX_DOWNSAMPLE_FACTOR = 4;

/** A volume needs at least two slices to establish spacing and extract a surface. */
export const MIN_SLICES_PER_SERIES = 2;
