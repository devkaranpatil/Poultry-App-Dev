import { useMemo, useState } from 'react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { Button } from '@/app/ui/Button';
import { Choices } from '@/app/ui/Choices';
import { TextEntry } from '@/app/screens/farm/TextEntry';
import { applyActions, type FarmAction, type Refusal } from '@/lib/farmActions';
import { areaWords, squarePlotSqm } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { LAND_LIMITS, areaTotal } from '@/lib/houseRules';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints } from '@/lib/shedGroups';
import { SQM_PER_ACRE, loadStartAnswers } from '@/lib/startAnswers';
import type { CalculationResult } from '@/types/farm';
import type { LandPart } from '@/types/land';
import { FigureField } from './FigureField';
import { LandCompare } from './LandCompare';
import { LandPiece } from './LandPiece';
import { LandWarnings } from './LandWarnings';
import { LandWays } from './LandWays';
import { UNITS, figureProblem, inUnit, typedFigure, type Unit } from './landFigures';

export const MAX_PIECES = 3;
const ANY_AREA = { min: 0, max: Number.MAX_SAFE_INTEGER };

/** Null outside a farm (a page drawn on its own), where there is nothing to change. */
function useFarmIfAny() {
  try {
    return useFarm();
  } catch {
    return null;
  }
}

type Adding = { kind: LandPart['kind']; text: string; where: 'inside' | 'more' | null; problem: string | null };
type Cut = { kind: 'cut' | 'reserveCut'; from: number; to: number };

/** The farm's land on the Cost page: what is own, leased or bought, what is short, and what each way out costs. */
export function LandMoney({ result }: { result: CalculationResult }) {
  const farm = useFarmIfAny();
  return farm ? <LandSection result={result} farm={farm} /> : null;
}

function LandSection({ result, farm }: { result: CalculationResult; farm: ReturnType<typeof useFarm> }) {
  const { t } = useI18n();
  const { config, assumptions, loanTerms, act } = farm;
  const { land } = config;
  const parts = useMemo(() => land?.parts ?? [], [land]);
  const [unit, setUnit] = useState<Unit>(() => loadStartAnswers()?.landUnit ?? 'acres');
  const [adding, setAdding] = useState<Adding | null>(null);
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [sidesGone, setSidesGone] = useState(false);
  // Pieces have no ids: after a removal they are drawn afresh, so that nothing typed for one passes to the next.
  const [removed, setRemoved] = useState(0);
  const unitName = t(`start.land.${unit}`);

  const fit = useMemo(() => (land ? fitOnLand(land, houseFootprints(config)) : null), [land, config]);
  // The smallest ground that surely holds the sheds, else what the placing rule says is short.
  const missing = useMemo(() => {
    if (!land || !fit || fit.fits) return 0;
    const square = squarePlotSqm(config);
    if (square !== null && square > land.areaSqm) return Math.ceil(square - land.areaSqm);
    return Math.ceil(fit.shortSqm);
  }, [land, fit, config]);

  const refusedBy = ({ action, reason }: Refusal): string => {
    if (reason === 'needs-land-area') return t('land.screen.areaFirst');
    if (action.action === 'landParts') return t('land.cost.tooBig');
    return t('land.screen.areaLimit', { max: formatNumber(Math.round(LAND_LIMITS.areaSqm.max / SQM_PER_ACRE)) });
  };

  /** Carries out the actions; the words of a refusal, or null. Cuts the farm made are kept to be told. */
  const apply = (actions: FarmAction[]): string | null => {
    const tried = applyActions({ config, assumptions, loanTerms }, actions);
    if (!tried.ok) return refusedBy(tried.refusal);
    const done = act(actions);
    if (!done.ok) return refusedBy(done.refusal);
    setCuts([
      ...(done.partsCut ? [{ kind: 'cut' as const, ...done.partsCut }] : []),
      ...(done.reserveCut ? [{ kind: 'reserveCut' as const, ...done.reserveCut }] : []),
    ]);
    const had = land?.lengthM !== undefined || land?.widthM !== undefined;
    setSidesGone(had && actions.some((each) => each.action === 'landArea'));
    return null;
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
    const next = [...parts, { kind, areaSqm, ...money } as LandPart];
    const grow: FarmAction[] = more && land ? [{ action: 'landArea', to: land.areaSqm + areaSqm }] : [];
    return apply([...grow, { action: 'landParts', to: next }]);
  };

  const submitPiece = () => {
    if (!adding) return;
    const figure = typedFigure(adding.text);
    let problem = figureProblem(adding.text, ANY_AREA, t);
    if (!problem && !figure) problem = t('land.cost.giveArea');
    if (!problem && !adding.where) problem = t('land.cost.sayWhich');
    if (!problem) problem = addPiece(adding.kind, figure! * UNITS[unit], adding.where === 'more');
    setAdding(problem ? { ...adding, problem } : null);
  };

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
      {cuts.map((cut) => (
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
              key={`${removed}-${index}-${unit}-${part.kind}`}
              n={index + 1}
              part={part}
              unit={unit}
              onChange={(next) => apply([{ action: 'landParts', to: parts.map((each, i) => (i === index ? next : each)) }])}
              onRemove={() => {
                const rest = parts.filter((_, i) => i !== index);
                if (!apply([{ action: 'landParts', to: rest.length ? rest : null }])) setRemoved((count) => count + 1);
              }}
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
                <Button kind="quiet" onClick={() => setAdding(null)}>{t('land.cost.cancel')}</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(['lease', 'buy'] as const).map((kind) => (
                <Button key={kind} kind="plain" onClick={() => setAdding({ kind, text: '', where: null, problem: null })}>
                  {t(kind === 'lease' ? 'land.cost.addLease' : 'land.cost.addBuy')}
                </Button>
              ))}
            </div>
          )}

          <LandWays result={result} missingSqm={missing} unit={unit} onAddPiece={addPiece} apply={apply} config={config} assumptions={assumptions} loanTerms={loanTerms} />
          <LandWarnings result={result} parts={parts} state={config.state} shedLoanYears={loanTerms.tenureYears} />
          {parts.length > 0 || missing > 0 ? <LandCompare parts={parts} missingSqm={missing} unit={unit} /> : null}
        </>
      ) : null}
    </section>
  );
}
