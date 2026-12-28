import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useI18n } from '@/context/I18nContext';
import { birdsKept, isMixed } from '@/lib/shedGroups';
import { farmFinancials } from '@/hooks/useFarmWorkspace';
import { farmTotals } from '@/lib/farmTotals';
import { landMissing } from '@/lib/landMissing';
import { LandMissingNote } from '@/app/ui/LandMissingNote';
import { formatINRCompact, formatNumber } from '@/lib/format';
import { computeLoanPlan, poultryLoanTerms, type LoanTerms } from '@/lib/loan';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { cn } from '@/lib/utils';
import { compareDesign, type DesignChange, type DesignComparison } from '@/services/calculation.service';
import {
  BIRD_OPTIONS,
  HOUSING_FOR_BIRD,
  ROOF_SHEET_OPTIONS,
  feedingFor,
  isLayerBird,
  optionKey,
  type CalculationResult,
  type FarmConfig,
} from '@/types/farm';

type Kind = 'birds' | 'housingSystem' | 'farmingModel' | 'birdType' | 'feedingSystem' | 'roofSheet';

const LABEL_GROUP: Record<Exclude<Kind, 'birds'>, string> = {
  housingSystem: 'housing',
  farmingModel: 'farming',
  birdType: 'bird',
  feedingSystem: 'feeding',
  roofSheet: 'roofSheet',
};

/** The other values a change can take: only ones that fit this farm, never the one it has. */
function choicesFor(kind: Exclude<Kind, 'birds'>, config: FarmConfig): string[] {
  const all: Record<Exclude<Kind, 'birds'>, string[]> = {
    housingSystem: HOUSING_FOR_BIRD[config.birdType],
    farmingModel: isLayerBird(config.birdType) ? [] : ['independent', 'contract'],
    birdType: BIRD_OPTIONS.map((option) => option.value).filter((bird) => !birdsKept(config).includes(bird)),
    feedingSystem: feedingFor(config.birdType),
    roofSheet: ROOF_SHEET_OPTIONS.map((option) => option.value).filter((sheet) => sheet !== 'thatch' || config.housingSystem === 'backyard'),
  };
  return all[kind].filter((value) => value !== (config as unknown as Record<string, unknown>)[kind]);
}

/** The shed fields that make up a design, which "Use this design" copies into the farm. */
const DESIGN_FIELDS = ['length', 'width', 'birdType', 'housingSystem', 'farmingModel', 'feedingSystem', 'roofSheet', 'sideWalls', 'frameMaterial'] as const;

interface DesignCompareProps {
  config: FarmConfig;
  assumptions: PoultryAssumptions;
  result: CalculationResult;
  loanTerms: LoanTerms;
  /** Takes the other design into the farm; the farm then works out its own figures. Not offered when absent. */
  onUseDesign?: (patch: Partial<FarmConfig>) => void;
}

/**
 * Item 13 of docs/next-steps.md: the farm beside one other design (1,000 or 5,000 birds, an open or a controlled
 * shed, independent or contract), with cost, loan, profit and payback for both. The server builds the other design
 * by the what-if rules; the loan is worked out here for both, as the Loan page does.
 */
