import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import type { FarmUndo } from '@/hooks/useFarmHistory';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmStep from '@/pages/farm/FarmStep';
import PayPage from '@/pages/farm/PayPage';
import FarmWorkspace, { ShedsRedirect } from '@/pages/farm/FarmWorkspace';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { LocationProbe } from './LocationProbe';
import { authMock, makeSession } from './mockSupabase';
import * as calculationService from '@/services/calculation.service';

vi.mock('@/lib/supabase', async () => (await import('./mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});

export const calc = vi.mocked(calculationService.calculateFarm);

export const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

/** What the 3D model was last given: the farm, the camera view, and the callback a click on a part calls. */
const hoistedMiddle = vi.hoisted(() => ({ config: null as FarmConfig | null, view: undefined as string | undefined, select: null as null | ((part: string | null) => void), edit: null as null | ((patch: Partial<FarmConfig>) => void), history: null as FarmUndo | null }));
export const middle = hoistedMiddle;
vi.mock('@/components/farm/MiddlePanel', () => ({
  MiddlePanel: (props: { config: FarmConfig; view?: string; onSelectedPartChange?: (part: string | null) => void; onConfigChange?: (patch: Partial<FarmConfig>) => void; history?: FarmUndo }) => {
    hoistedMiddle.config = props.config;
    hoistedMiddle.view = props.view;
    hoistedMiddle.select = props.onSelectedPartChange ?? null;
    hoistedMiddle.edit = props.onConfigChange ?? null;
    hoistedMiddle.history = props.history ?? null;
    return <div data-testid="viewer" />;
  },
}));

export const farmPages = (
  <>
    <Route index element={<FarmWorkspace />} />
    <Route path="pay" element={<PayPage />} />
    <Route path="design" element={<ShedsRedirect />} />
    <Route path="sheds/site" element={<ShedsRedirect />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path=":param" element={<FarmWorkspace />} />
  </>
);

/** Signed-in pages wait for the session, as RequireAuth makes them in App.tsx. */
// eslint-disable-next-line react-refresh/only-export-components -- a test helper, never hot-reloaded
function AfterSignIn({ wait, children }: { wait: boolean; children: ReactNode }) {
  const { isLoading } = useAuth();
  return wait && isLoading ? null : <>{children}</>;
}

/** The farm's route tree as App.tsx has it, under /farm (signed in) and /demo (the sample farm). */
export function renderFarm(path = '/farm', { signedIn = false }: { signedIn?: boolean } = {}) {
  if (signedIn) authMock.setSession(makeSession());
  else authMock.reset();
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <AuthProvider>
          <LocationProbe />
          <AfterSignIn wait={signedIn}>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              {farmPages}
            </Route>
            <Route path="/demo" element={<FarmLayout base="/demo" />}>
              {farmPages}
            </Route>
            <Route path="/start/farm" element={<FarmLayout base="/start/farm" />}>
              {farmPages}
            </Route>
            <Route path="/start" element={<div>questions</div>} />
            <Route path="/start/result" element={<div>result</div>} />
          </Routes>
          </AfterSignIn>
        </AuthProvider>
      </I18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

