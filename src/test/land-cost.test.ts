/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import * as browser from '@/lib/landCost';
import { computeLoanPlan, type LoanTerms, type RepaymentFrequency } from '@/lib/loan';
import type { LandPart } from '@/types/land';
import rules from '../../shared/land-rules.json';

const require = createRequire(import.meta.url);
const server = require('../../backend/services/poultry/landCost');
const { SCHEMES } = require('../../backend/data/poultry/schemes');

const ACRE = 4046.86;
const BAD = [undefined, null, NaN, Infinity, -Infinity, -1, '5', {}];
const terms = (over: Partial<LoanTerms> = {}): LoanTerms => ({ loanSharePct: 80, interestPct: 12, tenureYears: 10, moratoriumMonths: 0, frequency: 'half-yearly', ...over });
const buyPart = (priceInr: number, loan?: LoanTerms): LandPart => ({ kind: 'buy', areaSqm: ACRE, priceInr, ...(loan ? { loan } : {}) });

/** A fixed sequence, so a failing case can be found again. */
function random(seed: number) {
  let s = seed;
  return (lo: number, hi: number) => {
    s = (s * 48271) % 2147483647;
    return lo + (s / 2147483647) * (hi - lo);
  };
}

/** Equal to half a rupee: the browser adds the instalments one by one, the backend multiplies. */
function expectSame(actual: unknown, expected: unknown, at = 'result') {
  if (typeof expected === 'number' && typeof actual === 'number') {
    expect(Math.abs(actual - expected), at).toBeLessThanOrEqual(Math.max(0.5, Math.abs(expected) * 1e-9));
  } else if (expected && typeof expected === 'object') {
    expect(Object.keys(actual as object).sort(), at).toEqual(Object.keys(expected).sort());
    for (const [key, value] of Object.entries(expected)) expectSame((actual as Record<string, unknown>)[key], value, `${at}.${key}`);
  } else expect(actual, at).toBe(expected);
}

describe('landLoan', () => {
  it('is the loan plan of the price in the browser, and its instalment figures in the backend', () => {
    const plan = browser.landLoan(buyPart(1_000_000, terms()))!;
    expect(plan).toEqual(computeLoanPlan(1_000_000, 0, { annualRevenue: 0, annualOperatingCost: 0 }, terms()));
    const figures = server.landLoan(buyPart(1_000_000, terms()));
    expect(figures.loanAmount).toBe(800_000);
    expect(figures.margin).toBe(200_000);
    // 8 lakh at 6% a half year over 20 instalments.
    expect(figures.installment).toBeCloseTo(69747.65, 1);
    for (const [key, value] of Object.entries(figures)) expectSame(value, plan[key as keyof typeof plan], key);
  });

  it('is null without a price or loan, and never a broken number', () => {
    for (const side of [browser, server]) {
      expect(side.landLoan(undefined)).toBeNull();
      expect(side.landLoan(buyPart(1_000_000))).toBeNull();
      expect(side.landLoan({ kind: 'lease', areaSqm: ACRE, rentInrPerYear: 1 })).toBeNull();
      for (const bad of [...BAD, 0, 1e308]) {
        expect(side.landLoan(buyPart(bad as number, terms())), String(bad)).toBeNull();
      }
      for (const bad of BAD) {
        for (const key of ['loanSharePct', 'interestPct', 'tenureYears', 'moratoriumMonths'] as const) {
          expect(side.landLoan(buyPart(100, terms({ [key]: bad as number }))), `${key} ${String(bad)}`).toBeNull();
        }
      }
      for (const frequency of ['toString', ['monthly']]) {
        expect(side.landLoan(buyPart(100, terms({ frequency: frequency as unknown as RepaymentFrequency })))).toBeNull();
      }
    }
  });
});

