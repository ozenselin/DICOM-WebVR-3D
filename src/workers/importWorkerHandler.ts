import { scanDicomZip } from '../features/dicom-import/importPipeline';
import {
  assembleCtVolume,
  type SourceInstance,
} from '../features/volume-processing/assembleVolume';
import type { ImportWorkerRequest, ImportWorkerResponse } from './messages';

export type PostMessage = (message: ImportWorkerResponse, transfer?: Transferable[]) => void;

export interface ImportSession {
  handle(request: ImportWorkerRequest, post: PostMessage): void;
}

const UNEXPECTED_ERROR =
  'An unexpected error occurred while processing the ZIP. Clear the case and try again.';

/**
 * Worker-side state machine. It keeps the parsed instances of the most recent
 * inspection (eligible series only) so the user can choose a series without
 * re-reading the ZIP, and releases them once a volume has been built.
 * Unexpected exceptions become `worker-failure`; nothing from files is logged.
 */
export function createImportSession(): ImportSession {
  let retained = new Map<string, SourceInstance[]>();

  return {
    handle(request, post) {
      const { jobId } = request;
      try {
        if (request.type === 'inspect-zip') {
          retained = new Map();
          const scan = scanDicomZip(new Uint8Array(request.zipBuffer), {
            onStage: (stage) => post({ type: 'import-progress', jobId, stage }),
          });
          retained = scan.instancesBySeries;
          post({ type: 'inspect-zip-result', jobId, result: scan.result });
          return;
        }

        const instances = retained.get(request.seriesInstanceUid);
        if (!instances) {
          post({
            type: 'build-volume-result',
            jobId,
            result: {
              ok: false,
              error: {
                code: 'volume-assembly-failed',
                message: 'The selected series is no longer available. Load the ZIP again.',
              },
            },
          });
          return;
        }

        post({ type: 'import-progress', jobId, stage: 'building-volume' });
        const assembly = assembleCtVolume(instances);
        if (!assembly.ok) {
          post({
            type: 'build-volume-result',
            jobId,
            result: {
              ok: false,
              error: {
                code: 'volume-assembly-failed',
                message: `The volume could not be built: ${assembly.reason}`,
              },
            },
          });
          return;
        }
        retained = new Map();
        post(
          { type: 'build-volume-result', jobId, result: { ok: true, volume: assembly.volume } },
          [assembly.volume.huData.buffer],
        );
      } catch {
        post({ type: 'worker-failure', jobId, message: UNEXPECTED_ERROR });
      }
    },
  };
}
