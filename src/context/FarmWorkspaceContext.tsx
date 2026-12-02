import { createContext, useContext, type ReactNode } from 'react';
import { useFarmWorkspace, type FarmWorkspace } from '@/hooks/useFarmWorkspace';

export type FarmBase = '/farm' | '/demo' | '/start/farm';

const FarmWorkspaceContext = createContext<FarmWorkspace | null>(null);
const FarmBaseContext = createContext<FarmBase>('/farm');

/** One farm, one calculation, shared by every page under its base: /farm (signed in), /demo (sample), /start/farm (guest). */
export function FarmWorkspaceProvider({ base = '/farm', children }: { base?: FarmBase; children: ReactNode }) {
  const farm = useFarmWorkspace({ base });
  return (
    <FarmBaseContext.Provider value={base}>
      <FarmWorkspaceContext.Provider value={farm}>{children}</FarmWorkspaceContext.Provider>
    </FarmBaseContext.Provider>
  );
}

export function useFarm(): FarmWorkspace {
  const farm = useContext(FarmWorkspaceContext);
  if (!farm) throw new Error('useFarm must be used inside FarmWorkspaceProvider');
  return farm;
}

/** Where this farm's pages live: /farm for the farmer's own farm, /demo for the sample farm, /start/farm for the guest farm. */
export function useFarmBase(): FarmBase {
  return useContext(FarmBaseContext);
}
