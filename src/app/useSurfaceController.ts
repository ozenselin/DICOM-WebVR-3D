import { useCallback, useEffect, useMemo, useRef, type Dispatch } from 'react';
import { toSurfaceParams } from '../features/surface-extraction/surfaceParams';
import type { ThresholdSettings } from '../features/surface-extraction/thresholdPresets';
import type { CtVolume } from '../types/volume';
import { StaleJobError, WorkerFailureError } from '../workers/importWorkerClient';
import { SurfaceWorkerClient } from '../workers/surfaceWorkerClient';
import type { AppAction } from './appState';

export interface SurfaceController {
  generate: (volume: CtVolume, threshold: ThresholdSettings) => Promise<void>;
  /** Stops a running generation (terminates the worker) and keeps existing surfaces. */
  cancel: () => void;
  /** Releases the worker and its volume copy (Clear Case / new import). */
  dispose: () => void;
}

export function useSurfaceController(dispatch: Dispatch<AppAction>): SurfaceController {
  const clientRef = useRef<SurfaceWorkerClient | null>(null);
  const getClient = useCallback(() => (clientRef.current ??= new SurfaceWorkerClient()), []);

  const dispose = useCallback(() => {
    clientRef.current?.dispose();
    clientRef.current = null;
  }, []);

  useEffect(() => dispose, [dispose]);

  const generate = useCallback(
    async (volume: CtVolume, threshold: ThresholdSettings) => {
      const params = toSurfaceParams(threshold);
      dispatch({
        type: 'surface-started',
        presetId: params.presetId,
        label: params.label,
        minimumHu: params.minimumHu,
        maximumHu: params.maximumHu,
      });
      try {
        const result = await getClient().extract(volume, params, {
          onStage: (stage) => dispatch({ type: 'surface-stage', stage }),
        });
        if (result.ok) dispatch({ type: 'surface-ready', mesh: result.mesh });
        else
          dispatch({
            type: 'surface-failed',
            kind: result.kind === 'empty-mask' ? 'empty' : 'error',
            message: result.message,
          });
      } catch (error) {
        if (error instanceof StaleJobError) return;
        dispatch({
          type: 'surface-failed',
          kind: 'error',
          message:
            error instanceof WorkerFailureError
              ? error.message
              : 'An unexpected error occurred while generating the surface.',
        });
      }
    },
    [dispatch, getClient],
  );

  const cancel = useCallback(() => {
    clientRef.current?.cancel();
    dispatch({ type: 'surface-cancelled' });
  }, [dispatch]);

  return useMemo(() => ({ generate, cancel, dispose }), [generate, cancel, dispose]);
}
