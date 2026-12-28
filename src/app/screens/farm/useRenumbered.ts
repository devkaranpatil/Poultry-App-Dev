import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { renumberedHouses } from '@/lib/farmLand';
import { houses } from '@/lib/shedGroups';
import type { ManagedFarm } from '@/services/manager.service';
import type { FarmConfig } from '@/types/farm';

/**
 * The houses whose shed numbers the last change moved, while that matters: daily work is kept by bird and shed number
 * (backend/services/manager.js), so a running flock would now count as another house's. Empty otherwise. What the farm
 * manager already read says whether a flock is running; nothing is asked for here, and where it is not known the houses
 * are given.
 */
export function useRenumbered(): { ids: string[]; from: FarmConfig | null; close: () => void } {
  const farm = useFarm();
  const base = useFarmBase();
  const { token } = useAuth();
  const client = useQueryClient();
  const { config, history } = farm;
  const farmId = base === '/farm' ? farm.autosave.savedId() : null;
  const last = useRef({ config, farmId });
  const [moved, setMoved] = useState<{ from: FarmConfig; ids: string[] } | null>(null);

  useEffect(() => {
    const before = last.current;
    last.current = { config, farmId };
    if (before.config === config || JSON.stringify(before.config) === JSON.stringify(config)) return;
    // Another farm opened, or everything undone: not a change of the farmer's to tell of.
    const isOwnChange = history.canUndo && (before.farmId === null || before.farmId === farmId);
    setMoved((shown) => {
      // Put back as it was before the line, as Undo does: the numbers are the old ones again.
      if (!isOwnChange || (shown && renumberedHouses(shown.from, config).length === 0)) return null;
      const ids = renumberedHouses(before.config, config);
      return ids.length ? { from: before.config, ids } : null;
    });
  }, [config, farmId, history.canUndo]);

  const close = () => setMoved(null);
  // Without an account there is no daily work.
  if (!moved || !token || !farmId) return { ids: [], from: null, close };
  const flocks = client.getQueryData<ManagedFarm>(['manager', farmId])?.flocks;
  const birds = houses(config).filter((house) => moved.ids.includes(house.id)).map((house) => house.birdType);
  const matters = !flocks || flocks.some((flock) => !flock.closedOn && birds.includes(flock.birdType));
  return { ids: matters ? moved.ids : [], from: moved.from, close };
}
