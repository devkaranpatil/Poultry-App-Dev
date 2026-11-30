import { createContext, useContext, type ReactNode } from 'react';
import { useFarmWorkspace, type FarmWorkspace } from '@/hooks/useFarmWorkspace';

const FarmWorkspaceContext = createContext<FarmWorkspace | null>(null);

/** One farm, one calculation, shared by every page under /farm. */
export function FarmWorkspaceProvider({ demo = false, children }: { demo?: boolean; children: ReactNode }) {
  const farm = useFarmWorkspace({ demo });
  return <FarmWorkspaceContext.Provider value={farm}>{children}</FarmWorkspaceContext.Provider>;
}

export function useFarm(): FarmWorkspace {
  const farm = useContext(FarmWorkspaceContext);
  if (!farm) throw new Error('useFarm must be used inside FarmWorkspaceProvider');
  return farm;
}