describe('highestRent', () => {
  it("is a year's rent for one acre after the sheds' instalments", () => {
    for (const side of [browser, server]) {
      expect(side.highestRent({ annualProfitBeforeRent: 500_000, shedInstalmentsPerYear: 200_000, areaSqm: 2 * ACRE })).toBeCloseTo(150_000, 6);
    }
  });

  it('is 0 only for a farm that cannot pay any rent', () => {
    const good = { annualProfitBeforeRent: 500_000, shedInstalmentsPerYear: 200_000, areaSqm: ACRE };
    for (const side of [browser, server]) {
      expect(side.highestRent({ ...good, annualProfitBeforeRent: 100_000 })).toBe(0);
      expect(side.highestRent({ ...good, annualProfitBeforeRent: -100_000 })).toBe(0);
      expect(side.highestRent({ ...good, annualProfitBeforeRent: -1 })).toBe(0);
      expect(side.highestRent({ ...good, annualProfitBeforeRent: 200_000 })).toBe(0);
    }
  });

  it('is null, never 0, when a figure is missing or unusable', () => {
    const good = { annualProfitBeforeRent: 500_000, shedInstalmentsPerYear: 200_000, areaSqm: ACRE };
    for (const side of [browser, server]) {
      expect(side.highestRent(undefined)).toBeNull();
      for (const key of Object.keys(good)) {
        for (const bad of BAD) {
          // A loss is a real profit figure.
          if (key === 'annualProfitBeforeRent' && bad === -1) continue;
          expect(side.highestRent({ ...good, [key]: bad }), `${key} ${String(bad)}`).toBeNull();
        }
      }
      expect(side.highestRent({ ...good, areaSqm: 0 })).toBeNull();
      expect(side.highestRent({ ...good, areaSqm: 1e-320 })).toBeNull();
    }
  });
});

describe('bankFit', () => {
  const fits = { loanInr: 800_000, years: 8, moratoriumMonths: 12, marginPct: 20, frequency: 'half-yearly' };
  const clean = (notChecked: string[] = ['land-after-buying']) => ({ problems: [], notChecked });

  it("finds nothing wrong inside the bank's limits, and says the land limit was not looked at", () => {
    for (const side of [browser, server]) {
      expect(side.bankFit('canara', fits)).toEqual(clean());
      expect(side.bankFit('canara', { ...fits, loanInr: 1_000_000, years: 10, moratoriumMonths: 24 })).toEqual(clean());
      expect(side.bankFit('canara', { ...fits, years: 7, moratoriumMonths: 0, frequency: 'yearly' })).toEqual(clean());
      // Baroda states no largest loan and no land limit.
      expect(side.bankFit('bank-of-baroda', { ...fits, loanInr: 4_000_000, years: 12, marginPct: 10 })).toEqual(clean([]));
    }
  });

  it('names each limit a loan goes past', () => {
    for (const side of [browser, server]) {
      const over = { loanInr: 4_000_000, years: 12, moratoriumMonths: 36, marginPct: 10, frequency: 'monthly' };
      expect(side.bankFit('canara', over).problems).toEqual(['over-max', 'margin-too-small', 'years-outside', 'holiday-too-long', 'instalments-not-offered']);
      expect(side.bankFit('canara', { ...fits, years: 5 }).problems).toEqual(['years-outside']);
      for (const bank of ['canara', 'bank-of-baroda']) {
        expect(side.bankFit(bank, { ...fits, frequency: 'quarterly' }).problems).toEqual(['instalments-not-offered']);
      }
      // No margin is asked up to Rs 50,000.
      expect(side.bankFit('bank-of-baroda', { ...fits, loanInr: 50_000, marginPct: 0 }).problems).toEqual([]);
      expect(side.bankFit('bank-of-baroda', { ...fits, loanInr: 50_001, marginPct: 5 }).problems).toEqual(['margin-too-small']);
      expect(side.bankFit('canara', { ...fits, marginPct: 19.98 }).problems).toEqual(['margin-too-small']);
    }
  });

  it('judges the figures it has and names the limits it could not', () => {
    for (const side of [browser, server]) {
      expect(side.bankFit('canara', {})).toEqual(clean(['max-loan', 'margin', 'years', 'holiday', 'instalments', 'land-after-buying']));
      expect(side.bankFit('canara', undefined)).toEqual(side.bankFit('canara', {}));
      expect(side.bankFit('canara', { loanInr: 4_000_000 })).toEqual({
        problems: ['over-max'],
        notChecked: ['margin', 'years', 'holiday', 'instalments', 'land-after-buying'],
      });
      // Without the loan, a small margin at Baroda cannot be judged; a large enough one passes anyway.
      expect(side.bankFit('bank-of-baroda', { ...fits, loanInr: undefined, marginPct: 5 })).toEqual(clean(['margin']));
      expect(side.bankFit('bank-of-baroda', { ...fits, loanInr: undefined })).toEqual(clean([]));
      for (const bad of BAD) {
        expect(side.bankFit('canara', { loanInr: bad, years: bad, moratoriumMonths: bad, marginPct: bad, frequency: bad })).toEqual(
          side.bankFit('canara', {})
        );
      }
      expect(side.bankFit('canara', { ...fits, frequency: ['monthly'] })).toEqual(clean(['instalments', 'land-after-buying']));
    }
  });

  it('is null for an unknown bank', () => {
    for (const side of [browser, server]) {
      expect(side.bankFit('sbi', fits)).toBeNull();
      expect(side.bankFit('toString', fits)).toBeNull();
    }
  });

  it("passes a margin worked out from the loan at exactly the bank's limit", () => {
    const r = random(5);
    for (const side of [browser, server]) {
      for (let n = 0; n < 500; n++) {
        const price = r(1000, 1e9);
        for (const [bank, share] of [['canara', 80], ['bank-of-baroda', 90]] as const) {
          const loan = side.landLoan(buyPart(price, terms({ loanSharePct: share })))!;
          const marginPct = (loan.margin / price) * 100;
          expect(side.bankFit(bank, { ...fits, loanInr: loan.loanAmount, marginPct }).problems, `${bank} ${price}`).not.toContain('margin-too-small');
        }
      }
    }
  });
});

