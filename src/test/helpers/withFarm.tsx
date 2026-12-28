// A farm around a page drawn on its own, for the parts of it that change the farm.
// renderFarm first: it mocks the account and the calculation that the farm would call.
import './renderFarm';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider } from '@/context/FarmWorkspaceContext';

export function WithFarm({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <FarmWorkspaceProvider>{children}</FarmWorkspaceProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
