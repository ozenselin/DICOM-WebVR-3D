import { useCallback, useEffect, useMemo, useRef, type Dispatch } from 'react';
import type { ImportError } from '../types/import';
import { MAX_ZIP_BYTES } from '../utils/limits';
import {
  ImportWorkerClient,
  StaleJobError,
  WorkerFailureError,
} from '../workers/importWorkerClient';
import type { AppAction } from './appState';

export interface ImportController {
  importFile: (file: File) => Promise<void>;
  selectSeries: (seriesInstanceUid: string) => Promise<void>;
  clearCase: () => void;
}

/**
 * Drives the import worker and translates its results into reducer actions.
 * Stale results (after Clear Case or a newer import) are dropped silently.
 */
export function useImportController(dispatch: Dispatch<AppAction>): ImportController {
  const clientRef = useRef<ImportWorkerClient | null>(null);
  const getClient = useCallback(() => (clientRef.current ??= new ImportWorkerClient()), []);

  useEffect(
    () => () => {
      clientRef.current?.dispose();
      clientRef.current = null;
    },
    [],
  );

  const fail = useCallback(
    (error: unknown) => {
      if (error instanceof StaleJobError) return;
      const message =
        error instanceof WorkerFailureError
          ? error.message
          : 'An unexpected error occurred. Clear the case and try again.';
      dispatch({ type: 'import-failed', error: { code: 'volume-assembly-failed', message } });
    },
    [dispatch],
  );

  const buildSeries = useCallback(
    async (seriesInstanceUid: string) => {
      dispatch({ type: 'series-selected', seriesInstanceUid });
      const result = await getClient().buildVolume(seriesInstanceUid, {
        onStage: (stage) => dispatch({ type: 'import-stage', stage }),
      });
      if (result.ok) dispatch({ type: 'volume-ready', volume: result.volume });
      else dispatch({ type: 'import-failed', error: result.error });
    },
    [dispatch, getClient],
  );

  const importFile = useCallback(
    async (file: File) => {
      const precheck = precheckFile(file);
      if (precheck) {
        dispatch({ type: 'import-failed', error: precheck });
        return;
      }
      dispatch({ type: 'import-started' });
      try {
        const zipBuffer = await file.arrayBuffer();
        const result = await getClient().inspectZip(zipBuffer, {
          onStage: (stage) => dispatch({ type: 'import-stage', stage }),
        });
        if (!result.ok) {
          dispatch({ type: 'import-failed', error: result.error });
          return;
        }
        dispatch({ type: 'series-found', series: result.value.series });
        const eligible = result.value.series.filter((series) => series.eligible);
        if (eligible.length === 1) await buildSeries(eligible[0].seriesInstanceUid);
      } catch (error) {
        fail(error);
      }
    },
    [buildSeries, dispatch, fail, getClient],
  );

  const selectSeries = useCallback(
    async (seriesInstanceUid: string) => {
      try {
        await buildSeries(seriesInstanceUid);
      } catch (error) {
        fail(error);
      }
    },
    [buildSeries, fail],
  );

  const clearCase = useCallback(() => {
    clientRef.current?.dispose();
    clientRef.current = null;
    dispatch({ type: 'case-cleared' });
  }, [dispatch]);

  return useMemo(
    () => ({ importFile, selectSeries, clearCase }),
    [importFile, selectSeries, clearCase],
  );
}

/** Cheap main-thread checks before reading the file into memory. */
export function precheckFile(file: File): ImportError | null {
  if (file.size > MAX_ZIP_BYTES) {
    return {
      code: 'zip-too-large',
      message: `The file is ${(file.size / 1024 / 1024).toFixed(1)} MB, which exceeds the V1 limit of 200.0 MB. Choose a smaller CT series.`,
    };
  }
  return null;
}