describe('leaseOrBuy', () => {
  const input = { areaSqm: ACRE, rentInrPerYear: 40_000, priceInr: 1_000_000, loan: terms(), years: 10 };

  it('sets both side by side over the years of the land loan', () => {
    for (const side of [browser, server]) {
      const { years, lease, buy } = side.leaseOrBuy(input);
      expect(years).toBe(10);
      expect(lease).toEqual({ atStart: 0, perYear: 40_000, inAll: 400_000 });
      expect(buy.atStart).toBe(200_000);
      expect(buy.perYear).toBeCloseTo(139495.31, 0);
      expect(buy.inAll).toBeCloseTo(200_000 + 20 * 69747.65, 0);
      expect(buy.landStillOwned).toBe(true);
    }
  });

  it("counts the loan's years, so that no instalment is left out of the sum", () => {
    for (const side of [browser, server]) {
      const { years, lease } = side.leaseOrBuy({ ...input, years: 3 });
      expect(years).toBe(10);
      expect(lease.inAll).toBe(400_000);
    }
  });

  it('pays the price at the start without a loan, over the years asked', () => {
    for (const side of [browser, server]) {
      const { years, lease, buy } = side.leaseOrBuy({ ...input, loan: undefined, years: 5 });
      expect(years).toBe(5);
      expect(lease.inAll).toBe(200_000);
      expect(buy).toEqual({ atStart: 1_000_000, perYear: 0, inAll: 1_000_000, landStillOwned: true });
    }
  });

  it('never calls more than the instalments of one year a normal year', () => {
    for (const side of [browser, server]) {
      const { buy } = side.leaseOrBuy({ ...input, loan: terms({ tenureYears: 1, moratoriumMonths: 6 }) });
      expect(buy.atStart + buy.perYear).toBeLessThanOrEqual(buy.inAll + 0.01);
    }
  });

  it('matches a loan worked by hand: 25 lakh, 75%, 10.5%, 7 years with 24 months of grace, quarterly', () => {
    const loan = terms({ loanSharePct: 75, interestPct: 10.5, tenureYears: 7, moratoriumMonths: 24, frequency: 'quarterly' });
    for (const side of [browser, server]) {
      const { years, buy } = side.leaseOrBuy({ ...input, priceInr: 2_500_000, loan });
      expect(years).toBe(7);
      expect([buy.atStart, Math.round(buy.perYear), Math.round(buy.inAll)]).toEqual([625_000, 486_802, 3_452_762]);
    }
  });

  it('leaves out the side whose figure is missing', () => {
    for (const side of [browser, server]) {
      for (const bad of BAD) {
        expect(side.leaseOrBuy({ ...input, rentInrPerYear: bad }).lease).toBeNull();
        expect(side.leaseOrBuy({ ...input, priceInr: bad }).buy).toBeNull();
        expect(side.leaseOrBuy({ ...input, areaSqm: bad })).toEqual({ years: 0, lease: null, buy: null });
        expect(side.leaseOrBuy({ ...input, loan: undefined, years: bad })).toEqual({ years: 0, lease: null, buy: null });
      }
      expect(side.leaseOrBuy({ ...input, loan: terms({ interestPct: NaN }) }).buy).toBeNull();
      expect(side.leaseOrBuy(undefined)).toEqual({ years: 0, lease: null, buy: null });
    }
  });
});

