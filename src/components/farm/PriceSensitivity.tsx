import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { useI18n } from '@/context/I18nContext';
import { clampAssumption } from '@/lib/inputLimits';
import { formatINRCompact, formatNumber } from '@/lib/format';
import type { PoultryAssumptions, PoultryReturns } from '@/lib/poultryFinance';
import { PRICE_STEP, paybackAt, priceFieldOf, priceRange, profitAt, profitPerRupee, type PriceField } from '@/lib/priceSensitivity';
import { cn } from '@/lib/utils';

interface PriceSensitivityProps {
  /** The figures as the server worked them out. */
  returns: PoultryReturns;
  /** The assumptions those figures were worked out with: the price the slider starts from. */
  resultAssumptions: PoultryAssumptions;
  /** The farm's current assumptions, which "Use this price" changes. */
  assumptions: PoultryAssumptions;
  onAssumptionsChange: (next: PoultryAssumptions) => void;
}

const PRICE_KEY: Record<PriceField, string> = { saleInrPerKg: 'returns.perKg', growingChargeInrPerKg: 'returns.perKgCharge', eggInr: 'returns.perEgg' };

/**
 * Item 12 of docs/next-steps.md: the plan's profit hangs on one price the farmer cannot fix, so a slider shows the
 * year's profit and payback at any price, with the break-even price and the plan's own price marked on the track.
 * Nothing changes in the plan until the farmer chooses "Use this price".
 */
export function PriceSensitivity(props: PriceSensitivityProps) {
  const field = priceFieldOf(props.returns, props.resultAssumptions);
  const base = Number((props.resultAssumptions as unknown as Record<string, number>)[field]);
  if (!Number.isFinite(base)) return null;
  // A new result (another price, another design) starts the slider again from the plan's price.
  return <PriceSlider key={`${field}:${base}:${props.returns.annualProfit}`} {...props} field={field} base={base} />;
}

function PriceSlider({ returns, assumptions, onAssumptionsChange, field, base }: PriceSensitivityProps & { field: PriceField; base: number }) {
  const { t } = useI18n();
  const [price, setPrice] = useState(base);
  const step = PRICE_STEP[field];
  const breakEven = returns.breakEvenPrice;
  const range = priceRange(field, base, breakEven);
  const profit = profitAt(returns, base, price);
  const payback = paybackAt(returns, profit);
  const priceText = (value: number) => t(PRICE_KEY[field], { price: formatNumber(value) });
  const at = (value: number) => `${Math.min(100, Math.max(0, ((value - range.min) / (range.max - range.min)) * 100))}%`;
  const changed = Math.abs(price - base) >= step / 2;
  const showBreakEven = breakEven !== null && breakEven > 0 && breakEven >= range.min && breakEven <= range.max;
  const eggs = returns.product === 'eggs';
  // Eggs move in ten paise, a kg in a rupee: the sentence names the change a farmer would actually see.
  const perStep = formatINRCompact(profitPerRupee(returns) * (eggs ? 0.1 : 1));

  return (
    <section className="space-y-4 rounded-card border border-border bg-card p-4 shadow-soft" data-testid="price-sensitivity">
      <div>
        <h2 className="font-display text-lg font-extrabold leading-snug text-foreground">{t('price.title')}</h2>
        <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{t('price.hint', { price: priceText(base) })}</p>
      </div>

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
          aria-label={`${t('price.title')}: ${t(`assumption.${field}`)}`}
          className="py-2"
        />
        <div className="relative h-10 text-[12px] text-muted-foreground" aria-hidden="true">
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
          <dt className="text-[13px] font-medium text-muted-foreground">{profit < 0 ? t('price.lossYear') : t('ws.profitYear')}</dt>
          <dd className={cn('kpi-value mt-1 text-lg', profit < 0 ? 'text-destructive' : 'text-primary')} data-testid="price-profit">
            {formatINRCompact(Math.abs(profit))}
          </dd>
        </div>
        <div className="rounded-card border border-border px-4 py-3">
          <dt className="text-[13px] font-medium text-muted-foreground">{t('returns.payback')}</dt>
          <dd className="kpi-value mt-1 text-lg text-foreground" data-testid="price-payback">
            {payback === null ? t('returns.noPayback') : t('returns.paybackYears', { years: formatNumber(payback) })}
          </dd>
        </div>
      </dl>

      <ul className="space-y-1 text-[14px] text-muted-foreground">
        {breakEven !== null && breakEven > 0 ? <li>{t('price.breakEvenLine', { price: priceText(breakEven) })}</li> : null}
        <li>{t(eggs ? 'price.perStepEgg' : 'price.perStepKg', { amount: perStep })}</li>
        {profit < 0 ? <li className="text-destructive">{t('price.loses')}</li> : null}
      </ul>

      {changed ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => onAssumptionsChange({ ...assumptions, [field]: clampAssumption(field, price) } as PoultryAssumptions)}>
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
