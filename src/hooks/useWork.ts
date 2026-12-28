import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { houses } from '@/lib/shedGroups';
import { managerApi, workerApi, type ManagedFarm, type ManagerApi, type WorkApi, type WorkerDay } from '@/services/manager.service';

export interface Work<T, A> {
  api: A | null;
  data: T | undefined;
  query: UseQueryResult<T>;
  /** Sends one change and shows the farm it answers with. True when it worked. */
  run: (change: Promise<T>) => Promise<boolean>;
  busy: boolean;
  /** Why the last change was refused. */
  refused: unknown;
  clear: () => void;
}

function useWork<T, A extends WorkApi<T>>(key: readonly unknown[], api: A | null): Work<T, A> {
  const client = useQueryClient();
  const query = useQuery<T>({ queryKey: key, queryFn: () => api!.load(), enabled: api !== null, staleTime: 10_000, retry: 1 });
  const change = useMutation({ networkMode: 'always', mutationFn: (sent: Promise<T>) => sent, onSuccess: (now) => client.setQueryData(key, now) });
  return {
    api,
    data: query.data,
    query,
    run: (sent) => change.mutateAsync(sent).then(() => true, () => false),
    busy: change.isPending,
    refused: change.error,
    clear: change.reset,
  };
}

export type OwnerWork = Work<ManagedFarm, ManagerApi>;
export type WorkerWork = Work<WorkerDay, WorkApi<WorkerDay>>;

/** Daily work on the open farm; nothing is asked for a farm that is not in the account. */
export function useFarmManager(): OwnerWork & { farmId: string | null } {
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const farmId = base === '/farm' ? farm.autosave.savedId() : null;
  const api = useMemo(() => (token && farmId ? managerApi(token, farmId) : null), [token, farmId]);
  return { ...useWork(['manager', farmId], api), farmId };
}

/** Reads the work again once the farm is saved with other houses than the server told of, so that none is missing on Today. */
export function useHousesInWork(): void {
  const { farmId, data } = useFarmManager();
  const { config, autosave } = useFarm();
  const client = useQueryClient();
  const mine = JSON.stringify(houses(config).map(({ id, name, birdType, shedCount }) => [id, name ?? '', birdType, shedCount]));
  const told = data?.houses && JSON.stringify(data.houses.map(({ id, name, birdType, shedCount }) => [id, name ?? '', birdType, shedCount]));
  useEffect(() => {
    if (told && told !== mine && autosave.status === 'saved') void client.invalidateQueries({ queryKey: ['manager', farmId] });
  }, [client, farmId, told, mine, autosave.status]);
}

export function useWorkerWork(key: string | null): WorkerWork {
  const api = useMemo(() => (key ? workerApi(key) : null), [key]);
  return useWork(['worker', key], api);
}