describe('landWarnings', () => {
  const lease = (leaseYears?: number): LandPart => ({ kind: 'lease', areaSqm: ACRE, ...(leaseYears === undefined ? {} : { leaseYears }) });
  const ids = (list: Array<{ id: string }>) => list.map((w) => w.id);

  it('says each thing about a short lease in Maharashtra, with numbers and ids only', () => {
    for (const side of [browser, server]) {
      const list = side.landWarnings({ parts: [lease(12), lease(3)], state: 'Maharashtra', shedLoanYears: 7, schemes: ['mh-mgpuy-poultry', 'ahidf'] });
      expect(list).toEqual([
        { id: 'lease-shorter-than-loan', vars: { leaseYears: 3, loanYears: 7 } },
        { id: 'lease-shorter-than-scheme', vars: { leaseYears: 3, askedYears: 5, scheme: 'mh-mgpuy-poultry' } },
        { id: 'lease-build-permission', vars: { rule: 'mh-lease-structures' } },
        { id: 'lease-mh-written-registered', vars: { rule: 'mh-lease-registered' } },
        { id: 'lease-mh-tribal-collector', vars: { rule: 'mh-lease-tribal' } },
        { id: 'lease-mh-scheduled-area', vars: { rule: 'mh-lease-scheduled-area' } },
      ]);
    }
  });

  it('asks 10 years where the scheme does, and skips a scheme the farm cannot get', () => {
    for (const side of [browser, server]) {
      const schemes = [{ id: 'uk-poultry-policy-2025', status: 'check' }, { id: 'up-poultry-policy-2022', status: 'not-eligible' }];
      const list = side.landWarnings({ parts: [lease(9)], state: 'Uttarakhand', shedLoanYears: 7, schemes });
      expect(ids(list)).toEqual(['lease-shorter-than-scheme', 'lease-build-permission', 'lease-other-state']);
      expect(list[0].vars).toEqual({ leaseYears: 9, askedYears: 10, scheme: 'uk-poultry-policy-2025' });
      expect(list[1].vars).toEqual({});
    }
  });

  it('says nothing about years when the lease is exactly as long as asked', () => {
    for (const side of [browser, server]) {
      for (const [years, scheme] of [[5, 'mh-mgpuy-poultry'], [10, 'up-poultry-policy-2022']] as const) {
        const list = side.landWarnings({ parts: [lease(years)], shedLoanYears: years, schemes: [scheme] });
        expect(ids(list)).toEqual(['lease-build-permission', 'lease-other-state']);
      }
    }
  });

  it('asks for the years of a lease that has none', () => {
    for (const side of [browser, server]) {
      const list = side.landWarnings({ parts: [lease(3), lease()], shedLoanYears: 7 });
      expect(list.slice(0, 2)).toEqual([
        { id: 'lease-years-missing', vars: {} },
        { id: 'lease-shorter-than-loan', vars: { leaseYears: 3, loanYears: 7 } },
      ]);
    }
  });

  it('says nothing without leased ground, and nothing about years it does not know', () => {
    for (const side of [browser, server]) {
      expect(side.landWarnings(undefined)).toEqual([]);
      expect(side.landWarnings({ parts: [buyPart(1)], state: 'Maharashtra', shedLoanYears: 7, schemes: [] })).toEqual([]);
      for (const parts of [...BAD, [null], [3]]) expect(side.landWarnings({ parts })).toEqual([]);
      for (const bad of [...BAD, 0]) {
        const list = side.landWarnings({ parts: [lease(bad as number)], state: bad, shedLoanYears: 7, schemes: bad });
        expect(ids(list)).toEqual(['lease-years-missing', 'lease-build-permission', 'lease-other-state']);
        expect(ids(side.landWarnings({ parts: [lease(2)], shedLoanYears: bad }))).not.toContain('lease-shorter-than-loan');
      }
    }
  });
});

