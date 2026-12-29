import { useState } from 'react';
import { useI18n } from '@/context/I18nContext';
import { Button } from '@/app/ui/Button';
import type { FarmAction } from '@/lib/farmActions';
import { areaWords } from '@/lib/farmLand';
import { farmTotals } from '@/lib/farmTotals';
import { formatINR, formatNumber } from '@/lib/format';
import { LAND_RANGES } from '@/lib/houseRules';
import { highestRent } from '@/lib/landCost';
import { landMissing } from '@/lib/landMissing';
import { LandMissingNote } from '@/app/ui/LandMissingNote';
import { mostBirds } from '@/lib/landFit';
import { SQFT_PER_SQM, spaceFor, sqftPerBird } from '@/lib/flock';
import { computeLoanPlan, type LoanTerms } from '@/lib/loan';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { birdsOnFarm, houses } from '@/lib/shedGroups';
import { calculateFarm } from '@/services/calculation.service';
import { DIMENSION_LIMITS, type CalculationResult, type FarmConfig } from '@/types/farm';
import type { LandPart, MostBirds } from '@/types/land';
import { FigureField } from './FigureField';
import { yearsWords } from '@/app/ui/landYear';
import { UNITS, type Unit } from './landFigures';

interface LandWaysProps {
  result: CalculationResult;
  /** Ground that is short for the sheds; 0 when they fit or the shape alone is in the way. */
  missingSqm: number;
  /** The ground is enough, its shape is not: no more of it is offered. */
  shape: boolean;
  unit: Unit;
  config: FarmConfig;
  assumptions: PoultryAssumptions;
  loanTerms: LoanTerms;
  onAddPiece: (kind: LandPart['kind'], areaSqm: number, more: boolean, money: Partial<LandPart>) => string | null;
  apply: (actions: FarmAction[]) => string | null;
}

const CARD = 'space-y-2 rounded-card border border-border bg-card p-4';

/** What can be done when land is short, side by side, and the most rent the farm can pay. Nothing is chosen. */
export function LandWays({ result, missingSqm, shape, unit, config, assumptions, loanTerms, onAddPiece, apply }: LandWaysProps) {
  const { t } = useI18n();
  const totals = farmTotals(result);
  const { returns, land } = totals;
  const profit = returns.annualProfit;
  const rentNow = land?.rentInrPerYear ?? 0;
  const leasedSqm = (config.land?.parts ?? []).reduce((sum, part) => sum + (part.kind === 'lease' ? part.areaSqm : 0), 0);
  const rentSqm = leasedSqm || missingSqm;
  // The loan's instalments in a normal year, after the months before repaying starts.
  const plan = computeLoanPlan(returns.capitalCost, returns.subsidyAmount, returns, loanTerms);
  const repaying = plan.terms.tenureYears * plan.periodsPerYear - plan.moratoriumPeriods;
  const instalments = plan.installment * Math.min(plan.periodsPerYear, repaying);
  const perAcre = rentSqm > 0 ? highestRent({ annualProfitBeforeRent: profit + rentNow, shedInstalmentsPerYear: instalments, areaSqm: rentSqm }) : null;
  const rentUnit: Unit = unit === 'sqft' ? 'acres' : unit;

  return (
    <>
      {/* With several houses the table above has said it. */}
      {totals.kinds.length > 0 ? null : <LandMissingNote land={config.land} />}
      {profit <= 0 && (missingSqm > 0 || (config.land?.parts?.length ?? 0) > 0) ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-copy-16 font-semibold text-destructive">{t('land.cost.losing')}</p>
      ) : null}
      {missingSqm > 0 || shape ? (
        <div data-testid="land-ways" className="space-y-3">
          <p className="text-copy-17 font-semibold" role="status">{shape ? t('land.cost.shortShape') : t('land.cost.short', { area: areaWords(missingSqm, t) })}</p>
          <div>
            <h3 className="font-display text-xl font-bold">{t('land.cost.ways')}</h3>
            <p className="text-copy-15 text-muted-foreground">{t('land.cost.waysHint')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <FewerBirds config={config} assumptions={assumptions} apply={apply} />
            {shape ? null : (
              <>
                <LeaseWay missingSqm={missingSqm} profit={profit} full={(config.land?.parts?.length ?? 0) >= 3} onAddPiece={onAddPiece} />
                <BuyWay missingSqm={missingSqm} totals={totals} unpriced={landMissing(config.land).prices > 0} full={(config.land?.parts?.length ?? 0) >= 3} onAddPiece={onAddPiece} />
              </>
            )}
          </div>
        </div>
      ) : null}
      {perAcre === null ? null : (
        <div data-testid="highest-rent" className={CARD}>
          <h3 className="font-display text-lg font-bold">{t('land.cost.highest')}</h3>
          {perAcre === 0 ? (
            <p className="text-copy-17 font-semibold text-destructive">{t('land.cost.noRent')}</p>
          ) : (
            <>
              <p className="text-copy-17 font-semibold">{t('land.cost.highestLine', { money: formatINR((perAcre * UNITS[rentUnit]) / UNITS.acres), unit: t(`land.screen.one.${rentUnit}`) })}</p>
              <p className="text-copy-15">{t('land.cost.highestWhole', { area: areaWords(rentSqm, t), money: formatINR((perAcre * rentSqm) / UNITS.acres) })}</p>
            </>
          )}
          <p className="text-copy-14 text-muted-foreground">{t('land.cost.highestHow')}</p>
        </div>
      )}
    </>
  );
}

