import { useEffect, useMemo, useState, type FocusEvent } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAction, Refusal } from '@/lib/farmActions';
import { areaWords, houseLabel, squarePlotSqm } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { LAND_LIMITS } from '@/lib/houseRules';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { SQM_PER_ACRE, SQM_PER_GUNTHA, SQM_PER_HECTARE, SQM_PER_SQFT, loadStartAnswers, readNumber, type StartAnswers } from '@/lib/startAnswers';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { LandPlan } from '../../ui/LandPlan';
import { TextEntry } from './TextEntry';
import { useTyped } from './useTyped';

type Unit = StartAnswers['landUnit'];
const UNITS: Record<Unit, number> = { acres: SQM_PER_ACRE, guntha: SQM_PER_GUNTHA, hectares: SQM_PER_HECTARE, sqft: SQM_PER_SQFT };

/** A typed number: null when the field is empty, NaN when it is no number above 0. */
function typedNumber(text: string): number | null {
  const value = readNumber(text);
  if (value === null) return null;
  return Number.isFinite(value) && value > 0 ? value : NaN;
}

type Field = 'area' | 'reserved' | 'sides';

/** The farmer's land: its size, its two sides and the ground kept for other uses, the plan from above, and what fits. */
export function LandPart() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const { land } = config;
  const [unit, setUnit] = useState<Unit>(() => loadStartAnswers()?.landUnit ?? 'acres');
  // Each field keeps its own message: a figure left in a field that the farm does not have is never left unsaid.
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const [cut, setCut] = useState<{ from: number; to: number } | null>(null);
  const unitName = t(`start.land.${unit}`);
  const inUnit = (sqm: number, of: Unit = unit) => Math.round((sqm / UNITS[of]) * 100) / 100;
  const shown = (sqm?: number) => (sqm === undefined ? '' : String(inUnit(sqm)));
  const metres = (value?: number) => (value === undefined ? '' : String(value));

  const tell = (field: Field, words: string | null) =>
    setProblems(({ [field]: now, ...rest }) => {
      if (words === null) return now === undefined ? { ...rest } : rest;
      return { ...rest, [field]: words };
    });
  const refused = ({ action, reason, limits }: Refusal): string => {
    if (reason === 'needs-land-area') return t('land.screen.areaFirst');
    if (action.action === 'landReserved') return t('land.screen.tooMuchKept');
    if (action.action === 'landArea') return t('land.screen.areaLimit', { max: formatNumber(Math.round(LAND_LIMITS.areaSqm.max / SQM_PER_ACRE)) });
    return t('land.screen.sideLimit', { min: formatNumber(limits?.min ?? LAND_LIMITS.side.min), max: formatNumber(limits?.max ?? LAND_LIMITS.side.max) });
  };
  const apply = (field: Field, actions: FarmAction[]) => {
    const result = act(actions);
    tell(field, result.ok ? null : refused(result.refusal));
    if (result.ok && field !== 'reserved') setCut(result.reserveCut ?? null);
    return result.ok;
  };

  // The ground kept for other uses, as typed in a unit: what the farm already shows is left alone.
  const tryReserved = (text: string, of: Unit = unit) => {
    const value = typedNumber(text.trim() === '0' ? '' : text);
    if (Number.isNaN(value)) return tell('reserved', t('land.screen.notNumber'));
    const has = land?.reservedSqm;
    if (value === null ? has === undefined : has !== undefined && value === inUnit(has, of)) {
      reserved.restore();
      return tell('reserved', null);
    }
    apply('reserved', [{ action: 'landReserved', to: value === null ? null : value * UNITS[of] }]);
  };
  // What was refused for want of land, or of more land, may be good now.
  const retryReserved = (of: Unit = unit) => {
    if (problems.reserved) tryReserved(reserved.draft, of);
  };
  const tryArea = (text: string, of: Unit = unit) => {
    const value = typedNumber(text);
    if (Number.isNaN(value)) {
      tell('area', t('land.screen.notNumber'));
      return false;
    }
    // An emptied area is left as it was (the land is taken away by its own button), and so is the figure shown.
    if (value === null || (land && value === inUnit(land.areaSqm, of))) {
      area.restore();
      tell('area', null);
      return false;
    }
    const taken = apply('area', [{ action: 'landArea', to: value * UNITS[of] }]);
    if (taken) retryReserved(of);
    return taken;
  };
  const area = useTyped(shown(land?.areaSqm), (text) => void tryArea(text));
  const reserved = useTyped(shown(land?.reservedSqm), (text) => tryReserved(text));
  const changeUnit = (next: Unit) => {
    setUnit(next);
    // A figure refused in one unit may be good in another.
    const taken = problems.area ? tryArea(area.draft, next) : false;
    if (!taken) retryReserved(next);
  };

  // The two sides go together, so that a half-typed pair is never applied.
  const applySides = (lengthText: string, widthText: string) => {
    const length = typedNumber(lengthText);
    const width = typedNumber(widthText);
    if (Number.isNaN(length) || Number.isNaN(width)) return tell('sides', t('land.screen.notNumber'));
    if ((length === null) !== (width === null)) return tell('sides', t('land.screen.bothSides'));
    if (length === (land?.lengthM ?? null) && width === (land?.widthM ?? null)) return tell('sides', null);
    if (apply('sides', [{ action: 'landLength', to: length }, { action: 'landWidth', to: width }])) retryReserved();
  };
  const length = useTyped(metres(land?.lengthM), (text) => applySides(text, width.draft));
  const width = useTyped(metres(land?.widthM), (text) => applySides(length.draft, text));
  const leaveSides = (event: FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    // One finish applies both; the other then has nothing new to do.
    if (length.draft !== metres(land?.lengthM) || width.draft !== metres(land?.widthM)) applySides(length.draft, width.draft);
  };

  // A field that goes back to the farm's figure (undo, a new area removing the sides) takes its message with it.
  useEffect(() => tell('area', null), [land?.areaSqm]);
  useEffect(() => tell('reserved', null), [land?.reservedSqm]);
  useEffect(() => tell('sides', null), [land?.lengthM, land?.widthM]);

  const fit = useMemo(() => (land ? fitOnLand(land, houseFootprints(config)) : null), [land, config]);
  const square = useMemo(() => (fit && !fit.fits ? squarePlotSqm(config) : null), [fit, config]);
  const list = houses(config);
  const sheds = list.reduce((sum, house) => sum + house.shedCount, 0);
  const alert = (field: Field) =>
    problems[field] ? (
      <p id={`land-${field}-problem`} role="alert" className="mt-1 text-copy-15 font-semibold text-destructive">
        {problems[field]}
      </p>
    ) : null;
  const tie = (field: Field) => (problems[field] ? { invalid: true, describedBy: `land-${field}-problem` } : {});

  return (
    <div className="space-y-4">
      <Choices compact label={t('land.screen.unit')} value={unit} onChange={changeUnit} options={(Object.keys(UNITS) as Unit[]).map((value) => ({ value, label: t(`start.land.${value}`) }))} />
      <div>
        <TextEntry numeric id="land-area" label={t('land.screen.area', { unit: unitName })} draft={area.draft} onType={area.type} onDone={area.finish} {...tie('area')} />
        {alert('area')}
      </div>
      <div
        onBlur={leaveSides}
        onKeyDown={(event) => {
          if (event.key === 'Enter') applySides(length.draft, width.draft);
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <TextEntry numeric id="land-length" label={t('land.screen.length')} draft={length.draft} onType={length.type} {...tie('sides')} />
          <TextEntry numeric id="land-width" label={t('land.screen.width')} draft={width.draft} onType={width.type} {...tie('sides')} />
        </div>
        <p className="mt-1 text-copy-14 leading-snug text-muted-foreground">{t('land.screen.sidesHint')}</p>
        {alert('sides')}
      </div>
      <div>
        <TextEntry numeric id="land-reserved" label={t('land.screen.reserved', { unit: unitName })} draft={reserved.draft} onType={reserved.type} onDone={reserved.finish} {...tie('reserved')} />
        {alert('reserved')}
      </div>
      {cut && land?.reservedSqm === cut.to ? (
        <p role="status" data-testid="land-cut" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
          {t('land.screen.cut', { from: formatNumber(inUnit(cut.from)), to: formatNumber(inUnit(cut.to)), unit: unitName })}
        </p>
      ) : null}
      {fit ? (
        <>
          <div data-testid="land-fit" role="status" className="space-y-1 text-copy-17">
            <p className="flex items-start gap-2 font-semibold">
              {fit.fits ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />}
              <span>{fit.fits ? (sheds === 1 ? t('land.screen.fitsOne') : t('land.screen.fits', { n: formatNumber(sheds) })) : t('land.screen.unfit', { k: formatNumber(fit.unplaced), n: formatNumber(sheds) })}</span>
            </p>
            {fit.fits ? null : <p className="text-copy-15">{t('land.screen.unfitDo')}</p>}
            {square !== null ? <p className="text-copy-15">{t('land.screen.squareHolds', { area: areaWords(square, t) })}</p> : null}
          </div>
          <LandPlan
            fit={fit}
            houses={list.map((house) => ({ id: house.id, name: houseLabel(config, house.id, t), birdType: house.birdType }))}
            openHouseId={config.id}
            onOpenHouse={(id) => act([{ action: 'openHouse', to: id }])}
          />
          <Button kind="plain" onClick={() => apply('area', [{ action: 'landArea', to: null }])}>
            {t('land.screen.removeLand')}
          </Button>
        </>
      ) : (
        <p className="rounded-2xl bg-secondary p-4 text-copy-16">{t('land.view.noLand')}</p>
      )}
    </div>
  );
}
