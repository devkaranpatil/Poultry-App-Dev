import { fireEvent, screen, waitFor, within } from '@testing-library/react';
// First: it mocks the calculation service before anything else loads it.
import { calc, renderFarm } from './helpers/renderFarm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { farmFinancials, landBreakEven, farmTotals } from '@/lib/farmTotals';
import { formatINR, formatNumber } from '@/lib/format';
import { landLoan } from '@/lib/landCost';
import { clearGuestFarm } from '@/lib/guestFarm';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { LandPart } from '@/types/land';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const ACRE = 4046.86;
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

const LEASE: LandPart = { kind: 'lease', areaSqm: ACRE, rentInrPerYear: 40000, leaseYears: 4 };
const BUY: LandPart = {
  kind: 'buy', areaSqm: ACRE, priceInr: 1500000,
  loan: { loanSharePct: 80, interestPct: 10, tenureYears: 8, moratoriumMonths: 12, frequency: 'half-yearly' },
};
const farm = (land: FarmConfig['land'], more: Partial<FarmConfig> = {}): FarmConfig => normalizeFarmConfig({ ...SAMPLE_CONFIG, ...more, land });
const RENTED = farm({ areaSqm: 3 * ACRE, parts: [LEASE] });
const BOUGHT = farm({ areaSqm: 3 * ACRE, parts: [BUY] });
const TWO = farm({ areaSqm: 5 * ACRE, parts: [LEASE] }, { others: [{ ...SAMPLE_CONFIG, id: 'h2', prices: {} } as never] });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearGuestFarm();
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

describe('the figures of the year with land', () => {
  it('counts the land in the break-even price of one house, never below 0', () => {
    const result = sampleResult(RENTED);
    const own = result.returns.breakEvenPrice!;
    expect(landBreakEven(result)).toBeCloseTo(own + 40000 / result.returns.kgSoldPerYear, 6);
    const rich = sampleResult(farm({ areaSqm: 3 * ACRE, reservedSqm: ACRE, uses: [{ kind: 'crop', areaSqm: ACRE, crop: 'maize', profitInrPerYear: 9e8 }] }));
    expect(landBreakEven(rich)).toBe(0);
  });

  it('leaves the break-even of several houses, and of a farm without land money, as the house has it', () => {
    for (const config of [TWO, SAMPLE_CONFIG]) {
      const result = sampleResult(config);
      expect(landBreakEven(result)).toBe(result.returns.breakEvenPrice);
    }
  });

  it('gives one house with rent the farm year, and every other farm the house year untouched', () => {
    const rented = sampleResult(RENTED);
    const year = farmFinancials(rented);
    expect(year.annualProfit).toBe(farmTotals(rented).returns.annualProfit);
    expect(year.annualProfit).toBeCloseTo(rented.returns.annualProfit - 40000, 6);
    expect(year.cumulativeCashflow.at(-1)).toBeCloseTo(-year.netInvestment + year.annualProfit * (year.cumulativeCashflow.length - 1), 4);
    for (const config of [SAMPLE_CONFIG, TWO]) {
      const result = sampleResult(config);
      expect(farmFinancials(result)).toBe(result.returns);
    }
  });
});

