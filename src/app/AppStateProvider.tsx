import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react';
import { appReducer, initialAppState, type AppAction, type AppState } from './appState';
import { useImportController, type ImportController } from './useImportController';
import { useSurfaceController, type SurfaceController } from './useSurfaceController';
import { revokePendingDownloads } from '../utils/download';

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  importer: ImportController;
  surfaces: SurfaceController;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, initialAppState);
  const rawImporter = useImportController(dispatch);
  const surfaces = useSurfaceController(dispatch);

  // A new import or Clear Case also stops surface work, frees its volume copy and
  // revokes any export object URLs still held.
  const importer = useMemo<ImportController>(
    () => ({
      ...rawImporter,
      importFile: (file) => {
        surfaces.dispose();
        revokePendingDownloads();
        return rawImporter.importFile(file);
      },
      clearCase: () => {
        surfaces.dispose();
        revokePendingDownloads();
        rawImporter.clearCase();
      },
    }),
    [rawImporter, surfaces],
  );

  const value = useMemo(
    () => ({ state, dispatch, importer, surfaces }),
    [state, importer, surfaces],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook is tied to this provider
export function useAppState(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useAppState must be used inside <AppStateProvider>.');
  return value;
}
