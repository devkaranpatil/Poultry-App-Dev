import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, loadStartAnswers, saveStartAnswers } from '@/lib/startAnswers';
import * as calculationService from '@/services/calculation.service';
import type { PlanResponse, PlanSummary } from '@/types/plan';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

const ANSWERS = { ...EMPTY_ANSWERS, goal: 'meat' as const, state: 'Maharashtra', district: 'Pune', birds: '1000' };

function summary(overrides: Partial<PlanSummary> = {}): PlanSummary {
  return {
    birds: 1000,
    shedCount: 2,
    shedLengthSource: 'planner-default',
    birdsPerShed: 500,
    floorAreaSqm: 456,
    shed: { length: 30, width: 7.6 },
    footprint: { lengthM: 40, widthM: 35.2, areaSqm: 1408 },
    land: null,
    ownMoneyInr: 900000,
    projectCostInr: 1200000,
    monthlyProfitInr: 15000,
    paybackYears: 4.2,
    breakEvenPrice: 98,
    batchesPerYear: 6.5,
    product: 'meat',
    cycleMonths: 2,
    consentRequired: false,
    housingSystem: 'open-sided',
    sections: [
      { id: 'climate', costs: [], totalInr: 0, quantities: { hotMonths: ['APR', 'MAY'], basis: 'district', orientation: 'east-west', orientationSource: 'dahd-biosecurity-2015' } },
    ],
    config: {},
    ...overrides,
  };
}

function renderResult() {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={['/start/result']}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<p>start page</p>} />
            <Route path="/start/result" element={<StartResult />} />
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

