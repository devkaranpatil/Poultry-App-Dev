import { useEffect, useMemo, useRef, useState } from 'react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { Button } from '@/app/ui/Button';
import { Choices } from '@/app/ui/Choices';
import { TextEntry } from '@/app/screens/farm/TextEntry';
import type { FarmAction, Refusal } from '@/lib/farmActions';
import { areaWords, squarePlotSqm } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { LAND_LIMITS, SLACK_SQM, areaTotal } from '@/lib/houseRules';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints } from '@/lib/shedGroups';
import { SQM_PER_ACRE, loadStartAnswers } from '@/lib/startAnswers';
import type { CalculationResult, FarmConfig } from '@/types/farm';
import type { LandPart } from '@/types/land';
import { FigureField } from './FigureField';
import { LandCompare } from './LandCompare';
import { LandPiece, type HeldLoan } from './LandPiece';
import { LandWarnings } from './LandWarnings';
import { LandWays } from './LandWays';
import { areaMeant, carried, rowsHold, sameList, samePiece, stillThere } from './landList';
import { UNITS, areaRange, figureProblem, inUnit, typedFigure, type Unit } from './landFigures';

export const MAX_PIECES = 3;
const ANY_AREA = { min: 0, max: Number.MAX_SAFE_INTEGER };

type Adding = { kind: LandPart['kind']; text: string; where: 'inside' | 'more' | null; problem: string | null };
type Cut = { kind: 'cut' | 'reserveCut'; from: number; to: number };

