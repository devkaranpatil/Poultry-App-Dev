import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmHome from '@/pages/farm/FarmHome';
import FarmStep from '@/pages/farm/FarmStep';
import FarmDesign from '@/pages/farm/FarmDesign';
import FarmSection from '@/pages/farm/FarmSection';
import { saveDraft } from '@/lib/configPersistence';
import { legacyVisualizerTarget, pathForStep } from '@/lib/farmPaths';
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

vi.mock('@/components/farm/MiddlePanel', () => ({ MiddlePanel: () => <div data-testid="viewer" /> }));

const farmPages = (
  <>
    <Route index element={<FarmHome />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path="sheds/site" element={<FarmStep fixedStep="site" />} />
    <Route path="design" element={<FarmDesign />} />
    <Route path=":param" element={<FarmSection />} />
  </>
);

/** The farm's route tree as App.tsx has it, under /farm (signed in) and /demo (the sample farm). */
function renderFarm(path = '/farm') {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              {farmPages}
            </Route>
            <Route path="/demo" element={<FarmLayout demo />}>
              {farmPages}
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
  it('maps every step under the demo base too', () => {
    expect(pathForStep('cost', '/demo')).toBe('/demo/money/cost');
    expect(pathForStep('site', '/demo')).toBe('/demo/sheds/site');
    expect(pathForStep('design', '/demo')).toBe('/demo/design');
  });

  it('sends an old /visualizer address to the same place on /farm, keeping a share link', () => {
    expect(legacyVisualizerTarget('')).toBe('/farm');
    expect(legacyVisualizerTarget('?step=cost')).toBe('/farm/money/cost');
    expect(legacyVisualizerTarget('?step=design&setup=abc')).toBe('/farm/design?setup=abc');
    expect(legacyVisualizerTarget('?setup=abc')).toBe('/farm?setup=abc');
    expect(legacyVisualizerTarget('?step=nonsense&setup=abc')).toBe('/farm?setup=abc');
  });

  it('keeps a demo visitor under /demo on every link of the farm home and a section', async () => {
    renderFarm('/demo');
    const water = await screen.findByRole('link', { name: /Water/ }, { timeout: 3000 });
    expect(water).toHaveAttribute('href', '/demo/water');
    expect(screen.getByRole('link', { name: 'Nagpur, Maharashtra' })).toHaveAttribute('href', '/demo');
    fireEvent.click(screen.getByRole('link', { name: /Money/ }));
    const more = await screen.findByRole('region', { name: 'More for this section' });
    for (const link of within(more).getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/demo\/money\//);
  });

  it('sends an old ?step= address on the farm home to that screen', async () => {
    renderFarm('/demo?step=cost');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
  });
  it('says in the header when the figures are up to date', async () => {
    saveDraft(PUNE);
    renderFarm('/farm');
    await waitFor(() => expect(screen.getByTestId('calc-status')).toHaveTextContent('Up to date'), { timeout: 3000 });
  });

  it('lets the designer fill the screen and keeps the sections in a reading column', async () => {
    saveDraft(PUNE);
    const { unmount } = renderFarm('/farm/design');
    expect(await screen.findByRole('main')).not.toHaveClass('max-w-5xl');
    unmount();
    renderFarm('/farm');
    expect(await screen.findByRole('main')).toHaveClass('max-w-5xl');
  });
});
