import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmHome from '@/pages/farm/FarmHome';
import FarmSection from '@/pages/farm/FarmSection';
import FarmStep from '@/pages/farm/FarmStep';
import { saveDraft } from '@/lib/configPersistence';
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

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              <Route index element={<FarmHome />} />
              <Route path="design" element={<p>designer</p>} />
              <Route path="money/:step" element={<FarmStep />} />
              <Route path="sheds/site" element={<FarmStep fixedStep="site" />} />
              <Route path=":param" element={<FarmSection />} />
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

describe('/farm sections and sub-pages', () => {
  beforeEach(() => saveDraft(PUNE));

  it("shows a section of the farmer's farm with All sections back to /farm", async () => {
    renderAt('/farm/water');
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All sections' })).toHaveAttribute('href', '/farm');
    expect(screen.getByRole('button', { name: 'Ask AI about this' })).toBeInTheDocument();
  });

  it('lists the money screens under Money and the site rules under Sheds', async () => {
    const view = renderAt('/farm/money');
    const more = await screen.findByRole('region', { name: 'More for this section' }, { timeout: 3000 });
    expect(within(more).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/farm/money/cost', '/farm/money/earnings', '/farm/money/loan', '/farm/money/risk', '/farm/money/summary', '/farm/money/report',
    ]);
    view.unmount();
    renderAt('/farm/sheds');
    const sheds = await screen.findByRole('region', { name: 'More for this section' }, { timeout: 3000 });
    expect(within(sheds).getByRole('link')).toHaveAttribute('href', '/farm/sheds/site');
  });

  it('opens a money screen whose Next goes to the next /farm path', async () => {
    renderAt('/farm/money/cost');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(await screen.findByTestId('step-earnings', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('sends an unknown money screen to Money, and an unknown section to the farm home', async () => {
    const view = renderAt('/farm/money/garden');
    expect(await screen.findByRole('heading', { level: 1, name: 'Money' }, { timeout: 3000 })).toBeInTheDocument();
    view.unmount();
    renderAt('/farm/garden');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your farm' }, { timeout: 3000 })).toBeInTheDocument();
  });
});
