import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import type { FarmUndo } from '@/hooks/useFarmHistory';
import type { FarmAction } from '@/lib/farmActions';
import type { FarmPart } from '@/lib/farmParts';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmStep from '@/pages/farm/FarmStep';
import FarmPage, { ShedsRedirect } from '@/pages/farm/FarmPage';
import TodayScreen from '@/app/screens/work/TodayScreen';
import PayPage from '@/pages/farm/PayPage';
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

/** What the 3D model was last given: the farm, the open part, and what a click or a drag on the model calls. */
const hoistedMiddle = vi.hoisted(() => ({ config: null as FarmConfig | null, part: null as FarmPart | null, select: null as null | ((part: FarmPart | null) => void), edit: null as null | ((patch: Partial<FarmConfig>) => void), history: null as FarmUndo | null, act: null as null | ((actions: FarmAction[]) => unknown), broken: false }));
export const middle = hoistedMiddle;
// jsdom has no WebGL. Set `middle.broken` to have the 3D view fail as it does on a phone without it.
vi.mock('@/app/screens/farm/Farm3D', async () => {
  const { useFarm } = await import('@/context/FarmWorkspaceContext');
  return {
    default: function Farm3D({ part, onOpen, tools }: { part: FarmPart | null; onOpen: (part: FarmPart | null) => void; tools: ReactNode }) {
      const farm = useFarm();
      if (hoistedMiddle.broken) throw new Error('Error creating WebGL context');
      Object.assign(hoistedMiddle, { config: farm.modelConfig, part, select: onOpen, edit: farm.editModel, history: farm.history, act: farm.act });
      return <div data-testid="viewer">{tools}</div>;
    },
  };
});

export const farmPages = (
  <>
    <Route index element={<FarmPage />} />
    <Route path="today" element={<TodayScreen />} />
    <Route path="pay" element={<PayPage />} />
    <Route path="design" element={<ShedsRedirect />} />
    <Route path="sheds/site" element={<ShedsRedirect />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path=":param" element={<FarmPage />} />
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

