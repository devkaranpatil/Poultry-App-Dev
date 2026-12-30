// What leased or bought land costs, and what to watch for. The same arithmetic as src/lib/landCost.ts (a test keeps
// the two equal). The rules and their sources are in shared/land-rules.json. Money or a figure that is missing,
// negative or not finite gives 0 or null. No price, rent or value of land is forecast.

const RULES = require("../../../shared/land-rules.json");

const SQM_PER_ACRE = 4046.86;
const PERIODS_PER_YEAR = { monthly: 12, quarterly: 4, "half-yearly": 2 };
// Above this a number is no longer money, and sums of it could stop being finite.
const MAX_MONEY = Number.MAX_SAFE_INTEGER;
// In percentage points: a margin worked out from a loan at exactly the limit is a hair under it.
const MARGIN_TOLERANCE = 0.01;

const LAND_RULES = RULES.rules;
const LAND_LOAN_BANKS = RULES.banks;

const amount = (n) => typeof n === "number" && n >= 0 && n <= MAX_MONEY;
const above0 = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** The terms as a bank could set them (normalizeLoanTerms of src/lib/loan.ts); null when one is missing or negative. */
function termsOf(loan) {
  if (!loan || typeof loan !== "object") return null;
  const { loanSharePct, interestPct, tenureYears, moratoriumMonths, frequency } = loan;
  const numbers = [loanSharePct, interestPct, tenureYears, moratoriumMonths];
  if (!numbers.every((n) => Number.isFinite(n) && n >= 0) || typeof frequency !== "string" || !Object.prototype.hasOwnProperty.call(PERIODS_PER_YEAR, frequency)) return null;
  const tenure = Math.round(clamp(tenureYears, 1, 15));
  return {
    loanSharePct: clamp(loanSharePct, 0, 100),
    interestPct: clamp(interestPct, 0, 30),
    tenureYears: tenure,
    moratoriumMonths: Math.round(clamp(moratoriumMonths, 0, tenure * 12 - 12 / PERIODS_PER_YEAR[frequency])),
    frequency,
  };
}

/** The instalment figures of a loan on the price: those of the browser's loan plan, without its schedule. */
function figuresOf(priceInr, loan) {
  const terms = termsOf(loan);
  if (!terms || !amount(priceInr) || priceInr === 0) return null;
  const loanAmount = priceInr * (terms.loanSharePct / 100);
  const periodsPerYear = PERIODS_PER_YEAR[terms.frequency];
  const periods = terms.tenureYears * periodsPerYear;
  const moratoriumPeriods = Math.min(periods - 1, Math.round(terms.moratoriumMonths / (12 / periodsPerYear)));
  const rate = terms.interestPct / 100 / periodsPerYear;
  const repaying = periods - moratoriumPeriods;
  let installment = 0;
  if (loanAmount > 0) installment = rate > 0 ? (loanAmount * rate) / (1 - Math.pow(1 + rate, -repaying)) : loanAmount / repaying;
  const moratoriumPayment = moratoriumPeriods > 0 ? loanAmount * rate : 0;
  const totalPaidByFarmer = moratoriumPayment * moratoriumPeriods + installment * repaying;
  return {
    terms,
    loanAmount,
    margin: priceInr - loanAmount,
    periodsPerYear,
    moratoriumPeriods,
    moratoriumPayment,
    installment,
    totalInterest: totalPaidByFarmer - loanAmount,
    totalPaidByFarmer,
  };
}

/** Whether the terms go together as they are (termsFit of src/lib/landCost.ts). */
function termsFit(loan) {
  if (!termsOf(loan)) return false;
  const step = 12 / PERIODS_PER_YEAR[loan.frequency];
  return Number.isInteger(loan.tenureYears) && Number.isInteger(loan.moratoriumMonths / step) && loan.moratoriumMonths <= loan.tenureYears * 12 - step;
}

/** The loan on a bought piece of land; null without a price, or terms that go together: the sums would change them unsaid. */
function landLoan(part) {
  return part && part.kind === "buy" && termsFit(part.loan) ? figuresOf(part.priceInr, part.loan) : null;
}

/** The most a year's rent for one acre can be: 0 when the farm cannot pay any rent, null when a figure is missing. */
function highestRent(input) {
  const { annualProfitBeforeRent: profit, shedInstalmentsPerYear: instalments, areaSqm } = input || {};
  if (!Number.isFinite(profit) || Math.abs(profit) > MAX_MONEY || !amount(instalments) || !above0(areaSqm)) return null;
  const rent = (profit - instalments) / (areaSqm / SQM_PER_ACRE);
  if (!Number.isFinite(rent)) return null;
  return rent > 0 ? rent : 0;
}

/**
 * A land loan against a bank's own limits; null for an unknown bank. Each limit whose figure is there is judged and
 * the rest are named in notChecked, so an empty `problems` never means more than what was looked at.
 */
