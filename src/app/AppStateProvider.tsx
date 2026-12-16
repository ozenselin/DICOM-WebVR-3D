import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react';
import { appReducer, initialAppState, type AppAction, type AppState } from './appState';
import { useImportController, type ImportController } from './useImportController';

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  importer: ImportController;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, initialAppState);
  const importer = useImportController(dispatch);
  const value = useMemo(() => ({ state, dispatch, importer }), [state, importer]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook is tied to this provider
export function useAppState(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useAppState must be used inside <AppStateProvider>.');
  return value;
}
