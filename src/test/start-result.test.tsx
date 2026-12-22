import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, loadStartAnswers, saveStartAnswers, toPlanRequest } from '@/lib/startAnswers';
import { clearGuestFarm, guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import type { PlanOption, PlanRequest, PlanResponse, PlanSummary } from '@/types/plan';
import { plan as guestPlan } from './fixtures/guestPlan';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn(), bargainFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);
const bargain = vi.mocked(calculationService.bargainFarm);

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
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
  return { router, ...view };
}

const mockPlan = (data: PlanResponse) => plan.mockResolvedValue(data);
const expectedRequest = toPlanRequest(ANSWERS) as PlanRequest;
const reached = { reached: true, limits: [] };
const figures = { birds: 1000, capitalCostInr: 600000, financedCostInr: 700000, subsidyInr: 0, netInvestmentInr: 700000, annualProfitInr: -200000, paybackYears: null, breakEvenPrice: 118, product: 'meat' as const };
const options: PlanOption[] = [
  { kind: 'asked', plan: guestPlan, figures },
  { kind: 'contract', plan: guestPlan, figures: { ...figures, annualProfitInr: 90000, paybackYears: 6 } },
];
const open = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: `Open this farm: ${name}` }));
const asked = () => guestFarmFromPlan({ plan: guestPlan, goal: reached, showGoal: false, request: expectedRequest, loan: null });
const other = () => guestFarmFromPlan({ plan: guestPlan, goal: reached, showGoal: false, request: { ...expectedRequest, district: 'Nashik' }, loan: null });

beforeEach(() => {
  vi.clearAllMocks();
  plan.mockReset();
  bargain.mockReset();
  window.localStorage.clear();
  clearGuestFarm();
  saveStartAnswers(ANSWERS);
});

afterEach(() => {
  window.localStorage.clear();
  clearGuestFarm();
});

