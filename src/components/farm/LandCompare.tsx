import { useState } from 'react';
import { yearsWords } from '@/app/ui/landYear';
import { useI18n } from '@/context/I18nContext';
import { formatINR } from '@/lib/format';
import { LAND_RANGES, areaTotal } from '@/lib/houseRules';
import { leaseOrBuy, type LandSide } from '@/lib/landCost';
import type { LandPart } from '@/types/land';
import { FigureField } from './FigureField';
import { LoanFields, type LoanDraft } from './LoanFields';
import { UNITS, areaRange, inUnit, type Unit } from './landFigures';

/** A price or a rent of 0 is one: nothing is paid. */
const FREE: LandSide = { atStart: 0, perYear: 0, inAll: 0 };

/** Leasing and buying the same ground, side by side, from typed figures. Nothing here changes the farm. */
export function LandCompare({ parts, missingSqm, unit }: { parts: LandPart[]; missingSqm: number; unit: Unit }) {
  const { t } = useI18n();
  const leases = parts.filter((part) => part.kind === 'lease');
  // The farm's own figures to begin with: the leased ground and its rent. No price is carried over to other ground.
  const [areaSqm, setAreaSqm] = useState<number | undefined>(() => areaTotal(leases) || missingSqm || parts[0]?.areaSqm);
  // A lease without its rent would make the sum too low for all the ground, so none is carried over then.
  const [rent, setRent] = useState<number | undefined>(() => {
    const rents = leases.map((part) => part.rentInrPerYear);
    return rents.length && rents.every((each) => each !== undefined) ? rents.reduce<number>((sum, each) => sum + each!, 0) : undefined;
  });
  const [price, setPrice] = useState<number | undefined>();
  const [years, setYears] = useState<number | undefined>();
  const [draft, setDraft] = useState<LoanDraft>({});
  const { loanSharePct, interestPct, tenureYears, moratoriumMonths = 0, frequency = 'half-yearly' } = draft;
  const loan = loanSharePct !== undefined && interestPct !== undefined && tenureYears !== undefined ? { loanSharePct, interestPct, tenureYears, moratoriumMonths, frequency } : undefined;
  const both = leaseOrBuy({ areaSqm: areaSqm ?? 0, rentInrPerYear: rent, priceInr: price, loan, years: years ?? 0 });
  const take = (set: (value: number | undefined) => void) => (figure: number | null) => (set(figure ?? undefined), null);

  const side = (title: string, figures: LandSide | null, missing: string) => (
    <div className="space-y-1 rounded-card border border-border bg-card p-3">
      <h4 className="font-display text-lg font-bold">{title}</h4>
      {figures ? (
        <dl className="space-y-1 text-copy-15">
          {([['land.cost.atStart', figures.atStart], ['land.cost.perYear', figures.perYear], ['land.cost.inAll', figures.inAll]] as const).map(([key, value]) => (
            <div key={key}>
              <dt className="text-muted-foreground">{t(key, { years: yearsWords(both.years, t) })}</dt>
              <dd className="font-semibold tabular-nums">{formatINR(value)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-copy-15">{missing}</p>
      )}
    </div>
  );

  return (
    <details data-testid="land-compare" className="rounded-card border border-border bg-card p-4">
      <summary className="flex min-h-11 cursor-pointer items-center font-display text-lg font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {t('land.cost.compare')}
      </summary>
      <div className="space-y-3 pt-2">
        <p className="text-copy-15 text-muted-foreground">{t('land.cost.compareHint')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <FigureField
            key={unit}
            id="compare-area"
            label={t('land.cost.compareArea', { unit: t(`start.land.${unit}`) })}
            value={areaSqm === undefined ? undefined : inUnit(areaSqm, unit)}
            range={areaRange(unit)}
            onFinish={(figure) => (setAreaSqm(figure === null ? undefined : figure * UNITS[unit]), null)}
          />
          <FigureField id="compare-years" label={t('land.cost.compareYears')} value={years} range={LAND_RANGES.leaseYears} onFinish={take(setYears)} />
          <FigureField id="compare-rent" label={t('land.cost.rent')} value={rent} range={LAND_RANGES.money} onFinish={take(setRent)} />
          <FigureField id="compare-price" label={t('land.cost.price')} value={price} range={LAND_RANGES.money} onFinish={take(setPrice)} />
        </div>
        <p className="text-copy-15 font-semibold">{t('land.cost.loanOptional')}</p>
        <LoanFields id="compare-loan" value={draft} onChange={(next) => (setDraft(next), null)} />
        <div role="status">
          {both.years > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {side(t('land.cost.leaseSide'), rent === 0 ? FREE : both.lease, t('land.cost.needRent'))}
              {side(t('land.cost.buySide'), price === 0 ? FREE : both.buy, t('land.cost.needPrice'))}
            </div>
          ) : (
            <p className="text-copy-15">{t('land.cost.compareNeeds')}</p>
          )}
          {both.buy ? <p className="mt-2 text-copy-14 text-muted-foreground">{t('land.cost.stillOwned')}</p> : null}
        </div>
      </div>
    </details>
  );
}
