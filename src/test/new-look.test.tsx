import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Preview from '@/app/Preview';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import { formatINR } from '@/lib/format';
import { PART_ORDER } from '@/lib/sceneEdit';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
// jsdom has no WebGL; every setting has to work without the model.
vi.mock('@/app/screens/farm/Farm3D', () => ({ default: () => <div data-testid="viewer" /> }));
vi.mock('@/app/screens/home/HomeFarm3D', () => ({ default: () => <div data-testid="home-viewer" /> }));

const calc = vi.mocked(calculationService.calculateFarm);

function renderPreview(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient()}><I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/new/*" element={<Preview />} />
          </Routes>
        </AuthProvider>
      </I18nProvider></QueryClientProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  calc.mockReset();
  calc.mockImplementation(async (config) => sampleResult(config));
});

describe('the new look at /new', () => {
  it('asks for a bird, then how the hens are kept, before going on to the farm', async () => {
    renderPreview('/new/start');
    const next = await screen.findByRole('button', { name: 'Next' });
    fireEvent.click(next);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Eggs/ }));
    fireEvent.click(next);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'In cages' }));
    fireEvent.click(next);

    expect(await screen.findByRole('group', { name: /part/i })).toBeInTheDocument();
    await waitFor(() => expect(calc.mock.lastCall?.[0].birdType).toBe('layer-cage'));
  });

  it('opens one part at a time from the list, and a pick there changes the farm', async () => {
    renderPreview('/new/farm');
    const parts = await screen.findByRole('group', { name: /part/i });
    expect(within(parts).getAllByRole('button')).toHaveLength(PART_ORDER.length);
    expect(screen.queryByTestId('part-panel')).toBeNull();

    fireEvent.click(within(parts).getByRole('button', { name: 'Roof' }));
    fireEvent.click(within(screen.getByTestId('part-panel')).getByRole('radio', { name: 'Monitor' }));
    await waitFor(() => expect(calc.mock.lastCall?.[0].roofType).toBe('monitor'));

    fireEvent.click(within(parts).getByRole('button', { name: 'Size' }));
    expect(screen.getAllByTestId('part-panel')).toHaveLength(1);
    expect(screen.getByLabelText(/^Length/)).toBeInTheDocument();
  });

  it('answers "Will it pay?" with the calculator\'s own yearly figure', async () => {
    renderPreview('/new/farm/pay');
    const heading = await screen.findByRole('heading', { level: 1, name: /a year at these prices/ });
    const sent = calc.mock.lastCall?.[0];
    const profit = sampleResult(sent).returns.annualProfit;
    expect(heading).toHaveTextContent(formatINR(Math.abs(profit)));
    expect(heading).toHaveTextContent(profit < 0 ? 'loses' : /earns|makes/);
  });

  it('says so and offers a retry when the figures cannot be worked out', async () => {
    calc.mockRejectedValue(new Error('offline'));
    renderPreview('/new/farm/pay');
    expect(await screen.findByRole('button', { name: /try again|retry/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
