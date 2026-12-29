import { useEffect, useRef, useState } from 'react';
import { useAmounts } from '@/app/screens/farm/landWords';
import { useI18n } from '@/context/I18nContext';
import { Button } from '@/app/ui/Button';
import { Choices } from '@/app/ui/Choices';
import { formatINR } from '@/lib/format';
import { LAND_RANGES } from '@/lib/houseRules';
import type { LoanTerms } from '@/lib/loan';
import type { LandPart } from '@/types/land';
import { FigureField } from './FigureField';
import { LoanFields, type LoanDraft } from './LoanFields';
import { UNITS, areaRange, inUnit, type Unit } from './landFigures';

/** What is typed for a loan that is not yet whole. The land's section keeps it, as rows are drawn afresh. */
export interface HeldLoan {
  wantsLoan: boolean;
  draft: LoanDraft;
}

/** One leased or bought piece: its area and the farmer's own money for it. */
export function LandPiece({
  n,
  part,
  unit,
  held,
  onHeld,
  onChange,
  onRemove,
}: {
  n: number;
  part: LandPart;
  unit: Unit;
  held: HeldLoan | undefined;
  onHeld: (next: HeldLoan | undefined) => void;
  onChange: (next: LandPart) => string | null;
  /** `off`: its ground leaves the farm too; else it stays, as the farmer's own. */
  onRemove: (off: boolean) => string | null;
}) {
  const { t } = useI18n();
  const id = `land-piece-${n}`;
  const terms = part.kind === 'buy' ? part.loan : undefined;
  const draft = held?.draft ?? {};
  const withLoan = Boolean(held?.wantsLoan) || Boolean(terms);
  const [problem, setProblem] = useState<string | null>(null);
  // Removing a piece asks what becomes of its ground; nothing is saved of how it came, so only the farmer knows.
  const [asking, setAsking] = useState(false);
  const asked = useRef(false);
  useEffect(() => {
    if (asking) document.getElementById(`${id}-cancel`)?.focus();
    else if (asked.current) document.getElementById(`${id}-remove`)?.focus();
    asked.current = asking;
  }, [asking, id]);
  const amounts = useAmounts(unit);
  // A loan that went away by undo or elsewhere takes what was typed for it; one emptied here keeps the other figures.
  const had = useRef(Boolean(terms));
  const removedHere = useRef(false);
  useEffect(() => {
    if (had.current && !terms && !removedHere.current) onHeld(undefined);
    had.current = Boolean(terms);
    removedHere.current = false;
  });

  /** A loan is counted only once its share, interest and years are all typed: none of them is filled in. */
  const setLoan = (next: LoanDraft) => {
    if (part.kind !== 'buy') return null;
    const { loanSharePct, interestPct, tenureYears, moratoriumMonths = 0, frequency = 'half-yearly' } = next;
    onHeld({ wantsLoan: true, draft: next });
    if (loanSharePct === undefined || interestPct === undefined || tenureYears === undefined) {
      if (!part.loan) return null;
      removedHere.current = true;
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
        range={areaRange(unit)}
        onFinish={(figure) => (!figure ? t('land.cost.giveArea') : onChange({ ...part, areaSqm: figure * UNITS[unit] }))}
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
              onHeld(value === 'loan' ? { wantsLoan: true, draft } : undefined);
              if (value === 'own') {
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
      {asking ? (
        <div role="group" aria-labelledby={`${id}-ground`} className="space-y-2 rounded-xl border border-warning/50 bg-warning/10 p-3">
          <p id={`${id}-ground`} className="text-copy-15 font-semibold">{t('land.cost.groundQ', { area: amounts.words(part.areaSqm) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button id={`${id}-off`} kind="plain" onClick={() => setProblem(onRemove(true))}>{t('land.cost.groundOff')}</Button>
            <Button kind="plain" onClick={() => setProblem(onRemove(false))}>{t('land.cost.groundKeep')}</Button>
            <Button
              id={`${id}-cancel`}
              kind="quiet"
              onClick={() => {
                setProblem(null);
                setAsking(false);
              }}
            >{t('land.cost.cancel')}</Button>
          </div>
        </div>
      ) : (
        <Button id={`${id}-remove`} kind="quiet" onClick={() => setAsking(true)}>
          {t('land.cost.removePiece', { n })}
        </Button>
      )}
    </div>
  );
}
