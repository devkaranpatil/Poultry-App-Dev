import { useState } from 'react';
import { useI18n } from '@/context/I18nContext';
import { Button } from '@/app/ui/Button';
import { Choices } from '@/app/ui/Choices';
import { formatINR } from '@/lib/format';
import { LAND_RANGES } from '@/lib/houseRules';
import type { LoanTerms } from '@/lib/loan';
import type { LandPart } from '@/types/land';
import { FigureField } from './FigureField';
import { LoanFields, type LoanDraft } from './LoanFields';
import { UNITS, inUnit, type Unit } from './landFigures';

/** One leased or bought piece: its area and the farmer's own money for it. */
export function LandPiece({
  n,
  part,
  unit,
  onChange,
  onRemove,
}: {
  n: number;
  part: LandPart;
  unit: Unit;
  onChange: (next: LandPart) => string | null;
  onRemove: () => string | null;
}) {
  const { t } = useI18n();
  const id = `land-piece-${n}`;
  const terms = part.kind === 'buy' ? part.loan : undefined;
  const [wantsLoan, setWantsLoan] = useState(Boolean(terms));
  const [draft, setDraft] = useState<LoanDraft>({});
  const withLoan = wantsLoan || Boolean(terms);
  const [problem, setProblem] = useState<string | null>(null);
  // A loan that went away by undo or elsewhere takes what was typed for it; one emptied here keeps the other figures.
  const [had, setHad] = useState(Boolean(terms));
  const [removedHere, setRemovedHere] = useState(false);
  if (had !== Boolean(terms)) {
    setHad(Boolean(terms));
    if (!terms && !removedHere) {
      setDraft({});
      setWantsLoan(false);
    }
    setRemovedHere(false);
  }

  /** A loan is counted only once its share, interest and years are all typed: none of them is filled in. */
  const setLoan = (next: LoanDraft) => {
    if (part.kind !== 'buy') return null;
    const { loanSharePct, interestPct, tenureYears, moratoriumMonths = 0, frequency = 'half-yearly' } = next;
    setDraft(next);
    if (loanSharePct === undefined || interestPct === undefined || tenureYears === undefined) {
      if (!part.loan) return null;
      setRemovedHere(true);
      return onChange({ ...part, loan: undefined });
    }
    const loan: LoanTerms = { loanSharePct, interestPct, tenureYears, moratoriumMonths, frequency };
    return onChange({ ...part, loan });
  };

  return (
    <div data-testid={id} role="group" aria-labelledby={`${id}-title`} className="space-y-3 rounded-card border border-border bg-card p-4">
      <h3 id={`${id}-title`} tabIndex={-1} className="rounded font-display text-lg font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {t(part.kind === 'lease' ? 'land.cost.pieceLease' : 'land.cost.pieceBuy', { n })}
      </h3>
      <FigureField
        id={`${id}-area`}
        label={t('land.cost.pieceArea', { unit: t(`start.land.${unit}`) })}
        value={inUnit(part.areaSqm, unit)}
        range={{ min: 0.01, max: Number.MAX_SAFE_INTEGER }}
        onFinish={(figure) => (figure === null ? t('land.cost.giveArea') : onChange({ ...part, areaSqm: figure * UNITS[unit] }))}
      />
      {part.kind === 'lease' ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <FigureField id={`${id}-rent`} label={t('land.cost.rent')} value={part.rentInrPerYear} range={LAND_RANGES.money} onFinish={(rent) => onChange({ ...part, rentInrPerYear: rent ?? undefined })} />
            <FigureField id={`${id}-years`} label={t('land.cost.leaseYears')} value={part.leaseYears} range={LAND_RANGES.leaseYears} onFinish={(years) => onChange({ ...part, leaseYears: years ?? undefined })} />
          </div>
          <p className="text-copy-15" role="status">
            {part.rentInrPerYear === undefined ? t('land.cost.rentMissing') : t('land.cost.rentTaken', { money: formatINR(part.rentInrPerYear) })}
          </p>
        </>
      ) : (
        <>
          <FigureField id={`${id}-price`} label={t('land.cost.price')} value={part.priceInr} range={LAND_RANGES.money} onFinish={(price) => onChange({ ...part, priceInr: price ?? undefined })} />
          <p className="text-copy-15" role="status">
            {part.priceInr === undefined ? t('land.cost.priceMissing') : t('land.cost.priceTaken', { money: formatINR(part.priceInr) })}
          </p>
          <p className="text-copy-15 font-semibold">{t('land.cost.payHow')}</p>
          <Choices
            compact
            label={t('land.cost.payHow')}
            value={withLoan ? 'loan' : 'own'}
            onChange={(value) => {
              setWantsLoan(value === 'loan');
              if (value === 'own') {
                setDraft({});
                if (part.loan) setProblem(onChange({ ...part, loan: undefined }));
              }
            }}
            options={[{ value: 'own', label: t('land.cost.ownMoney') }, { value: 'loan', label: t('land.cost.withLoan') }]}
          />
          {withLoan ? (
            <>
              <LoanFields id={id} value={terms ?? draft} onChange={setLoan} />
              {terms ? null : <p className="text-copy-15">{t('land.cost.loanNeeds')}</p>}
            </>
          ) : null}
        </>
      )}
      {problem ? (
        <p role="alert" className="text-copy-15 font-semibold text-destructive">
          {problem}
        </p>
      ) : null}
      <Button kind="quiet" onClick={() => setProblem(onRemove())}>
        {t('land.cost.removePiece', { n })}
      </Button>
    </div>
  );
}
