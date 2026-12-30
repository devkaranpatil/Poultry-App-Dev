import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { yearsWords } from '@/app/ui/landYear';
import { useI18n } from '@/context/I18nContext';
import { clampAssumption } from '@/lib/inputLimits';
import { formatINRCompact, formatNumber } from '@/lib/format';
import type { PoultryAssumptions, PoultryReturns } from '@/lib/poultryFinance';
import {
  PRICE_STEP,
  breakEvenAt,
  feedLeverAvailable,
  paybackAt,
  priceFieldOf,
  priceRange,
  profitAt,
  profitPerRupee,
  type Lever,
} from '@/lib/priceSensitivity';
import { cn } from '@/lib/utils';

interface PriceSensitivityProps {
  /** The figures as the server worked them out. */
  returns: PoultryReturns;
  /** The assumptions those figures were worked out with: the price the slider starts from. */
  resultAssumptions: PoultryAssumptions;
  /** The farm's current assumptions, which "Use this price" changes. */
  assumptions: PoultryAssumptions;
  onAssumptionsChange: (next: PoultryAssumptions) => void;
  /** The first batch's feed bill in the project cost (result.cost.workingCapital.feedCost): a dearer feed raises it. */
  firstBatchFeedCost?: number;
  /** The price of bought land, which the payback above leaves out. */
  landPriceInr?: number;
  /** Said beside the year's profit: what of the land is in no figure. */
  note?: ReactNode;
}

const PRICE_KEY: Record<Lever, string> = {
  saleInrPerKg: 'returns.perKg',
  growingChargeInrPerKg: 'returns.perKgCharge',
  eggInr: 'returns.perEgg',
  feedInrPerKg: 'returns.perKg',
};

const valueOf = (assumptions: PoultryAssumptions, lever: Lever) => Number((assumptions as unknown as Record<string, number>)[lever]);

/**
 * Item 12 of docs/next-steps.md: the plan's profit hangs on prices the farmer cannot fix, so a slider shows the
 * year's profit and payback at any selling price or feed price, with the break-even price and the plan's own price
 * marked on the track. Nothing changes in the plan until the farmer chooses "Use this price".
 */
export function PriceSensitivity(props: PriceSensitivityProps) {
  const { t } = useI18n();
  const sale = priceFieldOf(props.returns, props.resultAssumptions);
  const levers: Lever[] = feedLeverAvailable(props.returns, props.resultAssumptions) ? [sale, 'feedInrPerKg'] : [sale];
  const [chosen, setChosen] = useState<Lever>(sale);
  const lever = levers.includes(chosen) ? chosen : sale;
  const base = valueOf(props.resultAssumptions, lever);
  if (!Number.isFinite(base)) return null;

  const switcher =
    levers.length > 1 ? (
      <div className="inline-flex rounded-full border border-border p-0.5" role="group" aria-label={t('price.title')}>
        {levers.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={item === lever}
            onClick={() => setChosen(item)}
            className={cn(
              'min-h-9 rounded-full px-3.5 text-copy-14 font-semibold transition-colors',
              item === lever ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t(item === 'feedInrPerKg' ? 'price.leverFeed' : 'price.leverSale')}
          </button>
        ))}
      </div>
    ) : null;

  // A new result (another price, another design) or the other lever starts the slider again from the plan's value.
  return <PriceSlider key={`${lever}:${base}:${props.returns.annualProfit}`} {...props} lever={lever} base={base} switcher={switcher} />;
}