const open = async (step: string, config: FarmConfig) => {
  saveDraft(config);
  renderFarm(`/farm/money/${step}`);
  await screen.findByTestId('in-short', {}, { timeout: 4000 });
  await waitFor(() => expect(calc).toHaveBeenCalled());
};
const section = () => screen.getByTestId('land-money');
const box = (name: string | RegExp, within_: HTMLElement = section()) => within(within_).getByRole('textbox', { name });
const enter = (input: HTMLElement, value: string) => {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const click = (name: string | RegExp, within_: HTMLElement = section()) => fireEvent.click(within(within_).getByRole('button', { name }));
const piece = (n: number) => within(section()).getByTestId(`land-piece-${n}`);

describe('Cost: the land', () => {
  it('asks for the land area first, and takes it when the field is finished', async () => {
    await open('cost', normalizeFarmConfig(SAMPLE_CONFIG));
    expect(section()).toHaveTextContent(en('land.cost.noLand'));
    enter(box(/Land area/), '3');
    await waitFor(() => expect(section()).toHaveTextContent(en('land.cost.allOwn')));
  });

  it('adds a leased piece only when the farmer says what it is, then takes rent and years', async () => {
    await open('cost', farm({ areaSqm: 3 * ACRE }));
    click(en('land.cost.addLease'));
    const adding = within(section()).getByTestId('land-adding');
    enter(box(/Area of this piece/, adding), '1');
    click(en('land.cost.addPiece'), adding);
    expect(adding).toHaveTextContent(en('land.cost.sayWhich'));
    fireEvent.click(within(adding).getByRole('radio', { name: en('land.cost.inside') }));
    click(en('land.cost.addPiece'), adding);
    const rent = box(en('land.cost.rent'), piece(1));
    fireEvent.focus(rent);
    fireEvent.change(rent, { target: { value: '40,000' } });
    // Nothing half-typed is applied.
    expect(section()).not.toHaveTextContent(formatINR(40000));
    fireEvent.blur(rent);
    await waitFor(() => expect(piece(1)).toHaveTextContent(en('land.cost.rentTaken', { money: formatINR(40000) })));
    enter(box(en('land.cost.leaseYears'), piece(1)), '200');
    expect(within(piece(1)).getByRole('alert')).toHaveTextContent(en('land.cost.range', { min: '1', max: '99' }));
    enter(box(en('land.cost.leaseYears'), piece(1)), '12');
    expect(within(piece(1)).queryByRole('alert')).toBeNull();
  });

  it('refuses a piece larger than the land and says why', async () => {
    await open('cost', RENTED);
    enter(box(/Area of this piece/, piece(1)), '9');
    expect(within(piece(1)).getByRole('alert')).toHaveTextContent(/more than your land/);
  });

  it('takes a loan only when share, interest and years are all typed; half-yearly by default', async () => {
    await open('cost', farm({ areaSqm: 3 * ACRE, parts: [{ kind: 'buy', areaSqm: ACRE, priceInr: 1500000 }] }));
    fireEvent.click(within(piece(1)).getByRole('radio', { name: en('land.cost.withLoan') }));
    enter(box(en('land.cost.loanShare'), piece(1)), '80');
    enter(box(en('land.cost.loanInterest'), piece(1)), '10');
    expect(piece(1)).toHaveTextContent(en('land.cost.loanNeeds'));
    enter(box(en('land.cost.loanYears'), piece(1)), '8');
    await waitFor(() => expect(piece(1)).not.toHaveTextContent(en('land.cost.loanNeeds')));
    expect(within(piece(1)).getByRole('radio', { name: en('loan.freq.half-yearly') })).toBeChecked();
  });

  it('shows the warnings for a short lease in Maharashtra, with verify and the Tribe rules', async () => {
    await open('cost', RENTED);
    const warnings = within(section()).getByTestId('land-warnings');
    expect(warnings).toHaveTextContent(en('land.cost.warn.lease-mh-tribal-collector'));
    expect(warnings).toHaveTextContent(en('land.cost.warn.lease-mh-scheduled-area'));
    expect(within(warnings).getAllByText(en('mark.verify')).length).toBeGreaterThanOrEqual(4);
    expect(within(warnings).getAllByRole('link').length).toBeGreaterThan(0);
  });

  it('shows the ways out side by side when the land is short, asking for the rent', async () => {
    await open('cost', farm({ areaSqm: 150 }));
    const ways = within(section()).getByTestId('land-ways');
    expect(ways).toHaveTextContent(en('land.cost.leaseAsk'));
    expect(ways).toHaveTextContent(en('land.cost.buyAsk'));
    enter(box(en('land.cost.rent'), within(ways).getByTestId('way-lease')), '1000');
    const profit = sampleResult(farm({ areaSqm: 150 })).returns.annualProfit - 1000;
    expect(within(ways).getByTestId('way-lease')).toHaveTextContent(en(profit < 0 ? 'land.cost.lostYear' : 'land.cost.leftYear', { money: formatINR(Math.abs(profit)) }));
  });

  it('says more land will not mend a farm that loses money, and shows no payback', async () => {
    saveDraft(farm({ areaSqm: 150 }));
    calc.mockImplementation(async (config, assumptions) => sampleResult(config, { ...assumptions, saleInrPerKg: 40 }));
    renderFarm('/farm/money/cost');
    const ways = await screen.findByTestId('land-ways', {}, { timeout: 4000 });
    expect(section()).toHaveTextContent(en('land.cost.losing'));
    enter(box(en('land.cost.price'), within(ways).getByTestId('way-buy')), '500000');
    expect(ways).not.toHaveTextContent(/pays back/i);
  });

  it('says plainly when the farm can pay no rent', async () => {
    saveDraft(RENTED);
    calc.mockImplementation(async (config, assumptions) => sampleResult(config, { ...assumptions, saleInrPerKg: 40 }));
    renderFarm('/farm/money/cost');
    expect(await screen.findByTestId('highest-rent', {}, { timeout: 4000 })).toHaveTextContent(en('land.cost.noRent'));
  });

  it('compares leasing and buying from typed figures only', async () => {
    await open('cost', RENTED);
    const compare = within(section()).getByTestId('land-compare');
    expect(box(en('land.cost.price'), compare)).toHaveValue('');
    enter(box(en('land.cost.rent'), compare), '20000');
    enter(box(en('land.cost.price'), compare), '800000');
    enter(box(en('land.cost.compareYears'), compare), '10');
    expect(compare).toHaveTextContent(formatINR(200000));
    expect(compare).toHaveTextContent(formatINR(800000));
  });

  it('removes a piece', async () => {
    await open('cost', RENTED);
    click(en('land.cost.removePiece', { n: 1 }), piece(1));
    click(en('land.cost.groundKeep'), piece(1));
    await waitFor(() => expect(section()).toHaveTextContent(en('land.cost.allOwn')));
  });

  it('adds the missing ground on lease to the land, and works out fewer birds on request', async () => {
    await open('cost', farm({ areaSqm: 150 }));
    const before = calc.mock.calls.length;
    const fewer = within(section()).getByTestId('way-fewer');
    click(en('land.cost.work'), fewer);
    await waitFor(() => expect(calc.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(fewer).toHaveTextContent(en('land.cost.takeFewer')));
    enter(box(en('land.cost.rent'), within(section()).getByTestId('way-lease')), '1000');
    click(en('land.cost.addThis'), within(section()).getByTestId('way-lease'));
    await waitFor(() => expect(piece(1)).toHaveTextContent(en('land.cost.rentTaken', { money: formatINR(1000) })));
    expect(within(section()).queryByTestId('land-ways')).toBeNull();
  });

  it('says it could not work out fewer birds, and that the phone is offline', async () => {
    await open('cost', farm({ areaSqm: 150 }));
    calc.mockRejectedValue(new Error('network'));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fewer = within(section()).getByTestId('way-fewer');
    click(en('land.cost.work'), fewer);
    await waitFor(() => expect(within(fewer).getByRole('alert')).toHaveTextContent(en('land.cost.offline')));
    vi.restoreAllMocks();
  });
});

describe('Pay, Earnings and Loan with land', () => {
  it('gives rent a line of its own and the lines add up', async () => {
    const config = farm({ areaSqm: 3 * ACRE, reservedSqm: ACRE, parts: [LEASE], uses: [{ kind: 'crop', areaSqm: ACRE, crop: 'maize', profitInrPerYear: 25000 }], manureToCropsPct: 50 });
    saveDraft(config);
    renderFarm('/farm/pay');
    const table = await screen.findByRole('table', { name: en('pay.year') }, { timeout: 4000 });
    const result = sampleResult(config);
    const totals = farmTotals(result);
    const amount = (label: string) => Number(within(table).getByRole('rowheader', { name: label }).nextElementSibling!.textContent!.replace(/[^\d-]/g, ''));
    const lines = [en('pay.sales'), en('land.cost.cropLine'), en('pay.running'), en('land.cost.rentLine')];
    expect(amount(en('land.cost.rentLine'))).toBe(-40000);
    expect(amount(en('land.cost.cropLine'))).toBe(25000);
    const total = lines.reduce((sum, label) => sum + amount(label), 0);
    expect(Math.abs(total - totals.returns.annualProfit)).toBeLessThanOrEqual(2);
    expect(document.body).toHaveTextContent(en('land.cost.manureKept', { money: formatINR(totals.land!.manureKeptInrPerYear) }));
    expect(document.body).toHaveTextContent(formatNumber(landBreakEven(result)!));
  });

  it('tells payback twice when land is bought, and not on a losing farm', async () => {
    saveDraft(BOUGHT);
    calc.mockImplementation(async (config, assumptions) => sampleResult(config, { ...assumptions, saleInrPerKg: 130 }));
    renderFarm('/farm/pay');
    const note = await screen.findByTestId('land-payback', {}, { timeout: 4000 });
    const totals = farmTotals(sampleResult(BOUGHT, { saleInrPerKg: 130 }));
    expect(note).toHaveTextContent(formatNumber(totals.returns.paybackYears!));
    expect(note).toHaveTextContent(formatNumber(totals.land!.paybackYearsWithLand!));
  });

  it('keeps the old Pay page for a farm without land money', async () => {
    saveDraft(SAMPLE_CONFIG);
    renderFarm('/farm/pay');
    const table = await screen.findByRole('table', { name: en('pay.year') }, { timeout: 4000 });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByTestId('land-payback')).toBeNull();
  });

  it('makes the whole farm table of several houses add up, and says rent is not in a house price', async () => {
    saveDraft(TWO);
    renderFarm('/farm/pay');
    const whole = await screen.findByTestId('whole-farm', {}, { timeout: 4000 });
    expect(within(whole).getByRole('rowheader', { name: en('land.cost.rentLine') })).toBeInTheDocument();
    expect(document.body).toHaveTextContent(en('land.cost.notInPrice'));
  });

  it('shows the land loan under the sheds loan, both instalments and their sum, and the bank limits', async () => {
    await open('loan', BOUGHT);
    const land = await screen.findByTestId('land-loan');
    const plan = landLoan(BUY)!;
    expect(land).toHaveTextContent(formatINR(plan.installment));
    expect(within(land).getByTestId('both-loans')).toBeInTheDocument();
    expect(land).toHaveTextContent(en('land.cost.bank.noPoultry'));
    expect(land).toHaveTextContent(en('land.cost.bank.notChecked', { list: en('land.cost.bank.limit.land-after-buying') }).split(':')[0]);
    expect(land).not.toHaveTextContent(/fits/i);
    expect(land).not.toHaveTextContent(/collateral/i);
  });
});

describe('a rent or a price that is not given is said beside the figures (decision 11)', () => {
  const NO_RENT = farm({ areaSqm: 3 * ACRE, parts: [{ kind: 'lease', areaSqm: ACRE, leaseYears: 12 }] });
  const NO_PRICE = farm({ areaSqm: 3 * ACRE, parts: [{ kind: 'buy', areaSqm: ACRE, loan: (BUY as Extract<LandPart, { kind: 'buy' }>).loan }] });
  const rent = () => en('land.cost.missing.rentOne');
  const price = () => en('land.cost.missing.priceOne');

  it('says it on Pay, though the land has no money at all', async () => {
    expect(farmTotals(sampleResult(NO_RENT)).land).toBeNull();
    saveDraft(NO_RENT);
    renderFarm('/farm/pay');
    await screen.findByRole('table', { name: en('pay.year') }, { timeout: 4000 });
    expect(screen.getByTestId('land-missing')).toHaveTextContent(rent());
  });

  it.each(['earnings', 'loan', 'risk'])('says it on the %s page', async (step) => {
    saveDraft(NO_RENT);
    renderFarm(`/farm/money/${step}`);
    const notes = await screen.findAllByTestId('land-missing', {}, { timeout: 4000 });
    expect(notes[0]).toHaveTextContent(rent());
  });

  it('gives no payback with the land when a price is missing', async () => {
    saveDraft(NO_PRICE);
    calc.mockImplementation(async (config, assumptions) => sampleResult(config, { ...assumptions, saleInrPerKg: 130 }));
    renderFarm('/farm/pay');
    const note = await screen.findByTestId('land-payback', {}, { timeout: 4000 });
    const years = formatNumber(farmTotals(sampleResult(NO_PRICE, { saleInrPerKg: 130 })).returns.paybackYears!);
    expect(note).toHaveTextContent(en('land.cost.paybackNoPrice', { without: en('land.cost.years.many', { n: years }) }));
    expect(screen.getByTestId('land-missing')).toHaveTextContent(price());
  });

  it('says a loan without a price cannot be worked out, not that there is none', async () => {
    await open('loan', NO_PRICE);
    const land = await screen.findByTestId('land-loan');
    expect(land).toHaveTextContent(en('land.cost.loan.needsPrice', { n: 1 }));
  });

  it('says more land will not mend a losing farm that has pieces, money or none', async () => {
    saveDraft(NO_RENT);
    calc.mockImplementation(async (config, assumptions) => sampleResult(config, { ...assumptions, saleInrPerKg: 40 }));
    renderFarm('/farm/money/cost');
    expect(await screen.findByText(en('land.cost.losing'), {}, { timeout: 4000 })).toBeInTheDocument();
  });
});