function bankFit(bankId, asked) {
  const bank = LAND_LOAN_BANKS.find((each) => each.id === bankId);
  if (!bank) return null;
  const { loanInr, years, moratoriumMonths, marginPct, frequency } = asked || {};
  const problems = [];
  const notChecked = [];
  const judge = (limit, known, past, problem) => {
    if (!known) notChecked.push(limit);
    else if (past) problems.push(problem);
  };
  const loan = amount(loanInr) && loanInr > 0 ? loanInr : null;
  if (bank.maxInr !== null) judge("max-loan", loan !== null, loan > bank.maxInr, "over-max");
  const margin = amount(marginPct) && marginPct <= 100 ? marginPct : null;
  const small = margin !== null && margin < bank.marginPct - MARGIN_TOLERANCE;
  const freeUpTo = bank.noMarginUpToInr;
  // Where a small loan needs no margin, a low margin cannot be judged without the loan.
  const marginKnown = margin !== null && (!small || freeUpTo === null || loan !== null);
  judge("margin", marginKnown, small && !(freeUpTo !== null && loan <= freeUpTo), "margin-too-small");
  judge("years", above0(years), years < bank.minYears || years > bank.maxYears, "years-outside");
  judge("holiday", amount(moratoriumMonths), moratoriumMonths > bank.maxHolidayMonths, "holiday-too-long");
  const often = typeof frequency === "string" && (frequency === "yearly" || Object.prototype.hasOwnProperty.call(PERIODS_PER_YEAR, frequency));
  judge("instalments", often, !bank.instalments.includes(frequency), "instalments-not-offered");
  // The land held after buying is not asked for here, so it is never judged.
  if (bank.maxAcresAfter !== null) notChecked.push("land-after-buying");
  return { problems, notChecked };
}

/**
 * Leasing and buying the same ground over the same years. With a loan those are the loan's years, so that every
 * instalment is in the sum; without one, the years asked. The bought land is still owned at the end: its value is
 * not forecast. A side whose figure is missing is null.
 */
function leaseOrBuy(input) {
  const { areaSqm, rentInrPerYear: rent, priceInr: price, loan, years: asked } = input || {};
  const terms = termsOf(loan);
  const years = terms ? terms.tenureYears : asked;
  if (!above0(areaSqm) || !above0(years) || years > 99) return { years: 0, lease: null, buy: null };
  const lease = amount(rent) ? { atStart: 0, perYear: rent, inAll: rent * years } : null;
  let buy = null;
  if (loan === undefined || loan === null) {
    if (amount(price) && price > 0) buy = { atStart: price, perYear: 0, inAll: price, landStillOwned: true };
  } else {
    const figures = figuresOf(price, loan);
    if (figures) {
      // A normal year is one after the moratorium.
      const inAYear = Math.min(figures.periodsPerYear, figures.terms.tenureYears * figures.periodsPerYear - figures.moratoriumPeriods);
      buy = { atStart: figures.margin, perYear: figures.installment * inAYear, inAll: figures.margin + figures.totalPaidByFarmer, landStillOwned: true };
    }
  }
  return { years, lease, buy };
}

/** What to say about the leased ground, as ids and numbers. `schemes` are ids or the verdicts of computeSchemes. */
function landWarnings(input) {
  const { parts, state, shedLoanYears, schemes } = input || {};
  const leases = Array.isArray(parts) ? parts.filter((part) => part && part.kind === "lease") : [];
  if (leases.length === 0) return [];
  const known = leases.map((part) => part.leaseYears).filter(above0);
  const leaseYears = known.length ? Math.min(...known) : null;
  const maharashtra = typeof state === "string" && state.trim() === "Maharashtra";
  const warnings = [];
  if (known.length < leases.length) warnings.push({ id: "lease-years-missing", vars: {} });
  if (leaseYears !== null) {
    if (above0(shedLoanYears) && leaseYears < shedLoanYears) warnings.push({ id: "lease-shorter-than-loan", vars: { leaseYears, loanYears: shedLoanYears } });
    for (const each of Array.isArray(schemes) ? schemes : []) {
      const scheme = typeof each === "string" ? each : each && each.status !== "not-eligible" ? each.id : null;
      if (typeof scheme !== "string" || !Object.prototype.hasOwnProperty.call(RULES.schemeLeaseYears, scheme)) continue;
      const askedYears = RULES.schemeLeaseYears[scheme];
      if (leaseYears < askedYears) warnings.push({ id: "lease-shorter-than-scheme", vars: { leaseYears, askedYears, scheme } });
    }
  }
  warnings.push({ id: "lease-build-permission", vars: maharashtra ? { rule: "mh-lease-structures" } : {} });
  if (maharashtra) {
    warnings.push({ id: "lease-mh-written-registered", vars: { rule: "mh-lease-registered" } });
    warnings.push({ id: "lease-mh-tribal-collector", vars: { rule: "mh-lease-tribal" } });
    warnings.push({ id: "lease-mh-scheduled-area", vars: { rule: "mh-lease-scheduled-area" } });
  } else warnings.push({ id: "lease-other-state", vars: {} });
  return warnings;
}

/**
 * The price a kg or an egg must fetch, as src/lib/farmTotals.ts landBreakEven has it: with one house the money of the
 * land is in it, never below 0; with several it is the open house's own.
 */
function landBreakEven({ returns, farm }) {
  const { breakEvenPrice: own, product, eggsPerYear, kgSoldPerYear } = returns;
  const units = product === "eggs" ? eggsPerYear : kgSoldPerYear;
  if (own === null || !farm?.land || farm.kinds.length > 0 || !(units > 0)) return own;
  const { cropProfitInrPerYear, manureKeptInrPerYear, rentInrPerYear } = farm.land;
  return Math.max(0, own - (cropProfitInrPerYear - manureKeptInrPerYear - rentInrPerYear) / units);
}

module.exports = { landBreakEven, LAND_RULES, LAND_LOAN_BANKS, termsFit, landLoan, highestRent, bankFit, leaseOrBuy, landWarnings };