export function DesignCompare({ config, assumptions, result, loanTerms, onUseDesign }: DesignCompareProps) {
  const { t } = useI18n();
  const kinds: Kind[] = (['birds', 'housingSystem', 'farmingModel', 'birdType', 'feedingSystem', 'roofSheet'] as const).filter(
    (kind) => kind === 'birds' || choicesFor(kind, config).length > 0
  );
  const [kind, setKind] = useState<Kind>('birds');
  const [birds, setBirds] = useState(() => String(Math.max(100, Math.round((result.flock.birds * 2) / 100) * 100)));
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [other, setOther] = useState<DesignComparison | null>(null);

  const options = kind === 'birds' ? [] : choicesFor(kind, config);
  const value = kind === 'birds' ? birds : options.includes(choice) ? choice : options[0] ?? '';

  const run = async () => {
    const change: DesignChange = kind === 'birds' ? { birds: Math.round(Number(birds)) } : { [kind]: value };
    setBusy(true);
    setError(null);
    try {
      setOther(await compareDesign(config, assumptions, change));
    } catch (err) {
      setOther(null);
      setError(t('designCompare.failed', { reason: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  };

  const loans = useMemo(() => {
    const plan = (r: CalculationResult, terms: LoanTerms) => computeLoanPlan(r.returns.capitalCost, r.returns.subsidyAmount, r.returns, terms);
    if (!other) return null;
    // Another bird has its own loan terms, as the farm sets them when the bird changes.
    const otherTerms = other.config.birdType === config.birdType || isMixed(config) ? loanTerms : poultryLoanTerms(other.config.birdType);
    return { mine: plan(result, loanTerms), theirs: plan(other.result, otherTerms) };
  }, [other, result, loanTerms, config]);

  const payback = (years: number | null) => (years === null ? t('returns.noPayback') : t('returns.paybackYears', { years: formatNumber(years) }));
  const breakEven = (r: CalculationResult) => {
    const price = farmFinancials(r).breakEvenPrice;
    if (price === null) return '–';
    const key = r.returns.product === 'eggs' ? 'returns.perEgg' : r.assumptions.farmingModel === 'contract' ? 'returns.perKgCharge' : 'returns.perKg';
    return t(key, { price: formatNumber(price) });
  };

  // With one house the land's money is in each year; with several these are the open house's own figures.
  const mine = farmFinancials(result);
  const theirs = other ? farmFinancials(other.result) : null;
  const { land, kinds: houseKinds } = farmTotals(result);
  const unpriced = landMissing(config.land).prices > 0;
  const landPrice = houseKinds.length === 0 ? (land?.priceInr ?? 0) : 0;
  const withLand = (year: typeof mine) => unpriced ? t('land.cost.noPriceNoNumber') : payback(year.annualProfit > 0 ? (year.netInvestment + landPrice) / year.annualProfit : null);
  const rows: Array<{ label: string; mine: string; theirs: string; better?: 'mine' | 'theirs' | null }> =
    other && loans
      ? [
          { label: t('designCompare.rowBirds'), mine: formatNumber(result.flock.birds), theirs: formatNumber(other.result.flock.birds) },
          {
            label: t('designCompare.rowSize'),
            mine: `${formatNumber(config.length)} × ${formatNumber(config.width)} m`,
            theirs: `${formatNumber(other.config.length)} × ${formatNumber(other.config.width)} m`,
          },
          { label: t('designCompare.rowBuild'), mine: formatINRCompact(result.cost.capitalCost), theirs: formatINRCompact(other.result.cost.capitalCost) },
          { label: t('designCompare.rowSubsidy'), mine: formatINRCompact(result.returns.subsidyAmount), theirs: formatINRCompact(other.result.returns.subsidyAmount) },
          { label: t('designCompare.rowLoan'), mine: formatINRCompact(loans.mine.loanAmount), theirs: formatINRCompact(loans.theirs.loanAmount) },
          { label: t('designCompare.rowOwn'), mine: formatINRCompact(loans.mine.margin), theirs: formatINRCompact(loans.theirs.margin) },
          {
            label: t('designCompare.rowProfit'),
            mine: formatINRCompact(mine.annualProfit),
            theirs: formatINRCompact(theirs!.annualProfit),
            better: mine.annualProfit === theirs!.annualProfit ? null : theirs!.annualProfit > mine.annualProfit ? 'theirs' : 'mine',
          },
          { label: t('designCompare.rowPayback'), mine: payback(mine.paybackYears), theirs: payback(theirs!.paybackYears) },
          ...(houseKinds.length === 0 && (landPrice > 0 || unpriced) ? [{ label: t('land.cost.landPayback'), mine: withLand(mine), theirs: withLand(theirs!) }] : []),
          { label: t('designCompare.rowBreakEven'), mine: breakEven(result), theirs: breakEven(other.result) },
        ]
      : [];
  const familyChanged = Boolean(other && (other.config.birdType !== config.birdType || other.config.farmingModel !== config.farmingModel));

  const take = () => {
    if (!other || !onUseDesign) return;
    const patch: Partial<FarmConfig> = {};
    for (const field of DESIGN_FIELDS) (patch as Record<string, unknown>)[field] = other.config[field];
    onUseDesign(patch);
    setOther(null);
  };

  return (
    <section className="space-y-4 rounded-card border border-border bg-card p-4 shadow-soft" data-testid="design-compare">
      <div>
        <h2 className="font-display text-lg font-extrabold leading-snug text-foreground">{t('designCompare.title')}</h2>
        <p className="mt-1 text-copy-15 leading-relaxed text-muted-foreground">{t('designCompare.hint')}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1.5 text-copy-14 font-medium text-foreground">
          <span id="compare-what">{t('designCompare.what')}</span>
          <Select
            value={kind}
            onValueChange={(next) => {
              setKind(next as Kind);
              setOther(null);
              setError(null);
            }}
          >
            <SelectTrigger aria-labelledby="compare-what">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {kinds.map((item) => (
                <SelectItem key={item} value={item}>
                  {t(`designCompare.kind.${item}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 text-copy-14 font-medium text-foreground">
          <span id="compare-to">{t('designCompare.to')}</span>
          {kind === 'birds' ? (
            <Input
              type="number"
              inputMode="numeric"
              min={10}
              max={200000}
              step={100}
              value={birds}
              onChange={(event) => setBirds(event.target.value)}
              aria-labelledby="compare-to"
            />
          ) : (
            <Select value={value} onValueChange={setChoice}>
              <SelectTrigger aria-labelledby="compare-to">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(optionKey(LABEL_GROUP[kind], option))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <Button type="button" onClick={() => void run()} disabled={busy || !value || (kind === 'birds' && !(Number(birds) >= 10))}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          {busy ? t('designCompare.working') : t('designCompare.run')}
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-copy-14 text-destructive">
          {error}
        </p>
      ) : null}

      {rows.length ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-copy-14" data-testid="compare-table">
              <thead>
                <tr className="border-b border-border text-left text-label-13 text-muted-foreground">
                  <td className="py-2 pr-2" />
                  <th className="py-2 pr-2 text-right font-semibold" scope="col">
                    {t('designCompare.yours')}
                  </th>
                  <th className="py-2 text-right font-semibold" scope="col">
                    {t('designCompare.other')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label} className="border-b border-border/60 last:border-0">
                    <th scope="row" className="py-2 pr-2 text-left font-medium text-muted-foreground">
                      {row.label}
                    </th>
                    <td className={cn('kpi-value py-2 pr-2 text-right', row.better === 'mine' && 'text-primary')}>{row.mine}</td>
                    <td className={cn('kpi-value py-2 text-right', row.better === 'theirs' && 'text-primary')}>{row.theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <LandMissingNote land={config.land} />
          {houseKinds.length > 0 && land ? <p className="text-label-13 text-muted-foreground">{t('land.cost.notInPrice')}</p> : null}
          {familyChanged ? <p className="text-label-13 text-muted-foreground">{t('designCompare.defaultsNote')}</p> : null}
          {onUseDesign ? (
            <Button type="button" variant="outline" onClick={take}>
              {t('designCompare.use')}
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
