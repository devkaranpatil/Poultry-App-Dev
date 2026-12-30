import { monthsWords, yearsWords } from '@/app/ui/landYear';
import { useI18n } from '@/context/I18nContext';
import { SourceNote } from '@/app/ui/Marks';
import { formatINR, formatNumber } from '@/lib/format';
import { LAND_LOAN_BANKS, bankFit, landLoan, loanUnknown } from '@/lib/landCost';
import { computeLoanPlan, type LoanPlan, type LoanTerms } from '@/lib/loan';
import type { MoneyYear } from '@/types/farm';
import type { LandPart } from '@/types/land';
import { termsProblem } from './landFigures';

/** The instalments of a year after the months before repaying starts. */
const normalYear = (plan: LoanPlan) => plan.installment * Math.min(plan.periodsPerYear, plan.terms.tenureYears * plan.periodsPerYear - plan.moratoriumPeriods);

/**
 * The farm's money against both loans in the weakest year that earns (null: nothing to pay), and what falls due in the
 * years before the first sales, as a layer's first: no cover is worked out for those, the money itself is told.
 */
function bothCover(shed: LoanPlan, land: LoanPlan[], yearCash: number): { cover: number | null; beforeSales: number } {
  const plans = [shed, ...land];
  const count = Math.max(...plans.map((plan) => plan.years.length));
  const covers: number[] = [];
  let beforeSales = 0;
  for (let year = 0; year < count; year += 1) {
    const paid = plans.reduce((sum, plan) => sum + (plan.years[year]?.debtService ?? 0), 0);
    const cash = shed.years[year]?.farmCash ?? yearCash;
    if (!(paid > 0.005)) continue;
    // A farm that earns nothing in any year has no such years: it is short.
    if (cash === 0 && yearCash > 0) beforeSales += paid;
    else covers.push(cash / paid);
  }
  return { cover: covers.length ? Math.round(Math.min(...covers) * 100) / 100 : null, beforeSales };
}

