import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { loadGuestFarm } from '@/lib/guestFarm';
import { listConfigurations } from '@/services/configuration.service';

export const SAVED_FARMS_KEY = ['saved-configurations'];

/** The signed-in farmer's saved farms. */
export function useSavedFarms({ enabled = true }: { enabled?: boolean } = {}) {
  const { token, user } = useAuth();
  return useQuery({
    queryKey: [...SAVED_FARMS_KEY, user?.email],
    queryFn: () => listConfigurations(token!),
    enabled: enabled && Boolean(token),
  });
}

/** Where a signed-in farmer finds the farms they have: one farm opens straight away, several open the dashboard. */
export function useMyFarms(options?: { enabled?: boolean }): { count: number; path: string } | null {
  const { isAuthenticated } = useAuth();
  const { data } = useSavedFarms(options);
  if (!isAuthenticated) return null;
  const saved = data ?? [];
  if (saved.length === 1) return { count: 1, path: `/farm/open/${saved[0].id}` };
  if (saved.length > 1) return { count: saved.length, path: '/dashboard' };
  // Planned on this device and not saved to the account yet.
  return loadGuestFarm() ? { count: 1, path: '/start/farm' } : null;
}
