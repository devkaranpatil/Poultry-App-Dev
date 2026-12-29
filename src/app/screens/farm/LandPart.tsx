import { useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { applyActions, type ActionResult, type FarmAction, type Refusal } from '@/lib/farmActions';
import { areaWords, houseLabel, landShortage } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { LAND_LIMITS } from '@/lib/houseRules';
import { fitOnLand } from '@/lib/landFit';
import { piecesOf } from '@/lib/landPieces';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { SQM_PER_ACRE, SQM_PER_SQFT } from '@/lib/startAnswers';
import { nameOfUse, usesLost, type LostUse } from '@/lib/usesLost';
import { UsesLost } from './UsesLost';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { LandPlan } from '../../ui/LandPlan';
import { LandUsesForm } from './LandUsesForm';
import { TextEntry } from './TextEntry';
import { UNIT_SQM as UNITS, useAmounts, usualUnit, type LandUnit as Unit } from './landWords';
import { moreThanANumber, typedNumber } from './typedNumber';
import { SAME, finishDraft, useDraft, useFinishOnClose, type Verdict } from './useDraft';

/** What the last change cut. `byHand`: the farmer made the kept ground smaller; `profit`: a use that was cut had one. */
type Cuts = Pick<Extract<ActionResult, { ok: true }>, 'reserveCut' | 'partsCut'> & { byHand?: boolean; profit?: boolean; lost?: LostUse[] };
type Field = 'area' | 'reserved' | 'sides';

const CUT_BOX = 'rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15';

/** The number as it was typed, not rounded: a button says exactly what it will do. */
const exact = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 20 });