function Left({ profit }: { profit: number }) {
  const { t } = useI18n();
  return (
    <p className={profit < 0 ? 'text-copy-17 font-semibold text-destructive' : 'text-copy-17 font-semibold'}>
      {t(profit < 0 ? 'land.cost.lostYear' : 'land.cost.leftYear', { money: formatINR(Math.abs(profit)) })}
    </p>
  );
}

type Fewer = { state: 'idle' | 'working' | 'failed' | 'offline' } | { state: 'done'; profit: number };

/** The most sheds found, made shorter until they hold no more than the birds there are now. */
function shedsFor(birds: number, found: MostBirds, kind: Pick<FarmConfig, 'birdType' | 'housingSystem' | 'stockingDensity'>): MostBirds | null {
  const space = Math.max(sqftPerBird(kind.birdType, kind.housingSystem)!, spaceFor(kind.birdType, kind.housingSystem, kind.stockingDensity)!);
  for (let shedCount = found.shedCount; shedCount > 0; shedCount -= 1) {
    const each = Math.floor(birds / shedCount);
    const length = Math.min(found.length, Math.floor((((each + 1) * space - 1e-6) / (found.width * SQFT_PER_SQM)) * 10) / 10);
    const held = shedCount * Math.floor((length * found.width * SQFT_PER_SQM) / space + 1e-9);
    if (length >= DIMENSION_LIMITS.length.min && held > 0 && held <= birds) return { ...found, shedCount, length, birds: held };
  }
  return null;
}

/** The most birds that the land there is holds, and the year the server works out for them. */
function FewerBirds({ config, assumptions, apply }: { config: FarmConfig; assumptions: PoultryAssumptions; apply: LandWaysProps['apply'] }) {
  const { t } = useI18n();
  const [asked, setAsked] = useState<{ for: string; answer: Fewer }>({ for: '', answer: { state: 'idle' } });
  const { birdType, housingSystem, stockingDensity, land } = config;
  const single = houses(config).length === 1;
  const found: MostBirds | null = single && land ? mostBirds(land, { birdType, housingSystem, stockingDensity }) : null;
  // Land that holds today's birds in sheds of another size: sheds for those birds, never for more.
  const have = birdsOnFarm(config);
  const enough = found !== null && found.birds >= have;
  const most = enough ? shedsFor(have, found, { birdType, housingSystem, stockingDensity }) : found;
  // An answer belongs to the farm and the prices it was asked for.
  const key = JSON.stringify([config, assumptions]);
  const [refused, setRefused] = useState<string | null>(null);
  const answer: Fewer = asked.for === key ? asked.answer : { state: 'idle' };
  const work = async (found: MostBirds) => {
    setAsked({ for: key, answer: { state: 'working' } });
    try {
      const smaller = await calculateFarm({ ...config, length: found.length, width: found.width, shedCount: found.shedCount }, assumptions);
      setAsked({ for: key, answer: { state: 'done', profit: farmTotals(smaller).returns.annualProfit } });
    } catch {
      setAsked({ for: key, answer: { state: navigator.onLine ? 'failed' : 'offline' } });
    }
  };

  return (
    <div data-testid="way-fewer" role="group" aria-labelledby="way-fewer-title" className={CARD}>
      <h4 id="way-fewer-title" className="font-display text-lg font-bold">
        {!enough || !most ? t('land.cost.wayFewer') : most.birds < have ? t('land.cost.anotherSizeFew', { birds: formatNumber(most.birds) }) : t('land.cost.anotherSize')}
      </h4>
      {!single ? (
        <p className="text-copy-15">{t('land.cost.fewerMany')}</p>
      ) : !most ? (
        <p className="text-copy-15">{t('land.cost.fewerNone')}</p>
      ) : (
        <>
          {enough ? null : <p className="text-copy-16">{t('land.cost.fewerBirds', { birds: formatNumber(most.birds) })}</p>}
          {answer.state === 'done' ? (
            <>
              <Left profit={answer.profit} />
              <Button
                kind="plain"
                className="w-full"
                onClick={() => setRefused(apply([{ action: 'length', to: most.length }, { action: 'width', to: most.width }, { action: 'sheds', to: most.shedCount }]))}
              >
                {t('land.cost.takeFewer')}
              </Button>
            </>
          ) : (
            <Button kind="plain" className="w-full" disabled={answer.state === 'working'} onClick={() => void work(most)}>
              {t(answer.state === 'working' ? 'land.cost.working' : 'land.cost.work')}
            </Button>
          )}
          {refused ? <p role="alert" className="text-copy-15 font-semibold text-destructive">{refused}</p> : null}
          {answer.state === 'failed' || answer.state === 'offline' ? (
            <p role="alert" className="text-copy-15 font-semibold text-destructive">{t(answer.state === 'offline' ? 'land.cost.offline' : 'land.cost.workFailed')}</p>
          ) : null}
        </>
      )}
    </div>
  );
}