describe('suggested farm', () => {
  it('shows the farms to choose from, each with what it gives up, and writes nothing until one is opened', async () => {
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const { router } = renderResult(['/start', '/start/result'], 1);
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose your farm' })).toBeInTheDocument();
    expect(plan).toHaveBeenCalledWith(expectedRequest, expect.any(AbortSignal));
    expect(screen.getByRole('article', { name: 'What you asked for' })).toHaveTextContent(/Loss a year₹2 lakh.*below ₹118 a kg you lose money/);
    expect(screen.getByRole('article', { name: 'Safer income' })).toHaveTextContent(/Profit a year₹90,000.*A company pays you a fixed rate/);
    expect(loadGuestFarm()).toBeNull();

    await open('Safer income');
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()).toMatchObject({ requestKey: JSON.stringify(expectedRequest), edited: false });
  });

  it('replaces an unedited guest farm without asking', async () => {
    saveGuestFarm(other());
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const { router } = renderResult();
    await open('What you asked for');
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()?.requestKey).toBe(JSON.stringify(expectedRequest));
  });

  it('leads back to the farm already there, with its edits', async () => {
    saveGuestFarm({ ...asked(), edited: true, config: { ...asked().config, length: 44 } });
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const { router } = renderResult();
    fireEvent.click(await screen.findByRole('button', { name: 'Open the farm I already have' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()?.config.length).toBe(44);
  });

  it('asks before replacing an edited guest farm, and keeps it on "Keep my farm"', async () => {
    saveGuestFarm({ ...other(), edited: true });
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const { router } = renderResult();
    await open('What you asked for');
    expect(await screen.findByRole('alertdialog', { name: 'Replace your current farm?' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/start/result');
    fireEvent.click(screen.getByRole('button', { name: 'Keep my farm' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(JSON.parse(loadGuestFarm()!.requestKey).district).toBe('Nashik');
  });

  it('replaces the edited guest farm on "Replace"', async () => {
    saveGuestFarm({ ...other(), edited: true });
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const { router } = renderResult();
    await open('What you asked for');
    fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()).toMatchObject({ edited: false, requestKey: JSON.stringify(expectedRequest) });
  });

  it('changes the farm being talked about only when the farmer takes the offer, and undoes it', async () => {
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const config = normalizeFarmConfig({ ...guestPlan.config, length: 20 });
    const smaller = { ...figures, birds: 640, financedCostInr: 450000, annualProfitInr: -120000 };
    bargain.mockResolvedValue({
      kind: 'answer',
      note: null,
      now: figures,
      proposals: [{ kind: 'smaller', changes: [], config, assumptions: defaultPoultryAssumptions('broiler'), figures: smaller, land: null }],
    });
    const { router } = renderResult();
    const card = await screen.findByRole('article', { name: 'What you asked for' });
    const box = screen.getByRole('textbox', { name: 'What should change?' });
    fireEvent.change(box, { target: { value: 'fewer birds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const take = await screen.findByRole('button', { name: 'Use this: Fewer birds' });
    expect(bargain).toHaveBeenCalledWith('fewer birds', expect.objectContaining({ assumptions: {} }), expect.any(AbortSignal));
    expect(card).toHaveTextContent('1,000');

    fireEvent.click(take);
    expect(card).toHaveTextContent('640');
    expect(card).toHaveTextContent('Changed the way you asked');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(card).toHaveTextContent('1,000');

    fireEvent.click(screen.getByRole('button', { name: 'Use this: Fewer birds' }));
    await open('What you asked for');
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(loadGuestFarm()).toMatchObject({ edited: true, config: { length: 20 }, welcome: { birds: 640 } });
  });

  it('says so when the assistant cannot read a wish or the figures do not arrive', async () => {
    mockPlan({ kind: 'plan', plan: guestPlan, goal: reached, options });
    bargain.mockResolvedValueOnce({ kind: 'unclear' }).mockRejectedValueOnce(new Error('network'));
    renderResult();
    const box = await screen.findByRole('textbox', { name: 'What should change?' });
    const send = (value: string) => {
      fireEvent.change(box, { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    };
    send('hello');
    expect(await screen.findByText(/I did not understand what to change/)).toBeInTheDocument();
    send('fewer birds');
    expect(await screen.findByText(/I could not work that out/)).toBeInTheDocument();
  });

  it('still shows the two-plan comparison on its own screen, and writes no guest farm', async () => {
    mockPlan({ kind: 'compare', withLoan: { kind: 'plan', plan: summary(), goal: reached, options }, withoutLoan: { kind: 'none', limits: [{ code: 'unsupported-setup' }] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'With a loan or without' })).toBeInTheDocument();
    expect(loadGuestFarm()).toBeNull();
  });

  it('keeps the answers and offers a retry when the planner fails', async () => {
    plan.mockRejectedValueOnce(new Error('network'));
    plan.mockResolvedValueOnce({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const { router } = renderResult();
    expect(await screen.findByText('Could not work this out, try again.')).toBeInTheDocument();
    expect(loadStartAnswers()).toEqual(ANSWERS);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await open('What you asked for');
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
    expect(plan).toHaveBeenCalledTimes(2);
  });

  it('lets the farmer pick an example farm', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '' });
    plan.mockResolvedValueOnce({ kind: 'examples', examples: [summary({ birds: 1000 }), summary({ birds: 5000 }), summary({ birds: 10000 })] });
    plan.mockResolvedValueOnce({ kind: 'plan', plan: guestPlan, goal: reached, options });
    const { router } = renderResult();
    expect(await screen.findByRole('heading', { name: 'Example farms' })).toBeInTheDocument();
    const picks = screen.getAllByRole('button', { name: 'Show this farm' });
    expect(picks).toHaveLength(3);
    fireEvent.click(picks[1]);
    await waitFor(() => expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ birds: 5000 }), expect.any(AbortSignal)));
    expect(loadStartAnswers()?.birds).toBe('5000');
    expect(loadStartAnswers()?.birdsFromExample).toBe(true);
    await open('What you asked for');
    await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
  });

  it('shows with and without a loan side by side when the loan answer is "Not sure"', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '', budget: '500000', loan: 'unsure' });
    const withLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 2000, ownMoneyInr: 300000 }), goal: reached, options };
    const withoutLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 400, ownMoneyInr: 480000 }), goal: reached, options };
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
    plan.mockResolvedValueOnce({ kind: 'plan', plan: summary({ birds: 20 }), goal: { reached: false, limits: [] }, options });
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