function PriceSlider({
  returns,
  assumptions,
  onAssumptionsChange,
  firstBatchFeedCost,
  landPriceInr = 0,
  note,
  lever,
  base,
  switcher,
}: PriceSensitivityProps & { lever: Lever; base: number; switcher: ReactNode }) {
  const { t } = useI18n();
  const [price, setPrice] = useState(base);
  const feed = lever === 'feedInrPerKg';
  const step = PRICE_STEP[lever];
  const breakEven = breakEvenAt(returns, lever, base);
  const range = priceRange(lever, base, breakEven);
  const profit = profitAt(returns, base, price, lever);
  const firstBatchFeedKg = feed && firstBatchFeedCost && base > 0 ? firstBatchFeedCost / base : 0;
  const dearerFeed = (price - base) * firstBatchFeedKg;
  const payback = paybackAt(returns, profit, dearerFeed);
  const priceText = (value: number) => t(PRICE_KEY[lever], { price: formatNumber(value) });
  const at = (value: number) => `${Math.min(100, Math.max(0, ((value - range.min) / (range.max - range.min)) * 100))}%`;
  const changed = Math.abs(price - base) >= step / 2;
  const showBreakEven = breakEven !== null && breakEven > 0 && breakEven >= range.min && breakEven <= range.max;
  const eggs = returns.product === 'eggs';
  // Eggs move in ten paise, a kg in a rupee: the sentence names the change a farmer would actually see.
  const perStep = formatINRCompact(Math.abs(profitPerRupee(returns, lever)) * (eggs && !feed ? 0.1 : 1));
  const perStepKey = feed ? 'price.perStepFeed' : eggs ? 'price.perStepEgg' : 'price.perStepKg';

  return (
    <section className="space-y-4 rounded-card border border-border bg-card p-4 shadow-soft" data-testid="price-sensitivity">
      <div>
        <h2 className="font-display text-lg font-extrabold leading-snug text-foreground">{t('price.title')}</h2>
        <p className="mt-1 text-copy-15 leading-relaxed text-muted-foreground">
          {t(feed ? 'price.hintFeed' : 'price.hint', { price: priceText(base) })}
        </p>
      </div>

      {switcher}

      <p className="kpi-value text-2xl text-foreground" aria-live="polite" data-testid="price-value">
        {priceText(price)}
      </p>

      <div className="space-y-1">
        <Slider
          min={range.min}
          max={range.max}
          step={step}
          value={[price]}
          onValueChange={([value]) => setPrice(value)}
          // Its own name: the typed price box below carries the price's plain label.
          aria-label={`${t('price.title')}: ${t(`assumption.${lever}`)}`}
          className="py-2"
        />
        <div className="relative h-10 text-label-12 text-muted-foreground" aria-hidden="true">
          {showBreakEven ? (
            <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap font-semibold text-destructive" style={{ left: at(breakEven) }}>
              ▲ {t('price.breakEvenMark')}
            </span>
          ) : null}
          <span className="absolute top-5 -translate-x-1/2 whitespace-nowrap font-semibold" style={{ left: at(base) }}>
            ▲ {t('price.yourMark')}
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-card border border-border px-4 py-3">
          <dt className="text-label-13 font-medium text-muted-foreground">{profit < 0 ? t('price.lossYear') : t('ws.profitYear')}</dt>
          <dd className={cn('kpi-value mt-1 text-lg', profit < 0 ? 'text-destructive' : 'text-primary')} data-testid="price-profit">
            {formatINRCompact(Math.abs(profit))}
          </dd>
        </div>
        <div className="rounded-card border border-border px-4 py-3">
          <dt className="text-label-13 font-medium text-muted-foreground">{t('returns.payback')}</dt>
          <dd className="kpi-value mt-1 text-lg text-foreground" data-testid="price-payback">
            {payback === null ? t('returns.noPayback') : t('returns.paybackYears', { years: formatNumber(payback) })}
          </dd>
          {landPriceInr > 0 && payback !== null ? (
            <dd className="mt-1 text-copy-14">
              {t('land.cost.paybackWithLand', { years: yearsWords(formatNumber((returns.netInvestment + dearerFeed + landPriceInr) / profit), t) })}
            </dd>
          ) : null}
        </div>
      </dl>

      {note}

      <ul className="space-y-1 text-copy-14 text-muted-foreground">
        {breakEven !== null && breakEven > 0 ? (
          <li>{t(feed ? 'price.breakEvenFeedLine' : 'price.breakEvenLine', { price: priceText(breakEven) })}</li>
        ) : null}
        <li>{t(perStepKey, { amount: perStep })}</li>
        {profit < 0 ? <li className="text-destructive">{t('price.loses')}</li> : null}
      </ul>

      {changed ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => onAssumptionsChange({ ...assumptions, [lever]: clampAssumption(lever, price) } as PoultryAssumptions)}>
            {t('price.use', { price: priceText(price) })}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setPrice(base)}>
            {t('price.back')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