function LeaseWay({ missingSqm, profit, full, onAddPiece }: { missingSqm: number; profit: number; full: boolean; onAddPiece: LandWaysProps['onAddPiece'] }) {
  const { t } = useI18n();
  const [rent, setRent] = useState<number | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div data-testid="way-lease" role="group" aria-labelledby="way-lease-title" className={CARD}>
      <h4 id="way-lease-title" className="font-display text-lg font-bold">{t('land.cost.wayLease', { area: areaWords(missingSqm, t) })}</h4>
      <FigureField id="way-lease-rent" label={t('land.cost.rent')} value={rent} range={LAND_RANGES.money} onFinish={(figure) => (setRent(figure ?? undefined), null)} />
      {rent === undefined ? (
        <p className="text-copy-15">{t('land.cost.leaseAsk')}</p>
      ) : (
        <>
          <Left profit={profit - rent} />
          {full ? (
            <p className="text-copy-15">{t('land.cost.full', { max: 3 })}</p>
          ) : (
            <Button kind="plain" className="w-full" onClick={() => setProblem(onAddPiece('lease', missingSqm, true, { rentInrPerYear: rent }))}>
              {t('land.cost.addThis')}
            </Button>
          )}
        </>
      )}
      {problem ? <p role="alert" className="text-copy-15 font-semibold text-destructive">{problem}</p> : null}
    </div>
  );
}

function BuyWay({ missingSqm, totals, unpriced, full, onAddPiece }: { unpriced: boolean; missingSqm: number; totals: ReturnType<typeof farmTotals>; full: boolean; onAddPiece: LandWaysProps['onAddPiece'] }) {
  const { t } = useI18n();
  const [price, setPrice] = useState<number | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const { annualProfit, netInvestment } = totals.returns;
  return (
    <div data-testid="way-buy" role="group" aria-labelledby="way-buy-title" className={CARD}>
      <h4 id="way-buy-title" className="font-display text-lg font-bold">{t('land.cost.wayBuy', { area: areaWords(missingSqm, t) })}</h4>
      <FigureField id="way-buy-price" label={t('land.cost.price')} value={price} range={LAND_RANGES.money} onFinish={(figure) => (setPrice(figure ?? undefined), null)} />
      {price === undefined ? (
        <p className="text-copy-15">{t('land.cost.buyAsk')}</p>
      ) : (
        <>
          <Left profit={annualProfit} />
          <p className="text-copy-15">{t('land.cost.payStart', { money: formatINR(price) })}</p>
          {/* Nothing cheerful on a losing farm. */}
          {annualProfit > 0 && !unpriced ? (
            <p className="text-copy-15">{t('land.cost.paysBack', { years: yearsWords(formatNumber((netInvestment + (totals.land?.priceInr ?? 0) + price) / annualProfit), t) })}</p>
          ) : null}
          {full ? (
            <p className="text-copy-15">{t('land.cost.full', { max: 3 })}</p>
          ) : (
            <Button kind="plain" className="w-full" onClick={() => setProblem(onAddPiece('buy', missingSqm, true, { priceInr: price }))}>
              {t('land.cost.addThis')}
            </Button>
          )}
        </>
      )}
      {problem ? <p role="alert" className="text-copy-15 font-semibold text-destructive">{problem}</p> : null}
    </div>
  );
}