/** The farmer's land: its size, its two sides and the ground kept for other uses, the plan from above, and what fits. */
export function LandPart() {
  const { t } = useI18n();
  const { config, assumptions, loanTerms, act } = useFarm();
  const { land } = config;
  const [unit, setUnit] = useState<Unit>(usualUnit);
  const [cut, setCut] = useState<Cuts>({});
  const unitName = t(`start.land.${unit}`);
  const amounts = useAmounts(unit);
  const inUnit = (sqm: number) => Math.round((sqm / UNITS[unit]) * 100) / 100;
  const shown = (sqm?: number) => (sqm === undefined ? '' : String(inUnit(sqm)));
  const metres = (value?: number) => (value === undefined ? '' : String(value));

  // Only the farmer applies a figure, by finishing its field or pressing its button. Nothing here does so by itself:
  // a change of unit, of another field, or an undo only changes what is said about a figure left in a field.
  const area = useDraft<string>();
  const reserved = useDraft<string>();
  const sides = useDraft<{ length: string; width: string }>();

  const refusedBy = ({ action, reason, limits }: Refusal): string => {
    if (reason === 'needs-land-area') return t('land.screen.areaFirst');
    if (action.action === 'landReserved') return t('land.screen.tooMuchKept');
    if (action.action === 'landArea') return t('land.screen.areaLimit', { max: formatNumber(Math.round(LAND_LIMITS.areaSqm.max / SQM_PER_ACRE)) });
    return t('land.screen.sideLimit', { min: formatNumber(limits?.min ?? LAND_LIMITS.side.min), max: formatNumber(limits?.max ?? LAND_LIMITS.side.max) });
  };
  const tried = (actions: FarmAction[], offer: string): Verdict => {
    const result = applyActions({ config, assumptions, loanTerms }, actions);
    return result.ok ? { kind: 'change', actions, offer } : { kind: 'refused', words: refusedBy(result.refusal) };
  };
  const unitWords = (value: number) => t(`land.screen.${value <= 1 ? 'one' : 'many'}.${unit}`);
  const notNumber = (text: string): Verdict => ({ kind: 'refused', words: t(moreThanANumber(text) ? 'land.screen.numberOnly' : 'land.screen.notNumber') });

  // An emptied area is left as it was: the land is taken away by its own button.
  const judgeArea = (text: string): Verdict => {
    const value = typedNumber(text);
    if (Number.isNaN(value)) return notNumber(text);
    if (value === null || (land && value === inUnit(land.areaSqm))) return SAME;
    const sqm = value * UNITS[unit];
    const { min } = LAND_LIMITS.areaSqm;
    if (sqm < min) return { kind: 'refused', words: t('land.screen.areaSmall', { sqm: formatNumber(min), sqft: formatNumber(Math.ceil(min / SQM_PER_SQFT)) }) };
    return tried([{ action: 'landArea', to: sqm }], t('land.screen.use', { n: exact(value), unit: unitWords(value) }));
  };
  // An emptied field, or 0, keeps no ground.
  const judgeReserved = (text: string): Verdict => {
    const value = typedNumber(text.trim() === '0' ? '' : text);
    if (Number.isNaN(value)) return notNumber(text);
    const has = land?.reservedSqm;
    if (value === null ? has === undefined : has !== undefined && value === inUnit(has)) return SAME;
    const amount = value ?? 0;
    return tried([{ action: 'landReserved', to: value === null ? null : value * UNITS[unit] }], t('land.screen.keep', { n: exact(amount), unit: unitWords(amount) }));
  };
  // The two sides go together, so that a half-typed pair is never applied.
  const judgeSides = (typed: { length: string; width: string }): Verdict => {
    const length = typedNumber(typed.length);
    const width = typedNumber(typed.width);
    if (Number.isNaN(length) || Number.isNaN(width)) return notNumber(Number.isNaN(length) ? typed.length : typed.width);
    if ((length === null) !== (width === null)) return { kind: 'refused', words: t('land.screen.bothSides') };
    if (length === (land?.lengthM ?? null) && width === (land?.widthM ?? null)) return SAME;
    // What refuses two sides depends on them alone, so this button is never needed: a refused pair stays refused.
    return tried([{ action: 'landLength', to: length }, { action: 'landWidth', to: width }], '');
  };

  const make = (actions: FarmAction[]) => {
    const before = config.land?.uses ?? [];
    const result = act(actions);
    if (!result.ok) return;
    const [{ action }] = actions;
    const { reserveCut, partsCut } = result;
    // Uses are cut from the last one: each keeps its place.
    const after = result.farm.config.land?.uses ?? [];
    const profit = before.some((use, i) => Boolean(use.profitInrPerYear) && (after[i]?.areaSqm ?? 0) < use.areaSqm - 0.001);
    setCut({ reserveCut, partsCut, byHand: action === 'landReserved', profit, lost: usesLost(before, after) });
    // A new area takes the place of a refused pair of sides, and the other way about.
    if (action === 'landArea') sides.drop();
    if (action === 'landLength') area.drop();
  };
  /** The farmer is done with a field: its figure is taken, or kept in the field with why not. */
  const finishArea = () => finishDraft(area, judgeArea, make);
  const finishReserved = () => finishDraft(reserved, judgeReserved, make);
  const finishSides = () => finishDraft(sides, judgeSides, make);
  useFinishOnClose(() => {
    finishArea();
    finishSides();
    finishReserved();
  });

  // A field whose own figure changes on the farm (undo, sides that give the area) shows that figure; with the land
  // gone, every field does.
  const { drop: dropArea } = area;
  const { drop: dropReserved } = reserved;
  const { drop: dropSides } = sides;
  useEffect(() => dropArea(), [dropArea, land?.areaSqm]);
  useEffect(() => dropReserved(), [dropReserved, land?.reservedSqm]);
  useEffect(() => dropSides(), [dropSides, land?.lengthM, land?.widthM]);
  const noLand = land === undefined;
  useEffect(() => {
    if (!noLand) return;
    dropArea();
    dropReserved();
    dropSides();
  }, [noLand, dropArea, dropReserved, dropSides]);

  const lengthText = sides.draft?.typed.length ?? metres(land?.lengthM);
  const widthText = sides.draft?.typed.width ?? metres(land?.widthM);
  const typeSides = (change: Partial<{ length: string; width: string }>) => sides.type({ length: lengthText, width: widthText, ...change });
  const leaveSides = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) finishSides();
  };

  // Leased and bought ground and the crops go with the land: that is said, by name, before it goes.
  const [removing, setRemoving] = useState(false);
  const askedRemove = useRef(false);
  useEffect(() => {
    if (removing) document.getElementById('land-remove-cancel')?.focus();
    else if (askedRemove.current) document.getElementById('land-remove')?.focus();
    askedRemove.current = removing;
  }, [removing]);
  const goesToo = [
    ...(land?.parts ?? []).map((part) => `${t(`land.uses.${part.kind}`)} ${amounts.words(part.areaSqm)}`),
    ...(land?.uses ?? []).map((use) => `${nameOfUse(use, t)} ${amounts.words(use.areaSqm)}`),
  ];
  const removeLand = (event: MouseEvent) => {
    setRemoving(false);
    askedRemove.current = false;
    make([{ action: 'landArea', to: null }]);
    // The button pressed goes with the land; a tap does not go to the field, which would open the keypad.
    if (event.detail === 0) document.getElementById('land-area')?.focus();
  };

  const fit = useMemo(() => (land ? fitOnLand(land, houseFootprints(config)) : null), [land, config]);
  const { missing, squareSqm: square } = useMemo(() => landShortage(config), [config]);
  // Only ground with a use or a tenure is drawn piece by piece; a farm without is drawn as before.
  const pieces = useMemo(() => (fit && land && (land.uses || land.parts) ? piecesOf(fit, land) : undefined), [fit, land]);
  const { reserveCut, partsCut } = cut;
  const list = houses(config);
  const sheds = list.reduce((sum, house) => sum + house.shedCount, 0);
  // Said again for the text left in a field whenever the unit or the farm changes.
  const said: Record<Field, Verdict> = {
    area: area.draft?.done ? judgeArea(area.draft.typed) : SAME,
    reserved: reserved.draft?.done ? judgeReserved(reserved.draft.typed) : SAME,
    sides: sides.draft?.done ? judgeSides(sides.draft.typed) : SAME,
  };
  const about = (field: Field) => {
    const verdict = said[field];
    return (
      <>
        {verdict.kind === 'refused' ? (
          <p id={`land-${field}-problem`} role="alert" className="mt-1 text-copy-15 font-semibold text-destructive">
            {verdict.words}
          </p>
        ) : null}
        {/* Always here, so that a button is announced when it arrives. */}
        <div aria-live="polite">
          {verdict.kind === 'change' && verdict.offer ? (
            <Button
              id={`land-${field}-offer`}
              kind="plain"
              className="mt-2 w-full"
              onClick={(event) => {
                (field === 'area' ? area : reserved).drop();
                make(verdict.actions);
                // The button goes, so the keyboard goes back to its field; a tap does not, which would open the keypad.
                if (event.detail === 0) document.getElementById(`land-${field}`)?.focus();
              }}
            >
              {verdict.offer}
            </Button>
          ) : null}
        </div>
      </>
    );
  };
  const tie = (field: Field) => {
    const verdict = said[field];
    if (verdict.kind === 'refused') return { invalid: true, describedBy: `land-${field}-problem` };
    return verdict.kind === 'change' && verdict.offer ? { describedBy: `land-${field}-offer` } : {};
  };

  return (
    <div className="space-y-4">
      <Choices compact label={t('land.screen.unit')} value={unit} onChange={setUnit} options={(Object.keys(UNITS) as Unit[]).map((value) => ({ value, label: t(`start.land.${value}`) }))} />
      <div>
        <TextEntry numeric id="land-area" label={t('land.screen.area', { unit: unitName })} draft={area.draft?.typed ?? shown(land?.areaSqm)} onType={area.type} onDone={finishArea} {...tie('area')} />
        {about('area')}
      </div>
      <div
        onBlur={leaveSides}
        onKeyDown={(event) => {
          if (event.key === 'Enter') finishSides();
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <TextEntry numeric id="land-length" label={t('land.screen.length')} draft={lengthText} onType={(text) => typeSides({ length: text })} {...tie('sides')} />
          <TextEntry numeric id="land-width" label={t('land.screen.width')} draft={widthText} onType={(text) => typeSides({ width: text })} {...tie('sides')} />
        </div>
        <p className="mt-1 text-copy-14 leading-snug text-muted-foreground">{t('land.screen.sidesHint')}</p>
        {about('sides')}
      </div>
      <div>
        <TextEntry numeric id="land-reserved" label={t('land.screen.reserved', { unit: unitName })} draft={reserved.draft?.typed ?? shown(land?.reservedSqm)} onType={reserved.type} onDone={finishReserved} {...tie('reserved')} />
        {about('reserved')}
      </div>
      {reserveCut && !cut.byHand && reserveCut.to < reserveCut.from && (land?.reservedSqm ?? 0) === reserveCut.to ? (
        <p role="status" data-testid="land-cut" className={CUT_BOX}>
          {t('land.screen.cut', { from: formatNumber(inUnit(reserveCut.from)), to: formatNumber(inUnit(reserveCut.to)), unit: unitName })}
        </p>
      ) : null}
      {reserveCut?.uses && (land?.reservedSqm ?? 0) === reserveCut.to ? (
        <div role="status" data-testid="land-uses-cut" className={CUT_BOX}>
          <p>
            {reserveCut.uses.to > 0 ? t('land.beside.usesCut', { from: amounts.words(reserveCut.uses.from), to: amounts.words(reserveCut.uses.to) }) : t('land.beside.usesRemoved')}
            {cut.profit ? ` ${t(reserveCut.uses.to > 0 ? 'land.beside.profitCut' : 'land.beside.profitGone')}` : null}
          </p>
          {cut.lost?.length ? <UsesLost lost={cut.lost} unit={unit} /> : null}
        </div>
      ) : null}
      {partsCut && (land?.parts ?? []).reduce((sum, part) => sum + part.areaSqm, 0) <= partsCut.to + 0.5 ? (
        <p role="status" data-testid="land-parts-cut" className={CUT_BOX}>
          {t('land.beside.partsCut', { from: amounts.words(partsCut.from), to: amounts.words(partsCut.to) })}
        </p>
      ) : null}
      <LandUsesForm unit={unit} />
      {fit ? (
        <>
          <div data-testid="land-fit" role="status" className="space-y-1 text-copy-17">
            <p className="flex items-start gap-2 font-semibold">
              {fit.fits ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />}
              <span>{fit.fits ? (sheds === 1 ? t('land.screen.fitsOne') : t('land.screen.fits', { n: formatNumber(sheds) })) : t('land.screen.unfit', { k: formatNumber(fit.unplaced), n: formatNumber(sheds) })}</span>
            </p>
            {fit.fits ? null : <p className="text-copy-15">{t('land.screen.unfitDo')}</p>}
            {missing > 0 ? <p className="text-copy-15 font-semibold">{t('land.screen.shortSquare', { area: areaWords(missing, t) })}</p> : null}
            {square !== null ? <p className="text-copy-15">{t('land.screen.squareHolds', { area: areaWords(square, t) })}</p> : null}
          </div>
          <LandPlan
            fit={fit}
            pieces={pieces}
            houses={list.map((house) => ({ id: house.id, name: houseLabel(config, house.id, t), birdType: house.birdType }))}
            openHouseId={config.id}
            onOpenHouse={(id) => act([{ action: 'openHouse', to: id }])}
          />
          {removing && goesToo.length > 0 ? (
            <div role="group" aria-labelledby="land-remove-words" data-testid="land-remove-ask" className={`space-y-2 ${CUT_BOX}`}>
              <p id="land-remove-words" className="break-words font-semibold">{t('land.screen.removeAlso', { list: goesToo.join(', ') })}</p>
              <div className="flex flex-wrap gap-2">
                <Button kind="plain" onClick={removeLand}>{t('land.screen.removeAll')}</Button>
                <Button id="land-remove-cancel" kind="quiet" onClick={() => setRemoving(false)}>{t('land.cost.cancel')}</Button>
              </div>
            </div>
          ) : (
            <Button id="land-remove" kind="plain" onClick={(event) => (goesToo.length > 0 ? setRemoving(true) : removeLand(event))}>
              {t('land.screen.removeLand')}
            </Button>
          )}
        </>
      ) : (
        <p className="rounded-2xl bg-secondary p-4 text-copy-16">{t('land.view.noLand')}</p>
      )}
    </div>
  );
}
