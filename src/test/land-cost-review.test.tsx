import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
// First: it mocks the calculation service before anything else loads it.
import { calc, middle, renderFarm } from './helpers/renderFarm';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LandCompare } from '@/components/farm/LandCompare';
import { LandLoan } from '@/components/farm/LandLoan';
import { PriceSensitivity } from '@/components/farm/PriceSensitivity';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { YearPlan } from '@/components/farm/YearPlan';
import { I18nProvider, translate } from '@/context/I18nContext';
import { SHARE_PARAM, decodeShareParam, saveDraft, loadDraft } from '@/lib/configPersistence';
import { farmFinancials, farmTotals } from '@/lib/farmTotals';
import { formatINR, formatINRCompact, formatNumber } from '@/lib/format';
import { clearGuestFarm } from '@/lib/guestFarm';
import { saveOpenFarm } from '@/lib/openFarm';
import { landLoan } from '@/lib/landCost';
import { computeLoanPlan, poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { birdsOnFarm } from '@/lib/shedGroups';
import { buildYearPlan } from '@/lib/yearPlan';
import { listConfigurations, type SavedConfiguration } from '@/services/configuration.service';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { LandPart } from '@/types/land';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', async (original) => ({ ...(await original<typeof import('sonner')>()), toast }));
vi.mock('@/services/configuration.service', async (original) => ({ ...(await original<typeof import('@/services/configuration.service')>()), listConfigurations: vi.fn() }));

const ACRE = 4046.86;
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const farm = (land: FarmConfig['land'], more: Partial<FarmConfig> = {}): FarmConfig => normalizeFarmConfig({ ...SAMPLE_CONFIG, ...more, land });
const LEASE: LandPart = { kind: 'lease', areaSqm: ACRE, leaseYears: 12 };
const BUY: LandPart = { kind: 'buy', areaSqm: ACRE, priceInr: 1500000 };
const LOAN = { loanSharePct: 80, interestPct: 10, tenureYears: 8, moratoriumMonths: 0, frequency: 'half-yearly' } as const;
const SECOND = { others: [{ ...SAMPLE_CONFIG, id: 'h2', prices: {} } as never] };

const width = (px: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, value: px });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  clearGuestFarm();
  width(1024);
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

