import { useMemo, useState, type FocusEvent } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAction, Refusal } from '@/lib/farmActions';
import { areaWords, houseLabel, squarePlotSqm } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { LAND_LIMITS } from '@/lib/houseRules';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { SQM_PER_ACRE, SQM_PER_GUNTHA, SQM_PER_HECTARE, SQM_PER_SQFT, loadStartAnswers, type StartAnswers } from '@/lib/startAnswers';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { LandPlan } from '../../ui/LandPlan';
import { TextEntry } from './TextEntry';
import { useTyped } from './useTyped';

type Unit = StartAnswers['landUnit'];
const UNITS: Record<Unit, number> = { acres: SQM_PER_ACRE, guntha: SQM_PER_GUNTHA, hectares: SQM_PER_HECTARE, sqft: SQM_PER_SQFT };

/** A typed number: commas and spaces allowed, null when the field is empty, NaN when it is no number above 0. */
function typedNumber(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, '');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : NaN;
}

interface Problem {
  field: 'area' | 'reserved' | 'sides';
  words: string;
}

/** The farmer's land: its size, its two sides and the ground kept for other uses, the plan from above, and what fits. */
export function LandPart() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const { land } = config;
  const [unit, setUnit] = useState<Unit>(() => loadStartAnswers()?.landUnit ?? 'acres');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [cut, setCut] = useState<{ from: number; to: number } | null>(null);
  const unitName = t(`start.land.${unit}`);
  const inUnit = (sqm: number) => Math.round((sqm / UNITS[unit]) * 100) / 100;
  const shown = (sqm?: number) => (sqm === undefined ? '' : String(inUnit(sqm)));
  const metres = (value?: number) => (value === undefined ? '' : String(value));

  const refused = ({ action, reason, limits }: Refusal): string => {
    if (reason === 'needs-land-area') return t('land.screen.areaFirst');
    if (action.action === 'landReserved') return t('land.screen.tooMuchKept');
    if (action.action === 'landArea') return t('land.screen.areaLimit', { max: formatNumber(Math.round(LAND_LIMITS.areaSqm.max / SQM_PER_ACRE)) });
    return t('land.screen.sideLimit', { min: formatNumber(limits?.min ?? LAND_LIMITS.side.min), max: formatNumber(limits?.max ?? LAND_LIMITS.side.max) });
  };
  const apply = (field: Problem['field'], actions: FarmAction[]) => {
    const result = act(actions);
    setProblem(result.ok ? null : { field, words: refused(result.refusal) });
    if (result.ok) setCut(result.reserveCut ?? null);
  };
  const wrong = (field: Problem['field']) => setProblem({ field, words: t('land.screen.notNumber') });

  const area = useTyped(shown(land?.areaSqm), (text) => {
    const value = typedNumber(text);
    // An emptied area is left as it was: the land is taken away by its own button.
    if (value === null) return area.type(shown(land?.areaSqm));
    if (Number.isNaN(value)) return wrong('area');
    apply('area', [{ action: 'landArea', to: value * UNITS[unit] }]);
  });
  const reserved = useTyped(shown(land?.reservedSqm), (text) => {
    const value = typedNumber(text.trim() === '0' ? '' : text);
    if (Number.isNaN(value)) return wrong('reserved');
    apply('reserved', [{ action: 'landReserved', to: value === null ? null : value * UNITS[unit] }]);
  });

  // The two sides go together, so that a half-typed pair is never applied.
  const applySides = (lengthText: string, widthText: string) => {
    const length = typedNumber(lengthText);
    const width = typedNumber(widthText);
    if (Number.isNaN(length) || Number.isNaN(width)) return wrong('sides');
    if ((length === null) !== (width === null)) return setProblem({ field: 'sides', words: t('land.screen.bothSides') });
    if (length === (land?.lengthM ?? null) && width === (land?.widthM ?? null)) return setProblem(null);
    apply('sides', [{ action: 'landLength', to: length }, { action: 'landWidth', to: width }]);
  };
  const length = useTyped(metres(land?.lengthM), (text) => applySides(text, width.draft));
  const width = useTyped(metres(land?.widthM), (text) => applySides(length.draft, text));
  const leaveSides = (event: FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    // One finish applies both; the other then has nothing new to do.
    if (length.draft !== metres(land?.lengthM) || width.draft !== metres(land?.widthM)) applySides(length.draft, width.draft);
  };

  const fit = useMemo(() => (land ? fitOnLand(land, houseFootprints(config)) : null), [land, config]);
  const square = useMemo(() => (fit && !fit.fits ? squarePlotSqm(config) : null), [fit, config]);
  const list = houses(config);
  const sheds = list.reduce((sum, house) => sum + house.shedCount, 0);
  const said = (field: Problem['field']) => (problem?.field === field ? problem.words : null);
  const alert = (field: Problem['field']) =>
    said(field) ? (
      <p id={`land-${field}-problem`} role="alert" className="mt-1 text-copy-15 font-semibold text-destructive">
        {said(field)}
      </p>
    ) : null;
  const tie = (field: Problem['field']) => (said(field) ? { invalid: true, describedBy: `land-${field}-problem` } : {});

  return (
    <div className="space-y-4">
      <Choices compact label={t('land.screen.unit')} value={unit} onChange={setUnit} options={(Object.keys(UNITS) as Unit[]).map((value) => ({ value, label: t(`start.land.${value}`) }))} />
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