/** The loan for land under the sheds' loan: its instalments, both together, and what the banks ask. */
export function LandLoan({ parts, returns, shedTerms }: { parts: LandPart[]; returns: MoneyYear; shedTerms: LoanTerms }) {
  const { t } = useI18n();
  const bought = parts.map((part, index) => ({ part, n: index + 1, plan: landLoan(part) })).filter((each) => each.part.kind === 'buy');
  if (bought.length === 0) return null;
  const shed = computeLoanPlan(returns.capitalCost, returns.subsidyAmount, returns, shedTerms);
  // Terms that do not go together give no plan: the sums would change them without saying.
  const wrongOf = (part: LandPart) => (part.kind === 'buy' && part.loan ? termsProblem(part.loan, t) : null);
  const anyWrong = bought.some((each) => wrongOf(each.part));
  const loans = anyWrong ? [] : bought.flatMap((each) => (each.plan && each.plan.loanAmount > 0 ? [{ ...each, plan: each.plan }] : []));
  // One loan that cannot be worked out leaves no true sum of them all.
  const partial = parts.some(loanUnknown);
  const landYear = loans.reduce((sum, each) => sum + normalYear(each.plan), 0);
  const sameOften = loans.every((each) => each.plan.terms.frequency === shed.terms.frequency);
  const landOnce = loans.reduce((sum, each) => sum + each.plan.installment, 0);
  const { cover, beforeSales } = bothCover(shed, loans.map((each) => each.plan), returns.annualRevenue - returns.annualOperatingCost);

  return (
    <section data-testid="land-loan" aria-labelledby="land-loan-title" className="space-y-4">
      <h2 id="land-loan-title" className="text-base font-semibold">{t('land.cost.loan.title')}</h2>
      {bought.map(({ part, n, plan }) =>
        wrongOf(part) ? (
          <p key={n} className="text-copy-15 font-semibold text-destructive">{`${t('land.cost.pieceBuy', { n })}. ${wrongOf(part)}`}</p>
        ) : !plan || plan.loanAmount === 0 ? (
          <p key={n} className="text-copy-15">
            {part.kind === 'buy' && part.priceInr !== undefined
              ? t('land.cost.loan.cash', { n, money: formatINR(part.priceInr) })
              : t(part.kind === 'buy' && part.loan ? 'land.cost.loan.needsPrice' : 'land.cost.loan.noPrice', { n })}
          </p>
        ) : (
          <div key={n} className="rounded-card border border-border bg-card p-4">
            <h3 className="font-semibold">{t('land.cost.pieceBuy', { n })}</h3>
            <dl className="mt-2 grid grid-cols-2 gap-3 text-copy-15">
              {[
                ['land.cost.loan.loan', formatINR(plan.loanAmount)],
                ['land.cost.loan.margin', formatINR(plan.margin)],
                ['land.cost.loan.instalment', `${formatINR(plan.installment)} ${t(`loan.per.${plan.terms.frequency}`)}`],
                ['land.cost.loan.interest', formatINR(plan.totalInterest)],
              ].map(([key, value]) => (
                <div key={key}>
                  <dt className="text-muted-foreground">{t(key)}</dt>
                  <dd className="font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-copy-14 text-muted-foreground">{t('land.cost.loan.terms', { years: yearsWords(plan.terms.tenureYears, t), months: monthsWords(plan.terms.moratoriumMonths, t) })}</p>
          </div>
        )
      )}

      {loans.length ? (
        <>
          <div data-testid="both-loans" className="space-y-1 rounded-card border border-primary/30 bg-accent/60 p-4">
            <h3 className="font-semibold">{t('land.cost.loan.both')}</h3>
            {partial ? (
              <p className="font-semibold">{t('land.cost.loan.bothNeeds')}</p>
            ) : (
              <>
                {sameOften ? (
                  <p>{t('land.cost.loan.bothInstalment', { shed: formatINR(shed.installment), land: formatINR(landOnce), sum: formatINR(shed.installment + landOnce), per: t(`loan.per.${shed.terms.frequency}`) })}</p>
                ) : null}
                <p>{t('land.cost.loan.bothYear', { shed: formatINR(normalYear(shed)), land: formatINR(landYear), sum: formatINR(normalYear(shed) + landYear) })}</p>
                {cover === null ? null : (
                  <p className={cover < 1 ? 'font-semibold text-destructive' : ''}>
                    {cover < 1 ? t('land.cost.loan.bothShort') : t('land.cost.loan.bothCover', { times: formatNumber(cover) })}
                  </p>
                )}
                {beforeSales > 0 ? <p>{t('land.cost.loan.beforeSales', { money: formatINR(beforeSales) })}</p> : null}
              </>
            )}
            {shed.minDscr === null ? null : <p className="text-copy-14 text-muted-foreground">{t('land.cost.loan.shedOnly')}</p>}
          </div>
          <Banks loans={loans} />
        </>
      ) : null}
    </section>
  );
}

function Banks({ loans }: { loans: Array<{ n: number; plan: LoanPlan }> }) {
  const { t } = useI18n();
  return (
    <div data-testid="land-banks" className="space-y-3">
      <h3 className="font-semibold">{t('land.cost.bank.title')}</h3>
      {LAND_LOAN_BANKS.map((bank) => (
        <div key={bank.id} className="space-y-2 rounded-card border border-border bg-card p-4 text-copy-15">
          <h4 className="text-copy-17 font-semibold">{bank.name}</h4>
          {bank.namesPoultry ? null : <p className="font-semibold">{t('land.cost.bank.noPoultry')}</p>}
          {loans.map(({ n, plan }) => {
            const { tenureYears, moratoriumMonths, loanSharePct, frequency } = plan.terms;
            const fit = bankFit(bank.id, { loanInr: plan.loanAmount, years: tenureYears, moratoriumMonths, marginPct: 100 - loanSharePct, frequency })!;
            const vars = { max: formatINR(bank.maxInr ?? 0), margin: bank.marginPct, min: bank.minYears, months: bank.maxHolidayMonths };
            return (
              <div key={n}>
                <p className="text-muted-foreground">{t('land.cost.bank.piece', { n })}</p>
                {fit.problems.length ? (
                  <ul className="list-disc pl-5 font-semibold text-destructive">
                    {fit.problems.map((problem) => (
                      <li key={problem}>{t(`land.cost.bank.${problem}`, problem === 'years-outside' ? { ...vars, max: bank.maxYears } : vars)}</li>
                    ))}
                  </ul>
                ) : (
                  <p>{t('land.cost.bank.nothingPast')}</p>
                )}
                {fit.notChecked.length ? <p>{t('land.cost.bank.notChecked', { list: fit.notChecked.map((limit) => t(`land.cost.bank.limit.${limit}`)).join(', ') })}</p> : null}
              </div>
            );
          })}
          <p className="font-semibold">{t('land.cost.bank.ask')}</p>
          <ul className="list-disc pl-5">
            {bank.ask.map((ask) => (
              <li key={ask}>{t(`land.cost.bank.ask.${ask}`)}</li>
            ))}
          </ul>
          <SourceNote source={{ ...bank.source, id: bank.id }} />
        </div>
      ))}
    </div>
  );
}
