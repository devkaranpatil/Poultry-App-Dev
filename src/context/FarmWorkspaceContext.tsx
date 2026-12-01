import { createContext, useContext, type ReactNode } from 'react';
import { useFarmWorkspace, type FarmWorkspace } from '@/hooks/useFarmWorkspace';

export type FarmBase = '/farm' | '/demo';

const FarmWorkspaceContext = createContext<FarmWorkspace | null>(null);
const FarmBaseContext = createContext<FarmBase>('/farm');

/** One farm, one calculation, shared by every page under /farm (or /demo, the sample farm without sign-in). */
export function FarmWorkspaceProvider({ demo = false, children }: { demo?: boolean; children: ReactNode }) {
  const farm = useFarmWorkspace({ demo });
  return (
    <FarmBaseContext.Provider value={demo ? '/demo' : '/farm'}>
      <FarmWorkspaceContext.Provider value={farm}>{children}</FarmWorkspaceContext.Provider>
    </FarmBaseContext.Provider>
  );
}

export function useFarm(): FarmWorkspace {
  const farm = useContext(FarmWorkspaceContext);
  if (!farm) throw new Error('useFarm must be used inside FarmWorkspaceProvider');
  return farm;
}

/** Where this farm's pages live: /farm for the farmer's own farm, /demo for the sample farm. */
export function useFarmBase(): FarmBase {
  return useContext(FarmBaseContext);
}
