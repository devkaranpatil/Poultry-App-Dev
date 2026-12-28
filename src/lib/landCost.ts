// What leased or bought land costs, and what to watch for. The same arithmetic as
// backend/services/poultry/landCost.js (a test keeps the two equal). The rules and their sources are in
// shared/land-rules.json. Money or a figure that is missing, negative or not finite gives 0 or null. No price, rent or
// value of land is forecast.

import rules from '../../shared/land-rules.json';
import { PERIODS_PER_YEAR, computeLoanPlan, isLoanTerms, type LoanPlan, type LoanTerms } from '@/lib/loan';
import type { LandPart } from '@/types/land';

const SQM_PER_ACRE = 4046.86;
// Above this a number is no longer money, and sums of it could stop being finite.
const MAX_MONEY = Number.MAX_SAFE_INTEGER;

export interface LandSource {
  document: string;
  url: string;
  readOn: string;
  /** False: shown as "verify". */
  verified: boolean;
}

export interface LandRule {
  id: string;
  note: string;
  source: LandSource;
}

export interface LandLoanBank {
  id: string;
  name: string;
  for: string[];
  maxInr: number | null;
  marginPct: number;
  noMarginUpToInr: number | null;
  minYears: number;
  maxYears: number;
  maxHolidayMonths: number;
  maxAcresAfter: { irrigated: number; dry: number } | null;
  namesPoultry: boolean;
  /** Ids of what the farmer should ask the branch. */
  ask: string[];
  source: LandSource;
}

export type BankMisfit = 'over-max' | 'margin-too-small' | 'years-outside' | 'holiday-too-long';

export interface LandSide {
  atStart: number;
  perYear: number;
  inAll: number;
}

export interface LeaseOrBuy {
  /** The years both sides are compared over; 0 when they cannot be. */
  years: number;
  lease: LandSide | null;
  buy: (LandSide & { landStillOwned: true }) | null;
}

export interface LandWarning {
  id:
    | 'lease-shorter-than-loan'
    | 'lease-shorter-than-scheme'
    | 'lease-build-permission'
    | 'lease-mh-written-registered'
    | 'lease-mh-tribal-collector'
    | 'lease-other-state';
  /** `rule` is an id of LAND_RULES, `scheme` an id of the backend's schemes. */
  vars: Record<string, number | string>;
}

export const LAND_RULES: LandRule[] = rules.rules;
export const LAND_LOAN_BANKS: LandLoanBank[] = rules.banks;
const SCHEME_LEASE_YEARS: Record<string, number> = rules.schemeLeaseYears;

const amount = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= MAX_MONEY;
const above0 = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** The loan plan on the price, with no farm income; null when the price or a term is missing or negative. */
function planOf(priceInr: unknown, loan: unknown): LoanPlan | null {
  if (!amount(priceInr) || priceInr === 0 || !isLoanTerms(loan)) return null;
  if (![loan.loanSharePct, loan.interestPct, loan.tenureYears, loan.moratoriumMonths].every((n) => n >= 0)) return null;
  return computeLoanPlan(priceInr, 0, { annualRevenue: 0, annualOperatingCost: 0 }, loan);
}

/** The loan on a bought piece of land; null without a price and loan terms. */
export function landLoan(part: LandPart | null | undefined): LoanPlan | null {
  return part && part.kind === 'buy' ? planOf(part.priceInr, part.loan) : null;
}

/** The most a year's rent for one acre can be: 0 when the farm cannot pay any rent, null when a figure is missing. */
export function highestRent(input: { annualProfitBeforeRent: number; shedInstalmentsPerYear: number; areaSqm: number }): number | null {
  const { annualProfitBeforeRent: profit, shedInstalmentsPerYear: instalments, areaSqm } = input || ({} as Partial<typeof input>);
  if (!Number.isFinite(profit) || Math.abs(profit as number) > MAX_MONEY || !amount(instalments) || !above0(areaSqm)) return null;
  const rent = ((profit as number) - instalments) / (areaSqm / SQM_PER_ACRE);
  if (!Number.isFinite(rent)) return null;
  return rent > 0 ? rent : 0;
}

