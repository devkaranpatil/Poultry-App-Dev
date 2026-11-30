import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartFarm from '@/pages/StartFarm';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, saveStartAnswers } from '@/lib/startAnswers';
import { planToFarmConfig } from '@/lib/planConfig';
import * as calculationService from '@/services/calculation.service';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

const ANSWERS = { ...EMPTY_ANSWERS, goal: 'meat' as const, state: 'Maharashtra', district: 'Pune', birds: '6000' };

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<p>start page</p>} />
            <Route path="/start/result" element={<StartResult />} />
            <Route path="/start/farm" element={<StartFarm />} />
            <Route path="/start/farm/:section" element={<StartFarm />} />
            <Route path="/visualizer" element={<p>workspace</p>} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  plan.mockReset();
  window.localStorage.clear();
  saveStartAnswers(ANSWERS);
});

describe('open my farm', () => {
  it('shows seven section cards with one headline each', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
    renderAt('/start/farm');
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
    for (const name of ['Sheds & land', 'Water', 'Feed & calcium', 'Chickens & health', 'Manure & waste', 'Climate', 'Money']) {
      expect(screen.getByRole('link', { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: /Water/ })).toHaveAttribute('href', '/start/farm/water');
    expect(screen.getByRole('link', { name: /Water/ })).toHaveTextContent('2,820 L a day');
    expect(screen.getByRole('link', { name: /Sheds & land/ })).toHaveTextContent('2 sheds, 912 m²');
    expect(screen.getByRole('link', { name: /Manure/ })).toHaveTextContent('Not yet sourced');
    expect(screen.getByRole('link', { name: /Money/ })).toHaveTextContent('loss a month');
  });

  it('goes back to the questions without answers, and to the result when it is not one plan', async () => {
    window.localStorage.clear();
    const first = renderAt('/start/farm');
    expect(await screen.findByText('start page')).toBeInTheDocument();
    first.unmount();

    saveStartAnswers({ ...ANSWERS, birds: '' });
    plan.mockResolvedValue({ kind: 'examples', examples: [farmSummary()] });
    renderAt('/start/farm');
    expect(await screen.findByRole('heading', { name: 'Example farms' })).toBeInTheDocument();
  });

  it('shows the seven section cards for a backyard flock answered as a comparison', async () => {
    const backyard = farmSummary({ housingSystem: 'backyard', shedCount: 1 });
    plan.mockResolvedValue({
      kind: 'compare',
      withLoan: { kind: 'plan', plan: backyard, goal: { reached: true, limits: [] } },
      withoutLoan: { kind: 'plan', plan: backyard, goal: { reached: true, limits: [] } },
    });
    renderAt('/start/farm');
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/start/farm/'))).toHaveLength(7);
  });

  it('sends a comparison for a shed farm, and no plan, back to the result', async () => {
    plan.mockResolvedValue({
      kind: 'compare',
      withLoan: { kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } },
      withoutLoan: { kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } },
    });
    const first = renderAt('/start/farm');
    expect(await screen.findByRole('heading', { name: 'With a loan or without' })).toBeInTheDocument();
    first.unmount();

    plan.mockResolvedValue({ kind: 'none', limits: [{ code: 'unsupported-setup' }] });
    renderAt('/start/farm');
    expect(await screen.findByRole('button', { name: 'Change my answers' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your farm' })).toBeNull();
  });

  it('sends refused answers to the result, which says they need checking', async () => {
    plan.mockRejectedValue(new calculationService.RequestError('Birds must be a number', 400));
    renderAt('/start/farm');
    expect(await screen.findByText('Some of your answers need checking.')).toBeInTheDocument();
  });

  it('offers Try again for another error and recovers on retry', async () => {
    plan.mockRejectedValueOnce(new Error('network down'));
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
    renderAt('/start/farm');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
  });

  it('offers to open the farm from the suggested farm', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
    renderAt('/start/result');
    fireEvent.click(await screen.findByRole('link', { name: 'Open my farm' }));
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
  });

  it('saves to the account through the workspace hand-off, keeping the number of sheds', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
    renderAt('/start/result');
    fireEvent.click(await screen.findByRole('button', { name: 'Save to my account' }));
    const handoff = JSON.parse(window.localStorage.getItem('farm.estimateHandoff.v1') ?? '{}');
    expect(handoff.config.shedCount).toBe(2);
    expect(handoff.config.state).toBe('Maharashtra');
    // Signed out: the sign-up dialog opens instead of leaving the page.
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('maps the planner config to a workspace config', () => {
    const config = planToFarmConfig(farmSummary().config);
    expect(config).toMatchObject({ state: 'Maharashtra', district: 'Pune', birdType: 'broiler', shedCount: 2, length: 60, width: 7.6 });
  });
});