describe('the rules and where they come from', () => {
  it('each rule names its document, address, day read and whether it is verified', () => {
    for (const rule of [...rules.rules, ...rules.banks]) {
      expect(rule.id).toBeTruthy();
      expect(rule.source.document).toBeTruthy();
      expect(rule.source.url).toMatch(/^https:\/\//);
      expect(rule.source.readOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof rule.source.verified).toBe('boolean');
    }
    expect(browser.LAND_RULES).toEqual(rules.rules);
    expect(server.LAND_RULES).toEqual(rules.rules);
  });

  it('does not call the Maharashtra Act in force', () => {
    for (const rule of rules.rules.filter((r) => r.id.startsWith('mh-'))) expect(rule.source.verified).toBe(false);
  });

  it('does not call verified what was not confirmed, and says what the waiver does not cover', () => {
    const rule = (id: string) => rules.rules.find((r) => r.id === id)!;
    expect(rule('rbi-collateral-free-2024').source.verified).toBe(false);
    for (const id of ['rbi-collateral-free-2024', 'rbi-kcc-2027']) {
      expect(rule(id).note).toContain('secondary collateral');
      expect(rule(id).note).toContain('mortgage');
      expect(rule(id).note).toContain('ask the branch');
    }
    for (const bank of rules.banks) expect(bank.instalments).toEqual(['half-yearly', 'yearly']);
  });

  it('gives the two banks whose pages were read, neither naming poultry', () => {
    expect(browser.LAND_LOAN_BANKS).toEqual(server.LAND_LOAN_BANKS);
    expect(server.LAND_LOAN_BANKS.map((b: { id: string }) => b.id)).toEqual(['canara', 'bank-of-baroda']);
    for (const bank of server.LAND_LOAN_BANKS) {
      expect(bank.namesPoultry).toBe(false);
      expect(bank.ask).toContain('finances-poultry-farm');
    }
  });

  it('asks the lease years that schemes.js still says', () => {
    const inText = (id: string) => [...SCHEMES[id].conditions].join(' ').match(/(\d+)-year registered lease|lease of at least (\d+) years/);
    for (const [id, years] of Object.entries(rules.schemeLeaseYears)) {
      const found = inText(id);
      expect(Number(found?.[1] ?? found?.[2]), id).toBe(years);
    }
    const asking = Object.keys(SCHEMES).filter((id) => /\blease\b.*\d+ years|\d+-year[^.]*\blease\b/.test((SCHEMES[id].conditions || []).join(' ')));
    expect(asking.sort()).toEqual(Object.keys(rules.schemeLeaseYears).sort());
  });
});

describe('backend and browser', () => {
  it('give the same answers over many farms', () => {
    const r = random(11);
    const pick = <T,>(list: T[]) => list[Math.floor(r(0, list.length))];
    const odd = <T,>(value: T) => (r(0, 1) < 0.08 ? (pick([undefined, NaN, -5, 0, Infinity]) as T) : value);
    for (let n = 0; n < 1500; n++) {
      const loan = terms({
        loanSharePct: odd(r(0, 120)),
        interestPct: odd(r(0, 35)),
        tenureYears: odd(r(1, 17)),
        moratoriumMonths: odd(r(0, 40)),
        frequency: pick<RepaymentFrequency>(['monthly', 'quarterly', 'half-yearly']),
      });
      const areaSqm = odd(r(100, 40_000));
      const priceInr = odd(Math.round(r(1, 1e10)));
      // Terms that do not go together have no loan on either side, so every second one does.
      const step = { monthly: 1, quarterly: 3, 'half-yearly': 6 }[loan.frequency];
      const whole = { ...loan, tenureYears: Math.round(r(4, 15)), moratoriumMonths: Math.round(r(0, 36 / step)) * step };
      const part = { kind: 'buy' as const, areaSqm: areaSqm as number, priceInr, loan: n % 2 ? whole : loan };

      const ours = browser.landLoan(part);
      const theirs = server.landLoan(part);
      if (!ours) expect(theirs).toBeNull();
      else for (const [key, value] of Object.entries(theirs)) expectSame(value, ours[key as keyof typeof ours], `${n} ${key}`);

      const rent = { annualProfitBeforeRent: odd(r(-1e6, 5e6)), shedInstalmentsPerYear: odd(r(0, 2e6)), areaSqm: areaSqm as number };
      expectSame(server.highestRent(rent), browser.highestRent(rent), `${n} highestRent`);

      const asked = {
        loanInr: odd(r(1, 5e6)),
        years: odd(r(1, 15)),
        moratoriumMonths: odd(r(0, 36)),
        marginPct: odd(r(0, 40)),
        frequency: odd(pick(['monthly', 'quarterly', 'half-yearly', 'yearly'])),
      };
      const bank = pick(['canara', 'bank-of-baroda', 'sbi']);
      expect(server.bankFit(bank, asked), `${n} bankFit`).toEqual(browser.bankFit(bank, asked));

      const sides = { areaSqm: areaSqm as number, rentInrPerYear: odd(r(0, 5e5)), priceInr, loan: r(0, 1) < 0.3 ? undefined : loan, years: odd(r(1, 30)) };
      expectSame(server.leaseOrBuy(sides), browser.leaseOrBuy(sides), `${n} leaseOrBuy`);

      const farm = {
        parts: Array.from({ length: Math.floor(r(0, 4)) }, (): LandPart => (r(0, 1) < 0.7 ? { kind: 'lease', areaSqm: 100, leaseYears: odd(Math.round(r(1, 15))) } : { kind: 'buy', areaSqm: 100 })),
        state: pick(['Maharashtra', ' Maharashtra ', 'Uttar Pradesh', 'Goa', '']),
        shedLoanYears: odd(Math.round(r(1, 15))),
        schemes: Object.keys(SCHEMES).filter(() => r(0, 1) < 0.3),
      };
      expect(server.landWarnings(farm), `${n} landWarnings`).toEqual(browser.landWarnings(farm));
    }
  });
});