/** The farm's land on the Cost page: what is own, leased or bought, what is short, and what each way out costs. */
export function LandMoney({ result }: { result: CalculationResult }) {
  const farm = useFarm();
  const { t } = useI18n();
  const { config, assumptions, loanTerms, act } = farm;
  const { land } = config;
  const parts = useMemo(() => land?.parts ?? [], [land]);
  // Rows speak of pieces by their place: when pieces move, the rows are drawn afresh.
  const [rows, setRows] = useState({ parts, epoch: 0 });
  // Half-filled loans stay here, by the place of their piece: a row drawn afresh takes its own back.
  const [loans, setLoans] = useState<Array<HeldLoan | undefined>>([]);
  // What a row here last asked the list to be: that change is an edit in place, any other of a piece is a new piece.
  const asked = useRef<LandPart[] | null>(null);
  if (rows.parts !== parts) {
    const inPlace = rowsHold(rows.parts, parts);
    const own = asked.current !== null && sameList(asked.current, parts);
    if (!inPlace) setLoans(carried(loans, rows.parts, parts));
    else if (!own) setLoans(loans.map((held, i) => (rows.parts[i] && samePiece(rows.parts[i], parts[i]) ? held : undefined)));
    setRows({ parts, epoch: rows.epoch + (inPlace ? 0 : 1) });
  }
  // A button that goes away hands the keyboard on to what took its place.
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!focus) return;
    document.getElementById(focus)?.focus();
    setFocus(null);
  }, [focus]);
  const [unit, setUnit] = useState<Unit>(() => loadStartAnswers()?.landUnit ?? 'acres');
  const [adding, setAdding] = useState<Adding | null>(null);
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [sidesGone, setSidesGone] = useState(false);
  const unitName = t(`start.land.${unit}`);

  const fit = useMemo(() => (land ? fitOnLand(land, houseFootprints(config)) : null), [land, config]);
  // The smallest ground that surely holds the sheds, else what the placing rule says is short. Ground that would hold
  // them as a square is enough: then only its shape is in the way, and more of it is not asked for.
  const { missing, shape } = useMemo(() => {
    if (!land || !fit || fit.fits) return { missing: 0, shape: false };
    const square = squarePlotSqm(config);
    if (square === null) return { missing: Math.ceil(fit.shortSqm), shape: false };
    return square > land.areaSqm ? { missing: Math.ceil(square - land.areaSqm), shape: false } : { missing: 0, shape: true };
  }, [land, fit, config]);

  /** The farm as it is this moment, which a row or a field being closed may not have been drawn with. */
  const now = (): FarmConfig => {
    // No action changes nothing and gives the farm back.
    const held = act([]);
    return held.ok ? held.farm.config : config;
  };
  const piecesNow = () => now().land?.parts ?? [];

  const refusedBy = ({ action, reason }: Refusal): string => {
    if (reason === 'needs-land-area') return t('land.screen.areaFirst');
    if (action.action === 'landArea') return t('land.screen.areaLimit', { max: formatNumber(Math.round(LAND_LIMITS.areaSqm.max / SQM_PER_ACRE)) });
    if (action.action === 'landParts' && Array.isArray(action.to)) {
      const asked = action.to as LandPart[];
      if (asked.length > MAX_PIECES) return t('land.cost.full', { max: MAX_PIECES });
      if (areaTotal(asked) > (now().land?.areaSqm ?? 0) + SLACK_SQM) return t('land.cost.tooBig');
    }
    return t('land.cost.refused');
  };

  /** Carries out the actions; the words of a refusal, or null. Cuts the farm made are kept to be told. */
  const apply = (actions: FarmAction[]): string | null => {
    const had = now().land;
    const done = act(actions);
    if (!done.ok) return refusedBy(done.refusal);
    setCuts([
      ...(done.partsCut ? [{ kind: 'cut' as const, ...done.partsCut }] : []),
      ...(done.reserveCut ? [{ kind: 'reserveCut' as const, ...done.reserveCut }] : []),
    ]);
    setSidesGone((had?.lengthM !== undefined || had?.widthM !== undefined) && actions.some((each) => each.action === 'landArea'));
    return null;
  };

  /** A row's change to its piece; dropped when that piece is no longer where the row showed it. */
  const changePiece = (index: number, next: LandPart): string | null => {
    const list = piecesNow();
    if (!stillThere(list, parts, index)) return null;
    const others = list.filter((_, i) => i !== index);
    const areaSqm = next.areaSqm === parts[index].areaSqm ? next.areaSqm : areaMeant(next.areaSqm, now().land!.areaSqm, others, unit);
    const to = list.map((each, i) => (i === index ? { ...next, areaSqm } : each));
    asked.current = to;
    return apply([{ action: 'landParts', to }]);
  };
  const removePiece = (index: number): string | null => {
    const list = piecesNow();
    if (!stillThere(list, parts, index)) return null;
    const rest = list.filter((_, i) => i !== index);
    const refused = apply([{ action: 'landParts', to: rest.length ? rest : null }]);
    if (!refused) setFocus(rest.length ? `land-piece-${Math.min(index + 1, rest.length)}-title` : 'land-add-lease');
    return refused;
  };

  const setArea = (figure: number | null) => {
    // An emptied area is left as it was: the land is taken away in the Land part.
    if (figure === null) return null;
    const sqm = figure * UNITS[unit];
    const { min } = LAND_LIMITS.areaSqm;
    if (sqm < min) return t('land.screen.areaSmall', { sqm: formatNumber(min), sqft: formatNumber(Math.ceil(min / UNITS.sqft)) });
    return apply([{ action: 'landArea', to: sqm }]);
  };

  /** The pieces with one more, its ground part of the land or added to it. */
  const addPiece = (kind: LandPart['kind'], areaSqm: number, more: boolean, money: Partial<LandPart> = {}) => {
    const held = now().land;
    const list = held?.parts ?? [];
    const sqm = more || !held ? areaSqm : areaMeant(areaSqm, held.areaSqm, list, unit);
    const grow: FarmAction[] = more && held ? [{ action: 'landArea', to: held.areaSqm + sqm }] : [];
    const refused = apply([...grow, { action: 'landParts', to: [...list, { kind, areaSqm: sqm, ...money } as LandPart] }]);
    if (!refused) setFocus(`land-piece-${list.length + 1}-title`);
    return refused;
  };

  const submitPiece = () => {
    if (!adding) return;
    const figure = typedFigure(adding.text);
    let problem = figureProblem(adding.text, areaRange(unit), t);
    if (!problem && !figure) problem = t('land.cost.giveArea');
    if (!problem && !adding.where) problem = t('land.cost.sayWhich');
    if (!problem) problem = addPiece(adding.kind, figure! * UNITS[unit], adding.where === 'more');
    setAdding(problem ? { ...adding, problem } : null);
  };

  if (adding && parts.length >= MAX_PIECES) setAdding(null);
  const own = land ? Math.max(0, land.areaSqm - areaTotal(parts)) : 0;

  return (
    <section className="space-y-4" data-testid="land-money" aria-labelledby="land-money-title">
      <div>
        <h2 id="land-money-title" className="font-display text-lg font-extrabold leading-snug text-foreground">
          {t('land.cost.title')}
        </h2>
        <p className="mt-1 text-copy-15 leading-relaxed text-muted-foreground">{t('land.cost.hint')}</p>
      </div>
      <Choices compact label={t('land.screen.unit')} value={unit} onChange={setUnit} options={(Object.keys(UNITS) as Unit[]).map((value) => ({ value, label: t(`start.land.${value}`) }))} />
      {!land ? <p className="rounded-2xl bg-secondary p-4 text-copy-16">{t('land.cost.noLand')}</p> : null}
      {/* A new unit is a new field: a figure left in it was typed in the old one. */}
      <FigureField key={unit} id="cost-land-area" label={t('land.screen.area', { unit: unitName })} value={land ? inUnit(land.areaSqm, unit) : undefined} range={ANY_AREA} onFinish={setArea} />
      {sidesGone ? <p role="status" className="text-copy-15">{t('land.cost.sidesGone')}</p> : null}
      {cuts
        .filter((cut) => Math.abs((cut.kind === 'cut' ? areaTotal(parts) : (land?.reservedSqm ?? 0)) - cut.to) <= SLACK_SQM)
        .map((cut) => (
        <p key={cut.kind} role="status" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
          {t(`land.cost.${cut.kind}`, { from: formatNumber(inUnit(cut.from, unit)), to: formatNumber(inUnit(cut.to, unit)), unit: unitName })}
        </p>
      ))}

      {land ? (
        <>
          <div className="space-y-1 text-copy-16" role="status">
            <p>{t('land.cost.yourLand', { area: areaWords(land.areaSqm, t) })}</p>
            <p>{parts.length === 0 ? t('land.cost.allOwn') : t('land.cost.own', { area: areaWords(own, t) })}</p>
          </div>

          {parts.map((part, index) => (
            <LandPiece
              key={`${rows.epoch}-${index}-${unit}-${part.kind}`}
              n={index + 1}
              part={part}
              unit={unit}
              held={loans[index]}
              onHeld={(next) => {
                // A row that is closing speaks only if its piece is still where it was.
                if (stillThere(piecesNow(), parts, index)) setLoans((all) => Object.assign([...all], { [index]: next }));
              }}
              onChange={(next) => changePiece(index, next)}
              onRemove={() => removePiece(index)}
            />
          ))}

          {parts.length >= MAX_PIECES ? (
            <p className="text-copy-15 text-muted-foreground">{t('land.cost.full', { max: MAX_PIECES })}</p>
          ) : adding ? (
            <div data-testid="land-adding" className="space-y-3 rounded-card border-2 border-primary/40 bg-card p-4">
              <h3 className="font-display text-lg font-bold">{t(adding.kind === 'lease' ? 'land.cost.addLease' : 'land.cost.addBuy')}</h3>
              <TextEntry numeric id="land-new-area" label={t('land.cost.pieceArea', { unit: unitName })} draft={adding.text} onType={(text) => setAdding({ ...adding, text, problem: null })} onDone={() => {}} maxLength={20} />
              <p className="text-copy-15 font-semibold">{t('land.cost.insideQ')}</p>
              <Choices compact label={t('land.cost.insideQ')} value={adding.where} onChange={(where) => setAdding({ ...adding, where, problem: null })} options={[{ value: 'inside', label: t('land.cost.inside') }, { value: 'more', label: t('land.cost.more') }]} />
              {adding.problem ? <p role="alert" className="text-copy-15 font-semibold text-destructive">{adding.problem}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button onClick={submitPiece}>{t('land.cost.addPiece')}</Button>
                <Button
                  kind="quiet"
                  onClick={() => {
                    setFocus(`land-add-${adding.kind}`);
                    setAdding(null);
                  }}
                >{t('land.cost.cancel')}</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(['lease', 'buy'] as const).map((kind) => (
                <Button key={kind} id={`land-add-${kind}`} kind="plain" onClick={() => setAdding({ kind, text: '', where: null, problem: null })}>
                  {t(kind === 'lease' ? 'land.cost.addLease' : 'land.cost.addBuy')}
                </Button>
              ))}
            </div>
          )}

          <LandWays result={result} missingSqm={missing} shape={shape} unit={unit} onAddPiece={addPiece} apply={apply} config={config} assumptions={assumptions} loanTerms={loanTerms} />
          <LandWarnings result={result} parts={parts} state={config.state} shedLoanYears={loanTerms.tenureYears} />
          {parts.length > 0 || missing > 0 ? <LandCompare parts={parts} missingSqm={missing} unit={unit} /> : null}
        </>
      ) : null}
    </section>
  );
}
