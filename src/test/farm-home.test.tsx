import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmHome from '@/pages/farm/FarmHome';
import { saveDraft } from '@/lib/configPersistence';
import { pathForStep } from '@/lib/farmPaths';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
const calc = vi.mocked(calculationService.calculateFarm);

const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

function renderFarm() {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={['/farm']}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              <Route index element={<FarmHome />} />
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

describe('/farm', () => {
  it("shows the seven sections of the farmer's own farm, linking under /farm", async () => {
    saveDraft(PUNE);
    renderFarm();
    const water = await screen.findByRole('link', { name: /Water/ }, { timeout: 3000 });
    expect(water).toHaveAttribute('href', '/farm/water');
    expect(water).toHaveTextContent('2,820 L a day');
    expect(screen.getByText('Pune, Maharashtra')).toBeInTheDocument();
  });

  it('asks to finish the shed first when the design is incomplete', async () => {
    renderFarm();
    expect(await screen.findByText(/Finish your shed first/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the shed designer' })).toHaveAttribute('href', '/farm/design');
    expect(calc).not.toHaveBeenCalled();
  });

  it('maps every step to its /farm path', () => {
    expect(pathForStep('design')).toBe('/farm/design');
    expect(pathForStep('site')).toBe('/farm/sheds/site');
    expect(pathForStep('cost')).toBe('/farm/money/cost');
    expect(pathForStep('report')).toBe('/farm/money/report');
  });
});
