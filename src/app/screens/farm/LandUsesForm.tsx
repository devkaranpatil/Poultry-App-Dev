import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAction } from '@/lib/farmActions';
import { formatINR, formatNumber } from '@/lib/format';
import type { LandUse, LandUseKind } from '@/types/land';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { VerifyMark } from '../../ui/Marks';
import { TextEntry } from './TextEntry';
import { UseRow } from './UseRow';
import { UNIT_SQM, useAmounts, type LandUnit } from './landWords';
import { moreThanANumber, typedNumber } from './typedNumber';

const KINDS: LandUseKind[] = ['crop', 'pond', 'road', 'home'];
const MOST_USES = 6;

/** A new use: its kind and area are the farmer's to give, and nothing happens until Add is pressed. */
function AddUse({ unit, left, add }: { unit: LandUnit; left: number; add: (use: LandUse) => void }) {
  const { t } = useI18n();
  const { inUnit, words } = useAmounts(unit);
  const [kind, setKind] = useState<LandUseKind | null>(null);
  const [area, setArea] = useState('');
  const [why, setWhy] = useState('');
  const submit = () => {
    const value = typedNumber(area);
    if (!kind) return setWhy(t('land.beside.kindNeeded'));
    if (value === null) return setWhy(t('land.beside.areaNeeded'));
    if (Number.isNaN(value)) return setWhy(t(moreThanANumber(area) ? 'land.screen.numberOnly' : 'land.screen.notNumber'));
    const sqm = value === inUnit(left) ? left : value * UNIT_SQM[unit];
    if (sqm > left + 0.5) return setWhy(t('land.beside.tooMuch', { amount: words(left) }));
    setKind(null);
    setArea('');
    setWhy('');
    add({ kind, areaSqm: sqm });
  };
  return (
    <form
      className="space-y-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p className="text-copy-17 font-semibold">{t('land.beside.addTitle')}</p>
      <Choices compact label={t('land.beside.addKind')} value={kind} onChange={setKind} options={KINDS.map((value) => ({ value, label: t(`land.uses.${value}`) }))} />
      <TextEntry numeric id="land-use-new" label={t('land.beside.addArea', { unit: t(`start.land.${unit}`) })} draft={area} onType={setArea} invalid={Boolean(why)} describedBy={why ? 'land-use-new-problem' : undefined} />
      {why ? (
        <p id="land-use-new-problem" role="alert" className="text-copy-15 font-semibold text-destructive">
          {why}
        </p>
      ) : null}
      <Button kind="plain" type="submit" className="w-full">
        {t('land.beside.add')}
      </Button>
    </form>
  );
}

/** Leased and bought ground, shown only: it is typed under Cost. */
function Tenure({ unit }: { unit: LandUnit }) {
  const { t } = useI18n();
  const base = useFarmBase();
  const parts = useFarm().config.land?.parts ?? [];
  const { words } = useAmounts(unit);
  return (
    <div data-testid="land-tenure" className="space-y-1">
      {parts.length > 0 ? (
        <>
          <p className="text-copy-17 font-semibold">{t('land.beside.tenure')}</p>
          <ul className="space-y-1 text-copy-16">
            {parts.map((part, index) => (
              <li key={index} className="break-words">
                {[
                  `${t(`land.uses.${part.kind}`)}: ${words(part.areaSqm)}`,
                  part.kind === 'lease' && part.rentInrPerYear !== undefined ? t('land.beside.rent', { money: formatINR(part.rentInrPerYear) }) : null,
                  part.kind === 'lease' && part.leaseYears !== undefined ? t('land.beside.years', { n: formatNumber(part.leaseYears) }) : null,
                  part.kind === 'buy' && part.priceInr !== undefined ? t('land.beside.price', { money: formatINR(part.priceInr) }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Button asChild kind="quiet" className="-ml-5">
        <Link to={`${base}/money/cost`}>{t(parts.length > 0 ? 'land.beside.costLink' : 'land.beside.costLinkNone')}</Link>
      </Button>
    </div>
  );
}

/** What the rest of the land is for: crops, a pond, a road, a home. */
export function LandUsesForm({ unit }: { unit: LandUnit }) {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const { words } = useAmounts(unit);
  const land = config.land;
  if (!land) return null;
  const kept = land.reservedSqm ?? 0;
  const uses = land.uses ?? [];
  const left = Math.max(0, kept - uses.reduce((sum, use) => sum + use.areaSqm, 0));
  // A speck left by rounding is no ground.
  const hasLeft = left >= 1;
  const listed = (next: LandUse[]): FarmAction[] => [{ action: 'landUses', to: next.length > 0 ? next : null }];
  return (
    <section aria-labelledby="land-uses-title" className="space-y-3 border-t border-border pt-3">
      <h3 id="land-uses-title" className="font-display text-xl font-bold">
        {t('land.beside.title')}
      </h3>
      {kept > 0 ? (
        <>
          <p data-testid="land-undecided" role="status" className="text-copy-16">
            {hasLeft ? t('land.beside.undecided', { amount: words(left) }) : t('land.beside.allDecided')}
          </p>
          {uses.length > 0 ? (
            <ul className="space-y-3">
              {uses.map((use, index) => (
                <UseRow
                  // With one more or one fewer, every row starts afresh: no typed figure moves to another use.
                  key={`${uses.length}-${index}`}
                  index={index}
                  use={use}
                  unit={unit}
                  left={left}
                  save={(next) => listed(uses.map((each, i) => (i === index ? next : each)))}
                  remove={() => act(listed(uses.filter((_, i) => i !== index)))}
                />
              ))}
            </ul>
          ) : null}
          {uses.some((use) => use.kind === 'pond') ? (
            <p role="note" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
              {t('land.beside.pond')} <VerifyMark />
            </p>
          ) : null}
          {uses.length >= MOST_USES ? <p className="text-copy-15">{t('land.beside.full')}</p> : hasLeft ? <AddUse unit={unit} left={left} add={(use) => act(listed([...uses, use]))} /> : <p className="text-copy-15">{t('land.beside.noneLeft')}</p>}
        </>
      ) : (
        <>
          <p className="text-copy-16">{t('land.beside.noKept')}</p>
          <Button kind="plain" className="w-full" onClick={() => document.getElementById('land-reserved')?.focus()}>
            {t('land.beside.keepButton')}
          </Button>
        </>
      )}
      <Tenure unit={unit} />
    </section>
  );
}