/** Which of a bank's own limits a land loan goes past; empty for an unknown bank or a figure that is missing. */
export function bankFit(bankId: string, asked: { loanInr: number; years: number; moratoriumMonths: number; marginPct: number }): BankMisfit[] {
  const bank = LAND_LOAN_BANKS.find((each) => each.id === bankId);
  const { loanInr, years, moratoriumMonths, marginPct } = asked || ({} as Partial<typeof asked>);
  if (!bank || !amount(loanInr) || loanInr === 0 || !above0(years) || !amount(moratoriumMonths) || !amount(marginPct) || marginPct > 100) return [];
  const past: BankMisfit[] = [];
  if (bank.maxInr !== null && loanInr > bank.maxInr) past.push('over-max');
  const noMargin = bank.noMarginUpToInr !== null && loanInr <= bank.noMarginUpToInr;
  if (!noMargin && marginPct < bank.marginPct) past.push('margin-too-small');
  if (years < bank.minYears || years > bank.maxYears) past.push('years-outside');
  if (moratoriumMonths > bank.maxHolidayMonths) past.push('holiday-too-long');
  return past;
}

/**
 * Leasing and buying the same ground over the same years. With a loan those are the loan's years, so that every
 * instalment is in the sum; without one, the years asked. The bought land is still owned at the end: its value is
 * not forecast. A side whose figure is missing is null.
 */
export function leaseOrBuy(input: {
  areaSqm: number;
  rentInrPerYear?: number;
  priceInr?: number;
  loan?: LoanTerms;
  years: number;
}): LeaseOrBuy {
  const { areaSqm, rentInrPerYear: rent, priceInr: price, loan, years: asked } = input || ({} as Partial<typeof input>);
  // The terms as the plan normalises them do not depend on the price.
  const terms = planOf(1, loan)?.terms;
  const years = terms ? terms.tenureYears : asked;
  if (!above0(areaSqm) || !above0(years) || years > 99) return { years: 0, lease: null, buy: null };
  const lease = amount(rent) ? { atStart: 0, perYear: rent, inAll: rent * years } : null;
  let buy: LeaseOrBuy['buy'] = null;
  if (loan === undefined || loan === null) {
    if (amount(price) && price > 0) buy = { atStart: price, perYear: 0, inAll: price, landStillOwned: true };
  } else {
    const plan = planOf(price, loan);
    if (plan) {
      // A normal year is one after the moratorium.
      const inAYear = Math.min(PERIODS_PER_YEAR[plan.terms.frequency], plan.terms.tenureYears * plan.periodsPerYear - plan.moratoriumPeriods);
      buy = { atStart: plan.margin, perYear: plan.installment * inAYear, inAll: plan.margin + plan.totalPaidByFarmer, landStillOwned: true };
    }
  }
  return { years, lease, buy };
}

/** What to say about the leased ground, as ids and numbers. `schemes` are ids or the scheme verdicts of a result. */
export function landWarnings(input: {
  parts?: LandPart[];
  state?: string;
  shedLoanYears?: number;
  schemes?: Array<string | { id: string; status?: string }>;
}): LandWarning[] {
  const { parts, state, shedLoanYears, schemes } = input || ({} as Partial<typeof input>);
  const leases = Array.isArray(parts) ? parts.filter((part): part is Extract<LandPart, { kind: 'lease' }> => part?.kind === 'lease') : [];
  if (leases.length === 0) return [];
  const known = leases.map((part) => part.leaseYears).filter(above0);
  const leaseYears = known.length ? Math.min(...known) : null;
  const maharashtra = typeof state === 'string' && state.trim() === 'Maharashtra';
  const warnings: LandWarning[] = [];
  if (leaseYears !== null) {
    if (above0(shedLoanYears) && leaseYears < shedLoanYears) warnings.push({ id: 'lease-shorter-than-loan', vars: { leaseYears, loanYears: shedLoanYears } });
    for (const each of Array.isArray(schemes) ? schemes : []) {
      const scheme = typeof each === 'string' ? each : each && each.status !== 'not-eligible' ? each.id : null;
      if (typeof scheme !== 'string' || !Object.prototype.hasOwnProperty.call(SCHEME_LEASE_YEARS, scheme)) continue;
      const askedYears = SCHEME_LEASE_YEARS[scheme];
      if (leaseYears < askedYears) warnings.push({ id: 'lease-shorter-than-scheme', vars: { leaseYears, askedYears, scheme } });
    }
  }
  warnings.push({ id: 'lease-build-permission', vars: maharashtra ? { rule: 'mh-lease-structures' } : {} });
  if (maharashtra) {
    warnings.push({ id: 'lease-mh-written-registered', vars: { rule: 'mh-lease-registered' } });
    warnings.push({ id: 'lease-mh-tribal-collector', vars: { rule: 'mh-lease-tribal' } });
  } else warnings.push({ id: 'lease-other-state', vars: {} });
  return warnings;
}