const alone = (node: React.ReactNode) => render(<I18nProvider>{node}</I18nProvider>);
const open = async (step: string, config: FarmConfig) => {
  saveDraft(config);
  renderFarm(step === 'pay' ? '/farm/pay' : `/farm/money/${step}`);
  await screen.findByTestId(step === 'pay' ? 'land-missing' : 'in-short', {}, { timeout: 5000 });
  if (step === 'cost') await screen.findByTestId('land-money');
};
const enter = (input: HTMLElement, value: string) => {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const byId = (id: string) => document.getElementById(id) as HTMLInputElement;
const piece = (n: number) => screen.getByTestId(`land-piece-${n}`);

describe('the weakest year of both loans', () => {
  it('tells the money due before the first sales, and judges a good farm by the years that earn', () => {
    const layer = farm(undefined, { birdType: 'layer-cage', housingSystem: 'open-sided', feedingSystem: 'trough' });
    const { returns } = sampleResult(layer);
    alone(<LandLoan parts={[{ ...BUY, loan: LOAN }]} returns={{ ...returns, annualRevenue: returns.annualOperatingCost + 9e7 }} shedTerms={poultryLoanTerms('layer-cage')} />);
    const both = screen.getByTestId('both-loans');
    expect(both).not.toHaveTextContent(en('land.cost.loan.bothShort'));
    // The land loan's first two half-yearly payments, and the interest of the sheds' loan before its instalments.
    const shed = computeLoanPlan(returns.capitalCost, returns.subsidyAmount, returns, poultryLoanTerms('layer-cage'));
    const due = shed.years[0].debtService + landLoan({ ...BUY, loan: LOAN })!.years[0].debtService;
    expect(shed.years[0].farmCash).toBe(0);
    expect(due).toBeGreaterThan(0);
    expect(both).toHaveTextContent(en('land.cost.loan.beforeSales', { money: formatINR(due) }));
  });

  it('still says a farm that earns too little does not pay both, with or without a year before sales', () => {
    for (const birdType of ['layer-cage', 'broiler'] as const) {
      const { returns } = sampleResult(farm(undefined, birdType === 'broiler' ? {} : { birdType, housingSystem: 'open-sided', feedingSystem: 'trough' }));
      for (const more of [1000, 0, -5000]) {
        const { unmount } = alone(<LandLoan parts={[{ ...BUY, loan: LOAN }]} returns={{ ...returns, annualRevenue: returns.annualOperatingCost + more }} shedTerms={poultryLoanTerms(birdType)} />);
        expect(screen.getByTestId('both-loans')).toHaveTextContent(en('land.cost.loan.bothShort'));
        unmount();
      }
    }
  });

  it('works out no loan whose terms are not whole, and says why', () => {
    const { returns } = sampleResult(SAMPLE_CONFIG);
    alone(<LandLoan parts={[{ ...BUY, loan: { ...LOAN, tenureYears: 7.5 } }]} returns={returns} shedTerms={poultryLoanTerms('broiler')} />);
    expect(screen.getByTestId('land-loan')).toHaveTextContent(en('land.cost.loanWholeYears'));
    expect(screen.getByTestId('land-loan')).not.toHaveTextContent(en('land.cost.loan.instalment'));
    expect(screen.queryByTestId('both-loans')).toBeNull();
  });

  it('gives no sum of both loans while one land loan cannot be worked out', () => {
    const { returns } = sampleResult(SAMPLE_CONFIG);
    const second = { kind: 'buy', areaSqm: ACRE, loan: LOAN } as LandPart;
    const { unmount } = alone(<LandLoan parts={[{ ...BUY, loan: LOAN }, second]} returns={returns} shedTerms={poultryLoanTerms('broiler')} />);
    expect(screen.getByTestId('land-loan')).toHaveTextContent(en('land.cost.loan.needsPrice', { n: 2 }));
    expect(screen.getByTestId('both-loans')).toHaveTextContent(en('land.cost.loan.bothNeeds'));
    expect(screen.getByTestId('both-loans')).not.toHaveTextContent('₹');
    expect(screen.getByTestId('both-loans')).not.toHaveTextContent('times the two loans');
    unmount();
    // Bought without a loan, or with a share of 0, owes no bank anything: the sum stands.
    alone(<LandLoan parts={[{ ...BUY, loan: LOAN }, { kind: 'buy', areaSqm: ACRE }]} returns={returns} shedTerms={poultryLoanTerms('broiler')} />);
    expect(screen.getByTestId('both-loans')).toHaveTextContent('₹');
  });

  it('takes a price of 0 as a price', () => {
    const { returns } = sampleResult(SAMPLE_CONFIG);
    alone(<LandLoan parts={[{ ...BUY, priceInr: 0, loan: LOAN }]} returns={returns} shedTerms={poultryLoanTerms('broiler')} />);
    expect(screen.getByTestId('land-loan')).toHaveTextContent(en('land.cost.loan.cash', { n: 1, money: formatINR(0) }));
    expect(screen.getByTestId('land-loan')).not.toHaveTextContent(en('land.cost.loan.needsPrice', { n: 1 }));
  });

  it('starts with no rent when one of the leases has none, and takes a rent of 0 as a rent', () => {
    const { unmount } = alone(<LandCompare parts={[{ ...LEASE, rentInrPerYear: 40000 }, { ...LEASE, areaSqm: 2 * ACRE }]} missingSqm={0} unit="acres" />);
    expect(byId('compare-rent')).toHaveValue('');
    unmount();
    alone(<LandCompare parts={[{ ...LEASE, rentInrPerYear: 0 }]} missingSqm={0} unit="acres" />);
    expect(byId('compare-rent')).toHaveValue('0');
    enter(byId('compare-years'), '10');
    expect(screen.getByTestId('land-compare')).not.toHaveTextContent(en('land.cost.needRent'));
  });

  it('compares a price of 0 too', () => {
    alone(<LandCompare parts={[{ ...LEASE, rentInrPerYear: 100 }]} missingSqm={0} unit="acres" />);
    enter(byId('compare-years'), '10');
    enter(byId('compare-price'), '0');
    expect(screen.getByTestId('land-compare')).not.toHaveTextContent(en('land.cost.needPrice'));
  });
});

describe('a lease and the shed loan', () => {
  it('warns that the lease ends first only when there is a loan', async () => {
    const short = farm({ areaSqm: 3 * ACRE, parts: [{ ...LEASE, leaseYears: 3, rentInrPerYear: 40000 }] });
    const said = /shed loan is/;
    for (const loanSharePct of [70, 0]) {
      window.localStorage.clear();
      window.localStorage.setItem('farm.locale', 'en');
      saveDraft(short);
      saveOpenFarm({ id: 'here', owner: 'u1', onServer: true, updatedAt: 'v1', dirty: false, name: 'Here', config: short, assumptions: {}, loanTerms: { ...poultryLoanTerms('broiler'), loanSharePct } });
      const { unmount } = renderFarm('/farm/money/cost', { signedIn: true });
      const section = await screen.findByTestId('land-money', {}, { timeout: 5000 });
      if (loanSharePct) expect(section).toHaveTextContent(said);
      else expect(section).not.toHaveTextContent(said);
      unmount();
    }
  });
});

describe('sales on Pay', () => {
  it('are what the birds bring, without the crops', async () => {
    const config = farm({ areaSqm: 5 * ACRE, reservedSqm: ACRE, uses: [{ kind: 'crop', areaSqm: ACRE, crop: 'maize', profitInrPerYear: 400000 }], parts: [LEASE] });
    await open('pay', config);
    const tile = await screen.findByRole('link', { name: new RegExp(en('pay.earnQuestion').replace('?', '\\?')) });
    const year = farmTotals(sampleResult(config)).returns;
    expect(tile).toHaveTextContent(formatINRCompact(year.annualRevenue - 400000));
  });
});

describe('sheds that do not fit', () => {
  it('says the shape is the trouble and offers no land, when the area is enough', async () => {
    await open('cost', farm({ areaSqm: 3600, lengthM: 300, widthM: 12 }, { length: 40, width: 8 }));
    const section = screen.getByTestId('land-money');
    expect(section).toHaveTextContent(en('land.cost.shortShape'));
    expect(section).not.toHaveTextContent('more land is needed');
    expect(screen.queryByTestId('way-lease')).toBeNull();
    expect(screen.queryByTestId('way-buy')).toBeNull();
  });

  it('never makes the flock larger', async () => {
    const config = farm({ areaSqm: 600 }, { length: 20, width: 5, shedCount: 1 });
    const have = birdsOnFarm(config);
    await open('cost', config);
    const way = await screen.findByTestId('way-fewer');
    expect(way).toHaveTextContent(/\d birds fit here in a shed of another size, a few fewer than now\./);
    expect(way).not.toHaveTextContent(en('land.cost.wayFewer'));
    fireEvent.click(within(way).getByRole('button', { name: en('land.cost.work') }));
    fireEvent.click(await within(way).findByRole('button', { name: en('land.cost.takeFewer') }));
    await waitFor(() => expect(loadDraft()?.length).not.toBe(20));
    expect(birdsOnFarm(loadDraft()!)).toBeLessThanOrEqual(have);
    expect(birdsOnFarm(loadDraft()!)).toBeGreaterThan(have * 0.95);
  });
});

describe('the pieces', () => {
  const two = () => farm({ areaSqm: 5 * ACRE, parts: [BUY, { ...LEASE, rentInrPerYear: 5 }] });
  const halfLoan = () => {
    fireEvent.click(within(piece(1)).getByRole('radio', { name: en('land.cost.withLoan') }));
    enter(byId('land-piece-1-loanSharePct'), '80');
  };

  it('keeps a half-filled loan through a change of unit and the removal of another piece', async () => {
    await open('cost', two());
    halfLoan();
    fireEvent.click(within(screen.getByTestId('land-money')).getByRole('radio', { name: en('start.land.hectares') }));
    expect(byId('land-piece-1-loanSharePct').value).toBe('80');
    fireEvent.click(within(piece(2)).getByRole('button', { name: en('land.cost.removePiece', { n: 2 }) }));
    fireEvent.click(within(piece(2)).getByRole('button', { name: en('land.cost.groundKeep') }));
    await waitFor(() => expect(screen.queryByTestId('land-piece-2')).toBeNull());
    expect(byId('land-piece-1-loanSharePct').value).toBe('80');
  });

  it('does not move a half-filled loan to another piece', async () => {
    await open('cost', farm({ areaSqm: 5 * ACRE, parts: [BUY, { ...BUY, priceInr: 900000 }] }));
    halfLoan();
    fireEvent.click(within(piece(1)).getByRole('button', { name: en('land.cost.removePiece', { n: 1 }) }));
    fireEvent.click(within(piece(1)).getByRole('button', { name: en('land.cost.groundKeep') }));
    await waitFor(() => expect(screen.queryByTestId('land-piece-2')).toBeNull());
    expect(byId('land-piece-1-loanSharePct')).toBeNull();
  });

  it('asks for the area when 0 is typed', async () => {
    await open('cost', two());
    enter(byId('land-piece-1-area'), '0');
    expect(within(piece(1)).getByRole('alert')).toHaveTextContent(en('land.cost.giveArea'));
  });

  it('refuses loan terms that are not worked out, with words, and changes nothing', async () => {
    await open('cost', farm({ areaSqm: 5 * ACRE, parts: [{ ...BUY, loan: { ...LOAN, tenureYears: 2 } }] }));
    const stored = () => (loadDraft()!.land!.parts![0] as Extract<LandPart, { kind: 'buy' }>).loan!;
    enter(byId('land-piece-1-tenureYears'), '7.5');
    expect(piece(1)).toHaveTextContent(en('land.cost.loanWholeYears'));
    enter(byId('land-piece-1-moratoriumMonths'), '36');
    expect(piece(1)).toHaveTextContent(en('land.cost.loanHolidayLong', { years: en('land.cost.years.many', { n: 2 }), months: 18 }));
    enter(byId('land-piece-1-moratoriumMonths'), '3');
    expect(piece(1)).toHaveTextContent(en('land.cost.loanHolidayStep', { n: 6, twice: 12 }));
    expect(stored()).toMatchObject({ tenureYears: 2, moratoriumMonths: 0 });
    fireEvent.click(within(piece(1)).getByRole('radio', { name: en('loan.freq.monthly') }));
    enter(byId('land-piece-1-moratoriumMonths'), '3');
    await waitFor(() => expect(stored()).toMatchObject({ moratoriumMonths: 3, frequency: 'monthly' }));
    fireEvent.click(within(piece(1)).getByRole('radio', { name: en('loan.freq.half-yearly') }));
    expect(piece(1)).toHaveTextContent(en('land.cost.loanHolidayStep', { n: 6, twice: 12 }));
    expect(stored().frequency).toBe('monthly');
  });

  it('lets two bad old terms be put right one after the other, and works nothing out till then', async () => {
    const bad = { ...LOAN, tenureYears: 7.5, moratoriumMonths: 3 };
    await open('cost', farm({ areaSqm: 5 * ACRE, parts: [{ ...BUY, loan: bad }] }));
    const stored = () => (loadDraft()!.land!.parts![0] as Extract<LandPart, { kind: 'buy' }>).loan!;
    expect(piece(1)).toHaveTextContent(en('land.cost.loanWholeYears'));
    enter(byId('land-piece-1-tenureYears'), '8');
    await waitFor(() => expect(stored().tenureYears).toBe(8));
    expect(piece(1)).toHaveTextContent(en('land.cost.loanHolidayStep', { n: 6, twice: 12 }));
    enter(byId('land-piece-1-moratoriumMonths'), '6');
    await waitFor(() => expect(stored().moratoriumMonths).toBe(6));
    expect(within(piece(1)).queryByRole('alert')).toBeNull();
  });

  it('says once on Cost, with several houses, that a rent is not given', async () => {
    await open('cost', farm({ areaSqm: 5 * ACRE, parts: [LEASE] }, SECOND));
    await screen.findByTestId('land-money');
    expect(screen.getAllByTestId('land-missing')).toHaveLength(1);
  });
});

describe('money of the year elsewhere', () => {
  it('pays back with the land and the dearer first feed together', () => {
    const result = sampleResult(SAMPLE_CONFIG);
    const returns = { ...farmFinancials(result), annualProfit: 500000, netInvestment: 1000000, feedKgPerYear: 1000 };
    const assumptions = result.assumptions;
    const base = assumptions.feedInrPerKg;
    alone(<PriceSensitivity returns={returns} resultAssumptions={assumptions} assumptions={assumptions} onAssumptionsChange={() => {}} firstBatchFeedCost={base * 100000} landPriceInr={2000000} />);
    fireEvent.click(screen.getByRole('button', { name: en('price.leverFeed') }));
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    const profit = 500000 - 0.5 * 1000;
    const years = formatNumber((1000000 + 0.5 * 100000 + 2000000) / profit);
    expect(screen.getByTestId('price-sensitivity')).toHaveTextContent(en('land.cost.paybackWithLand', { years: en('land.cost.years.many', { n: years }) }));
  });

  it('never shows money in below nothing when manure is kept', () => {
    const result = sampleResult(SAMPLE_CONFIG);
    alone(<YearPlan calendar={result.calendar} returns={result.returns} birdType="broiler" land={{ rentInrPerYear: 0, cropProfitInrPerYear: 0, manureKeptInrPerYear: 90000, priceInr: 0, paybackYearsWithLand: null }} />);
    for (const month of screen.getAllByTestId('year-plan-month')) expect(month.lastElementChild!.textContent).not.toMatch(/-₹|₹-/);
  });

  it('takes the kept manure as a share of a year of sales', () => {
    const result = sampleResult(SAMPLE_CONFIG);
    const kept = result.returns.annualRevenue / 2;
    alone(<YearPlan calendar={result.calendar} returns={{ ...result.returns, annualRevenue: result.returns.annualRevenue - kept }} birdType="broiler" land={{ rentInrPerYear: 0, cropProfitInrPerYear: 0, manureKeptInrPerYear: kept, priceInr: 0, paybackYearsWithLand: null }} />);
    const sold = buildYearPlan(result.calendar, result.returns, 'broiler').find((month) => month.cashIn > 0)!;
    expect(screen.getAllByTestId('year-plan-month')[sold.index]).toHaveTextContent(en('yearPlan.inOut', { cashIn: formatINRCompact(sold.cashIn / 2), cashOut: formatINRCompact(sold.cashOut) }));
  });

  it('says on each saved farm what is not counted', async () => {
    const saved = (id: string, config: FarmConfig): SavedConfiguration => ({ id, name: `Farm ${id}`, configType: 'poultry', config, description: '', updatedAt: '2026-12-01T00:00:00Z' });
    vi.mocked(listConfigurations).mockResolvedValue([saved('a', farm({ areaSqm: 3 * ACRE, parts: [LEASE] })), saved('b', farm({ areaSqm: 3 * ACRE }))]);
    render(
      <MemoryRouter>
        <I18nProvider>
          <SavedSetupsDialog open onOpenChange={() => {}} token="t" currentConfig={farm(undefined)} currentLoan={poultryLoanTerms('broiler')} financeAssumptions={defaultPoultryAssumptions('broiler')} />
        </I18nProvider>
      </MemoryRouter>
    );
    for (const box of await screen.findAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: /compare/i }));
    const head = await screen.findByRole('columnheader', { name: /Farm a/ });
    expect(head).toHaveTextContent(en('land.cost.missing.rentOne'));
    expect(screen.getByRole('columnheader', { name: /Farm b/ })).not.toHaveTextContent(en('land.cost.missing.rentOne'));
  });
});

