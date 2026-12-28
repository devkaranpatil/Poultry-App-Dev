// What leased or bought land costs, and what to watch for. The same arithmetic as src/lib/landCost.ts (a test keeps
// the two equal). The rules and their sources are in shared/land-rules.json. Money or a figure that is missing,
// negative or not finite gives 0 or null. No price, rent or value of land is forecast.

const RULES = require("../../../shared/land-rules.json");

const SQM_PER_ACRE = 4046.86;
const PERIODS_PER_YEAR = { monthly: 12, quarterly: 4, "half-yearly": 2 };
// Above this a number is no longer money, and sums of it could stop being finite.
const MAX_MONEY = Number.MAX_SAFE_INTEGER;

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
  if (!numbers.every((n) => Number.isFinite(n) && n >= 0) || !Object.prototype.hasOwnProperty.call(PERIODS_PER_YEAR, frequency)) return null;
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

/** The loan on a bought piece of land; null without a price and loan terms. */
function landLoan(part) {
  return part && part.kind === "buy" ? figuresOf(part.priceInr, part.loan) : null;
}

/** The most a year's rent for one acre can be: 0 when the farm cannot pay any rent, null when a figure is missing. */
function highestRent(input) {
  const { annualProfitBeforeRent: profit, shedInstalmentsPerYear: instalments, areaSqm } = input || {};
  if (!Number.isFinite(profit) || Math.abs(profit) > MAX_MONEY || !amount(instalments) || !above0(areaSqm)) return null;
  const rent = (profit - instalments) / (areaSqm / SQM_PER_ACRE);
  if (!Number.isFinite(rent)) return null;
  return rent > 0 ? rent : 0;
}

/** Which of a bank's own limits a land loan goes past; empty for an unknown bank or a figure that is missing. */
function bankFit(bankId, asked) {
  const bank = LAND_LOAN_BANKS.find((each) => each.id === bankId);
  const { loanInr, years, moratoriumMonths, marginPct } = asked || {};
  if (!bank || !amount(loanInr) || loanInr === 0 || !above0(years) || !amount(moratoriumMonths) || !amount(marginPct) || marginPct > 100) return [];
  const past = [];
  if (bank.maxInr !== null && loanInr > bank.maxInr) past.push("over-max");
  const noMargin = bank.noMarginUpToInr !== null && loanInr <= bank.noMarginUpToInr;
  if (!noMargin && marginPct < bank.marginPct) past.push("margin-too-small");
  if (years < bank.minYears || years > bank.maxYears) past.push("years-outside");
  if (moratoriumMonths > bank.maxHolidayMonths) past.push("holiday-too-long");
  return past;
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
  } else warnings.push({ id: "lease-other-state", vars: {} });
  return warnings;
}

module.exports = { LAND_RULES, LAND_LOAN_BANKS, landLoan, highestRent, bankFit, leaseOrBuy, landWarnings };
