import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { formatINR, formatNumber } from '@/lib/format';
import { MAX_USES, SLACK_SQM, areaTotal } from '@/lib/houseRules';
import type { FarmLand, LandUse, LandUseKind } from '@/types/land';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { VerifyMark } from '../../ui/Marks';
import { TextEntry } from './TextEntry';
import { UseRow } from './UseRow';
import { UNIT_SQM, useAmounts, type LandUnit } from './landWords';
import { moreThanANumber, typedNumber } from './typedNumber';
import { useFarmNow } from './useFarmNow';
import { useUseIds } from './useUseIds';

const KINDS: LandUseKind[] = ['crop', 'pond', 'road', 'home'];

/** The kept ground no use has, on the farm as it is now. */
const leftOf = (land?: FarmLand) => Math.max(0, (land?.reservedSqm ?? 0) - areaTotal(land?.uses ?? []));

/** A new use: its kind and area are the farmer's to give, and nothing happens until Add is pressed. */
function AddUse({ unit, add }: { unit: LandUnit; add: (use: LandUse) => boolean }) {
  const { t } = useI18n();
  const { inUnit, words } = useAmounts(unit);
  const farmNow = useFarmNow();
  const [kind, setKind] = useState<LandUseKind | null>(null);
  const [area, setArea] = useState('');
  const [tried, setTried] = useState(false);
  const [farmRefused, setFarmRefused] = useState(false);

  /** What Add would do now: the ground to add, or what is missing and where. Worded anew at each drawing. */
  const judge = (): { use: LandUse } | { at: 'kind' | 'area'; why: string } => {
    if (!kind) return { at: 'kind', why: t('land.beside.kindNeeded') };
    const value = typedNumber(area);
    if (value === null) return { at: 'area', why: t('land.beside.areaNeeded') };
    if (Number.isNaN(value)) return { at: 'area', why: t(moreThanANumber(area) ? 'land.screen.numberOnly' : 'land.screen.notNumber') };
    const left = leftOf(farmNow().land);
    const sqm = value === inUnit(left) ? left : value * UNIT_SQM[unit];
    if (sqm > left + SLACK_SQM) return { at: 'area', why: t('land.beside.tooMuch', { amount: words(left) }) };
    return { use: { kind, areaSqm: sqm } };
  };
  const submit = () => {
    const verdict = judge();
    setFarmRefused(false);
    if (!('use' in verdict)) return setTried(true);
    if (!add(verdict.use)) return setFarmRefused(true);
    setKind(null);
    setArea('');
    setTried(false);
  };
  const verdict = tried ? judge() : null;
  const wrong = verdict && !('use' in verdict) ? verdict : farmRefused ? { at: 'area' as const, why: t('land.beside.refused') } : null;
  const said = wrong ? (
    <p id="land-use-new-problem" role="alert" className="text-copy-15 font-semibold text-destructive">
      {wrong.why}
    </p>
  ) : null;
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
      <div role="group" aria-label={t('land.beside.addKind')} aria-describedby={wrong?.at === 'kind' ? 'land-use-new-problem' : undefined} className={wrong?.at === 'kind' ? 'rounded-2xl ring-2 ring-destructive' : undefined}>
        <Choices compact label={t('land.beside.addKind')} value={kind} onChange={setKind} options={KINDS.map((value) => ({ value, label: t(`land.uses.${value}`) }))} />
      </div>
      {wrong?.at === 'kind' ? said : null}
      <TextEntry numeric id="land-use-new" label={t('land.beside.addArea', { unit: t(`start.land.${unit}`) })} draft={area} onType={setArea} invalid={wrong?.at === 'area'} describedBy={wrong?.at === 'area' ? 'land-use-new-problem' : undefined} />
      {wrong?.at === 'area' ? said : null}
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
                  part.kind === 'lease' && part.leaseYears !== undefined ? t(part.leaseYears === 1 ? 'land.beside.yearOne' : 'land.beside.years', { n: formatNumber(part.leaseYears) }) : null,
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
  const farmNow = useFarmNow();
  const { words } = useAmounts(unit);
  // Where the keyboard goes once the list is drawn again: a button or a form that had it is gone.
  const [focus, setFocus] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const { ids, idsOf, forget } = useUseIds(config.land?.uses ?? []);
  useEffect(() => {
    if (!focus) return;
    (document.getElementById(focus) ?? document.getElementById('land-uses-title'))?.focus();
    setFocus(null);
  }, [focus]);
  const land = config.land;
  if (!land) return null;
  const kept = land.reservedSqm ?? 0;
  const uses = land.uses ?? [];
  const left = leftOf(land);
  // A speck left by rounding is no ground.
  const hasLeft = left >= 1;
  const listed = (next: LandUse[]) => act([{ action: 'landUses', to: next.length > 0 ? next : null }]).ok;
  const remove = (index: number) => {
    const now = farmNow().land?.uses ?? [];
    // Only the use the row shows: never another that has taken its place.
    if (JSON.stringify(now[index]) !== JSON.stringify(uses[index])) return;
    const done = listed(now.filter((_, i) => i !== index));
    setRefused(!done);
    if (!done) return;
    forget(index);
    setFocus(`use-${index}-name`);
  };
  /** Where the use of this id is on the farm now; undefined once it is gone. */
  const find = (id: number) => {
    const now = farmNow().land?.uses ?? [];
    const index = idsOf(now).indexOf(id);
    return index < 0 ? undefined : { index, use: now[index], list: now };
  };
  const add = (use: LandUse) => {
    const now = farmNow().land;
    const next = [...(now?.uses ?? []), use];
    const done = listed(next);
    // With the ground full or six uses, the form is gone.
    if (done && (next.length >= MAX_USES || leftOf({ ...now!, uses: next }) < 1)) setFocus('land-uses-title');
    return done;
  };
  return (
    <section aria-labelledby="land-uses-title" className="space-y-3 border-t border-border pt-3">
      <h3 id="land-uses-title" tabIndex={-1} className="rounded-md font-display text-xl font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
                <UseRow key={ids[index]} id={ids[index]} index={index} use={use} unit={unit} find={find} remove={() => remove(index)} />
              ))}
            </ul>
          ) : null}
          {refused ? (
            <p role="alert" className="text-copy-15 font-semibold text-destructive">
              {t('land.beside.refused')}
            </p>
          ) : null}
          {uses.some((use) => use.kind === 'pond') ? (
            <p role="note" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
              {t('land.beside.pond')} <VerifyMark />
            </p>
          ) : null}
          {uses.length >= MAX_USES ? <p className="text-copy-15">{t('land.beside.full')}</p> : hasLeft ? <AddUse unit={unit} add={add} /> : <p className="text-copy-15">{t('land.beside.noneLeft')}</p>}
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