describe('sharing from a phone', () => {
  const press = async (config: FarmConfig) => {
    const sheet = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: sheet });
    width(360);
    saveDraft(config);
    renderFarm('/farm');
    const button = await screen.findByRole('button', { name: en('app.share') });
    await waitFor(() => expect(button).toBeEnabled());
    await act(async () => void fireEvent.click(button));
    return sheet;
  };

  it('tells what the link holds before the share sheet, which opens from the tap', async () => {
    const sheet = await press(farm({ areaSqm: 3 * ACRE, parts: [{ ...LEASE, rentInrPerYear: 100 }] }));
    expect(sheet).not.toHaveBeenCalled();
    const [, options] = toast.mock.calls.find(([message]) => message === en('app.shareHint'))!;
    expect(options.action.label).toBe(en('app.share'));
    expect(options.actionButtonStyle.minHeight).toBeGreaterThanOrEqual(44);
    options.action.onClick();
    // Called at once, inside the tap: nothing is awaited first.
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(sheet.mock.calls[0][0].url).toContain('/farm?');
  });

  it.each([
    ['a land area', farm({ areaSqm: 3 * ACRE })],
    ['a named house', farm(undefined, { name: 'Ramu' })],
  ])('tells first when the farm has %s', async (_, config) => {
    const sheet = await press(config);
    expect(sheet).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(en('app.shareHint'), expect.objectContaining({ id: 'share-hint' }));
  });

  it('makes the link at the tap, from the farm as it is then', async () => {
    const sheet = await press(farm({ areaSqm: 3 * ACRE }));
    const [, options] = toast.mock.calls.find(([message]) => message === en('app.shareHint'))!;
    await act(async () => middle.edit!({ length: 44 }));
    options.action.onClick();
    const url = new URL(sheet.mock.calls[0][0].url);
    expect(decodeShareParam(url.searchParams.get(SHARE_PARAM))?.length).toBe(44);
  });

  it('opens the sheet straight away for a farm with nothing of its own', async () => {
    const sheet = await press(farm(undefined));
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalledWith(en('app.shareHint'), expect.anything());
  });
});