describe('suggested farm', () => {
  it('sends the answers and shows the sheds, birds, climate and money', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: summary(), goal: { reached: true, limits: [] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'Your suggested farm' })).toBeInTheDocument();
    expect(plan).toHaveBeenCalledWith({ birdType: 'broiler', state: 'Maharashtra', district: 'Pune', birds: 1000 }, expect.any(AbortSignal));
    expect(await screen.findByText('30 m × 7.6 m')).toBeInTheDocument();
    expect(screen.getByTestId('result-sheds')).toHaveTextContent('2');
    expect(screen.getByTestId('result-birds')).toHaveTextContent('6.5');
    expect(screen.getByTestId('result-birds')).toHaveTextContent('500');
    expect(screen.getByTestId('result-sheds')).toHaveTextContent('456');
    expect(screen.getByText('Months hot enough to stress the birds: April, May.')).toBeInTheDocument();
    expect(screen.getByText(/long side running east to west/)).toBeInTheDocument();
    expect(screen.getByText('Profit after all running costs, not sales.')).toBeInTheDocument();
    expect(screen.getByText('This farm meets everything you asked for.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Top view: 2 sheds side by side' })).toBeInTheDocument();
    expect(screen.queryByText(/State Pollution Control Board/)).toBeNull();
  });

  it('shows consent above 5,000 birds, the backyard line, state average, a loss and land fit', async () => {
    plan.mockResolvedValue({
      kind: 'plan',
      plan: summary({
        consentRequired: true,
        housingSystem: 'backyard',
        monthlyProfitInr: -4000,
        land: { availableSqm: 1000, fits: false },
        sections: [{ id: 'climate', costs: [], totalInr: 0, quantities: { hotMonths: [], basis: 'state', orientation: 'north-south', orientationSource: 'x' } }],
      }),
      goal: { reached: false, limits: [{ code: 'loss-making', breakEvenPrice: 120, product: 'meat', monthlyProfitInr: -4000 }] },
    });
    renderResult();
    expect(await screen.findByText(/State Pollution Control Board/)).toBeInTheDocument();
    expect(screen.getByText(/backyard flock this small/)).toBeInTheDocument();
    expect(screen.getByText(/State average/)).toBeInTheDocument();
    expect(screen.getByText('No month is hot enough to stress the birds.')).toBeInTheDocument();
    expect(screen.getByText(/north to south/)).toBeInTheDocument();
    expect(screen.getByText('Loss a month')).toBeInTheDocument();
    expect(screen.getByText('The farm does not fit on your land.')).toBeInTheDocument();
    expect(screen.getByText(/sell above ₹120 a kg live weight/)).toBeInTheDocument();
  });

  it('keeps the answers and offers a retry when the planner fails', async () => {
    plan.mockRejectedValueOnce(new Error('network'));
    plan.mockResolvedValueOnce({ kind: 'plan', plan: summary(), goal: { reached: true, limits: [] } });
    renderResult();
    expect(await screen.findByText('Could not work this out, try again.')).toBeInTheDocument();
    expect(loadStartAnswers()).toEqual(ANSWERS);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('30 m × 7.6 m')).toBeInTheDocument();
    expect(plan).toHaveBeenCalledTimes(2);
  });

  it('lets the farmer pick an example farm', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '' });
    plan.mockResolvedValueOnce({ kind: 'examples', examples: [summary({ birds: 1000 }), summary({ birds: 5000 }), summary({ birds: 10000 })] });
    plan.mockResolvedValueOnce({ kind: 'plan', plan: summary({ birds: 5000 }), goal: { reached: true, limits: [] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'Example farms' })).toBeInTheDocument();
    const picks = screen.getAllByRole('button', { name: 'Show this farm' });
    expect(picks).toHaveLength(3);
    fireEvent.click(picks[1]);
    await waitFor(() => expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ birds: 5000 }), expect.any(AbortSignal)));
    expect(loadStartAnswers()?.birds).toBe('5000');
    expect(loadStartAnswers()?.birdsFromExample).toBe(true);
    expect(await screen.findByTestId('result-birds')).toBeInTheDocument();
    expect(screen.queryByText('Your goal')).toBeNull();
    expect(screen.queryByText('This farm meets everything you asked for.')).toBeNull();
  });

  it('shows how often a laying flock is renewed instead of batches a year', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: summary({ product: 'eggs', cycleMonths: 17, batchesPerYear: 0.7 }), goal: { reached: true, limits: [] } });
    renderResult();
    const birds = await screen.findByTestId('result-birds');
    expect(birds).toHaveTextContent('New flock every');
    expect(birds).toHaveTextContent('17 months');
    expect(birds).not.toHaveTextContent('Batches a year');
  });

  it('shows with and without a loan side by side when the loan answer is "Not sure"', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '', budget: '500000', loan: 'unsure' });
    const withLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 2000, ownMoneyInr: 300000 }), goal: { reached: true, limits: [] } };
    const withoutLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 400, ownMoneyInr: 480000 }), goal: { reached: true, limits: [] } };
    plan.mockResolvedValueOnce({ kind: 'compare', withLoan, withoutLoan });
    plan.mockResolvedValueOnce(withLoan);
    renderResult();
    expect(await screen.findByRole('heading', { name: 'With a loan or without' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'With a bank loan' })).toHaveTextContent('2,000');
    expect(screen.getByRole('region', { name: 'Without a loan' })).toHaveTextContent('400');
    fireEvent.click(screen.getAllByRole('button', { name: 'Use this' })[0]);
    await waitFor(() => expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ loan: 'yes' }), expect.any(AbortSignal)));
  });

  it('explains why there is no plan and offers the smallest farm', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '', budget: '10000', loan: 'no' });
    plan.mockResolvedValueOnce({ kind: 'none', limits: [{ code: 'budget-below-minimum', minimumInr: 150000, minimumBirds: 20 }] });
    plan.mockResolvedValueOnce({ kind: 'plan', plan: summary({ birds: 20 }), goal: { reached: false, limits: [] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'We could not plan a farm from these answers' })).toBeInTheDocument();
    expect(screen.getByText(/The smallest farm \(20 birds\) needs about/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show the smallest farm' }));
    await waitFor(() => expect(plan).toHaveBeenCalledTimes(2));
    const second = plan.mock.calls[1][0];
    expect(second.birds).toBe(20);
    expect(second).not.toHaveProperty('budgetInr');
    expect(second).not.toHaveProperty('loan');
  });

  it('names a short budget in the goal card', async () => {
    plan.mockResolvedValue({
      kind: 'plan',
      plan: summary({ birds: 600 }),
      goal: { reached: false, limits: [{ code: 'budget-short', maxBirds: 600, neededInr: 800000, budgetInr: 500000 }] },
    });
    renderResult();
    expect(await screen.findByText(/Your money covers 600 birds/)).toBeInTheDocument();
  });

  it('sends the farmer back to the questions when there are no usable answers', async () => {
    window.localStorage.clear();
    renderResult();
    expect(await screen.findByText('start page')).toBeInTheDocument();
    expect(plan).not.toHaveBeenCalled();
  });

  it('aborts the request when the page closes', async () => {
    let signal: AbortSignal | undefined;
    plan.mockImplementation((_request, s) => {
      signal = s;
      return new Promise(() => {});
    });
    const view = renderResult();
    await waitFor(() => expect(signal).toBeDefined());
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
