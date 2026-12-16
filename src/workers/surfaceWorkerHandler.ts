import { extractSurface } from '../features/surface-extraction/extractSurface';
import type { SurfaceVolumeInput } from '../features/surface-extraction/surfaceParams';
import type { SurfaceWorkerRequest, SurfaceWorkerResponse } from './messages';

export type PostSurfaceMessage = (
  message: SurfaceWorkerResponse,
  transfer?: Transferable[],
) => void;

export interface SurfaceSession {
  handle(request: SurfaceWorkerRequest, post: PostSurfaceMessage): void;
}

const UNEXPECTED_ERROR =
  'An unexpected error occurred while generating the surface. Try again or clear the case.';

/**
 * Worker-side state: keeps one copy of the active HU volume so repeated
 * threshold requests do not resend it. Unexpected exceptions become
 * `worker-failure`; no voxel data or file content is logged.
 */
export function createSurfaceSession(): SurfaceSession {
  let volume: SurfaceVolumeInput | null = null;

  return {
    handle(request, post) {
      const { jobId } = request;
      try {
        if (request.type === 'set-volume') {
          volume = { id: request.volumeId, geometry: request.geometry, huData: request.huData };
          return;
        }
        if (!volume || volume.id !== request.volumeId) {
          post({
            type: 'extract-surface-result',
            jobId,
            result: {
              ok: false,
              kind: 'failed',
              message: 'The volume is no longer loaded in the surface worker. Load the ZIP again.',
            },
          });
          return;
        }
        const result = extractSurface(volume, request.params, {
          onStage: (stage) => post({ type: 'surface-progress', jobId, stage }),
        });
        const transfer = result.ok
          ? [result.mesh.positions.buffer, result.mesh.indices.buffer, result.mesh.normals.buffer]
          : [];
        post({ type: 'extract-surface-result', jobId, result }, transfer);
      } catch {
        post({ type: 'worker-failure', jobId, message: UNEXPECTED_ERROR });
      }
    },
  };
}
