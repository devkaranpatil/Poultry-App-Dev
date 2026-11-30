import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmHome from '@/pages/farm/FarmHome';
import FarmDesign from '@/pages/farm/FarmDesign';
import { saveDraft } from '@/lib/configPersistence';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/components/farm/MiddlePanel', () => ({ MiddlePanel: () => <div data-testid="viewer" /> }));
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
const calc = vi.mocked(calculationService.calculateFarm);

const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              <Route index element={<FarmHome />} />
              <Route path="design" element={<FarmDesign />} />
            </Route>
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  calc.mockResolvedValue({ ...sampleResult(), shedCount: 2, sections: farmSummary().sections, monthlyProfitInr: -12000 });
});

describe('/farm/design', () => {
  it('shows the designer for the farm and a way back to the sections', async () => {
    saveDraft(PUNE);
    renderAt('/farm/design');
    expect(await screen.findByTestId('viewer')).toBeInTheDocument();
    expect(screen.getByLabelText('Number of sheds')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Done, back to my farm' }));
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
  });
});
