import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, loadStartAnswers, saveStartAnswers, toPlanRequest } from '@/lib/startAnswers';
import { clearGuestFarm, guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import * as calculationService from '@/services/calculation.service';
import type { PlanRequest, PlanResponse, PlanSummary } from '@/types/plan';
import { plan as guestPlan } from './fixtures/guestPlan';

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

function renderResult(entries: string[] = ['/start/result'], index?: number) {
  window.localStorage.setItem('farm.locale', 'en');
  const router = createMemoryRouter(
    [
      { path: '/start', element: <p>start page</p> },
      { path: '/start/result', element: <StartResult /> },
      { path: '/start/farm', element: <p>guest farm</p> },
    ],
    { initialEntries: entries, initialIndex: index ?? entries.length - 1 }
  );
  const view = render(
    <I18nProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </I18nProvider>
  );
  return { router, ...view };
}

const mockPlan = (data: PlanResponse) => plan.mockResolvedValue(data);
const expectedRequest = toPlanRequest(ANSWERS) as PlanRequest;
const reached = { reached: true, limits: [] };
const asked = () => guestFarmFromPlan({ plan: guestPlan, goal: reached, showGoal: false, request: expectedRequest, loan: null });
const other = () => guestFarmFromPlan({ plan: guestPlan, goal: reached, showGoal: false, request: { ...expectedRequest, district: 'Nashik' }, loan: null });

beforeEach(() => {
  vi.clearAllMocks();
  plan.mockReset();
  window.localStorage.clear();
  clearGuestFarm();
  saveStartAnswers(ANSWERS);
});

afterEach(() => {
  window.localStorage.clear();
  clearGuestFarm();
});

describe('suggested farm', () => {
  it('turns a single suggested farm into the guest farm and replaces itself with /start/farm', async () => {
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached });
    const { router } = renderResult(['/start', '/start/result'], 1);
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(plan).toHaveBeenCalledWith(expectedRequest, expect.any(AbortSignal));
    expect(loadGuestFarm()?.requestKey).toBe(JSON.stringify(expectedRequest));
    // Back from the farm goes to the questions, not to a page that bounces forward.
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/start');
  });

  it('shows only the loading skeleton, never the single-plan cards, once the planner has answered with a single farm', async () => {
    // An edited guest farm keeps the page on screen behind the replace prompt, so the body can be looked at after the answer.
    saveGuestFarm({ ...other(), edited: true });
    let resolve!: (data: PlanResponse) => void;
    plan.mockReturnValue(new Promise<PlanResponse>((r) => (resolve = r)));
    const { router } = renderResult();
    await waitFor(() => expect(plan).toHaveBeenCalled());
    expect(screen.queryByTestId('result-sheds')).toBeNull();
    await act(async () => resolve({ kind: 'plan', plan: guestPlan, goal: reached }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/start/result');
    expect(screen.queryByTestId('result-sheds')).toBeNull();
    expect(screen.queryByTestId('result-birds')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('silently replaces an unedited guest farm from other answers', async () => {
    saveGuestFarm(other());
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached });
    const { router } = renderResult();
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()?.requestKey).toBe(JSON.stringify(expectedRequest));
  });

  it('opens the same guest farm again for the same answers, keeping the edits', async () => {
    saveGuestFarm({ ...asked(), edited: true, config: { ...asked().config, length: 44 } });
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached });
    const { router } = renderResult();
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()?.config.length).toBe(44);
  });

  it('asks before replacing an edited guest farm, and keeps it on "Keep my farm"', async () => {
    saveGuestFarm({ ...other(), edited: true });
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached });
    const { router } = renderResult();
    expect(await screen.findByRole('alertdialog', { name: 'Replace your current farm?' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/start/result');
    fireEvent.click(screen.getByRole('button', { name: 'Keep my farm' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(JSON.parse(loadGuestFarm()!.requestKey).district).toBe('Nashik');
  });

  it('replaces the edited guest farm on "Replace"', async () => {
    saveGuestFarm({ ...other(), edited: true });
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached });
    const { router } = renderResult();
    fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()).toMatchObject({ edited: false, requestKey: JSON.stringify(expectedRequest) });
  });

  it('still shows the two-plan comparison on its own screen, and writes no guest farm', async () => {
    mockPlan({ kind: 'compare', withLoan: { kind: 'plan', plan: summary(), goal: reached }, withoutLoan: { kind: 'none', limits: [{ code: 'unsupported-setup' }] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'With a loan or without' })).toBeInTheDocument();
    expect(loadGuestFarm()).toBeNull();
  });

  it('keeps the answers and offers a retry when the planner fails', async () => {
    plan.mockRejectedValueOnce(new Error('network'));
    plan.mockResolvedValueOnce({ kind: 'plan', plan: guestPlan, goal: reached });
    const { router } = renderResult();
    expect(await screen.findByText('Could not work this out, try again.')).toBeInTheDocument();
    expect(loadStartAnswers()).toEqual(ANSWERS);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(plan).toHaveBeenCalledTimes(2);
  });

  it('lets the farmer pick an example farm', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '' });
    plan.mockResolvedValueOnce({ kind: 'examples', examples: [summary({ birds: 1000 }), summary({ birds: 5000 }), summary({ birds: 10000 })] });
    plan.mockResolvedValueOnce({ kind: 'plan', plan: guestPlan, goal: reached });
    const { router } = renderResult();
    expect(await screen.findByRole('heading', { name: 'Example farms' })).toBeInTheDocument();
    const picks = screen.getAllByRole('button', { name: 'Show this farm' });
    expect(picks).toHaveLength(3);
    fireEvent.click(picks[1]);
    await waitFor(() => expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ birds: 5000 }), expect.any(AbortSignal)));
    expect(loadStartAnswers()?.birds).toBe('5000');
    expect(loadStartAnswers()?.birdsFromExample).toBe(true);
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
  });

  it('shows with and without a loan side by side when the loan answer is "Not sure"', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '', budget: '500000', loan: 'unsure' });
    const withLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 2000, ownMoneyInr: 300000 }), goal: reached };
    const withoutLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 400, ownMoneyInr: 480000 }), goal: reached };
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
