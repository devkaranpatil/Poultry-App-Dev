import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Art, type ArtName } from '@/app/art/Art';
import { AssistantPanel } from '@/components/assistant/AssistantPanel';
import { newVisit, useFarmAssistant, type AssistantFarm } from '@/components/assistant/useFarmAssistant';
import { GuidePerson } from '@/components/guide/GuidePerson';
import { GuideSettings } from '@/components/guide/GuideSettings';
import { compromise, optionTitle, optionsSpeech, rupees } from '@/components/assistant/words';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useAiAssistant } from '@/hooks/useAiAssistant';
import { formatNumber } from '@/lib/format';
import { getChoice, voiceChoice } from '@/lib/guideVoice';
import { planToFarmConfig } from '@/lib/planConfig';
import { cn } from '@/lib/utils';
import type { FarmFigures, PlanLand, PlanOption } from '@/types/plan';

/** A farm the farmer changed with the assistant before opening it. */
export type ChangedFarm = AssistantFarm & { figures: FarmFigures };

const HEN: Record<string, ArtName> = { broiler: 'hen-broiler', desi: 'hen-desi' };

function OptionCard({ option, changed, asked, active, picked, onPoint, onPick, onOpen }: {
  option: PlanOption;
  changed?: ChangedFarm;
  asked: FarmFigures;
  /** Pointed at, or chosen while no other card is: lifted, with its compromise open. */
  active: boolean;
  /** The one the assistant talks about. */
  picked: boolean;
  onPoint: (pointed: boolean) => void;
  onPick: () => void;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const figures = changed?.figures ?? option.figures;
  const birdType = changed?.config.birdType ?? String(option.plan.config.birdType);
  const loss = figures.annualProfitInr < 0;
  const title = optionTitle(option, t);
  return (
    <article
      aria-label={title}
      data-testid="farm-option"
      data-active={active}
      data-picked={picked}
      // Not onMouseEnter: React misses it when the pointer comes from something just taken off the page, here the last question.
      onMouseMove={() => onPoint(true)}
      onMouseLeave={() => onPoint(false)}
      onFocus={onPick}
      onClick={onPick}
      className={cn(
        'group flex cursor-pointer flex-col rounded-3xl border-2 bg-card p-5 transition-[transform,border-color,box-shadow] duration-300 ease-out motion-reduce:transition-none sm:p-6',
        active ? 'border-primary shadow-elevated md:-translate-y-2 motion-reduce:md:translate-y-0' : 'border-border'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-2xl font-bold leading-tight">{title}</h2>
        <Art name={HEN[birdType] ?? 'hen-layer'} sizes="96px" className={cn('lift-art -mr-1 -mt-2 w-20 shrink-0 sm:w-24', active && 'scale-110')} />
      </div>
      <p className="mt-3 text-copy-15 text-muted-foreground">{t(loss ? 'choose.yearLoss' : 'choose.yearProfit')}</p>
      <p className={cn('font-display text-4xl font-bold leading-tight', loss ? 'text-destructive' : 'text-primary')}>{rupees(figures.annualProfitInr, t)}</p>
      <dl className="mb-5 mt-4 space-y-1.5 text-copy-16">
        {[
          [t('assist.row.birds'), formatNumber(figures.birds)],
          [t('assist.row.start'), rupees(figures.financedCostInr, t)],
          [t('assist.row.payback'), figures.paybackYears === null ? t('returns.noPayback') : t('returns.paybackYears', { years: formatNumber(figures.paybackYears) })],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {changed ? (
        <p className="mb-5 flex items-center gap-2 text-copy-15 font-semibold text-primary">
          <Check className="h-4 w-4 shrink-0" aria-hidden />
          {t('choose.changed')}
        </p>
      ) : (
        // Closed cards keep the words for screen readers; pointing at, tabbing to or tapping a card opens them.
        <div className={cn('grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none', active ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
          <div className="overflow-hidden">
            <div className="mb-5 rounded-2xl bg-secondary p-4">
              <h3 className="text-copy-15 font-semibold">{t('choose.giveUpTitle')}</h3>
              <p className="mt-1 text-copy-15 leading-relaxed">{compromise(option, asked, t)}</p>
            </div>
          </div>
        </div>
      )}
      <Button type="button" size="lg" variant={active ? 'default' : 'outline'} className="mt-auto min-h-12 w-full" onClick={onOpen} aria-label={`${t('choose.open')}: ${title}`}>
        {t('choose.open')}
        <ArrowRight aria-hidden />
      </Button>
    </article>
  );
}

/** Up to three farms worked out from the answers, each with what it gives up, and the assistant to bargain with. */
export function FarmOptions({ options, land, onOpen }: { options: PlanOption[]; land?: PlanLand; onOpen: (option: PlanOption, changed?: ChangedFarm) => void }) {
  const { t, language } = useI18n();
  const { token, isAuthenticated } = useAuth();
  const { person } = voiceChoice.use() ?? getChoice();
  const [listening, setListening] = useState(false);
  const [picked, setPicked] = useState(0);
  const [pointed, setPointed] = useState<number | null>(null);
  const [changes, setChanges] = useState<Record<string, ChangedFarm>>({});
  const option = options[picked];
  const [visit] = useState(newVisit);
  const farm: AssistantFarm = { ...(changes[option.kind] ?? { config: planToFarmConfig(option.plan.config), assumptions: {} }), key: `${visit}:${option.kind}` };
  const ai = useAiAssistant({ token, config: farm.config, assumptions: farm.assumptions, locale: language });
  const state = useFarmAssistant({
    farm,
    land,
    ai,
    canAskAdvisor: isAuthenticated && ai.status?.enabled === true,
    onTake: (next) => {
      const key = next.key?.split(':')[1] ?? option.kind;
      const { figures } = next;
      // Without figures it is the option as it was first offered, so there is no change left to keep.
      setChanges((all) => (figures ? { ...all, [key]: { ...next, figures } } : Object.fromEntries(Object.entries(all).filter(([kind]) => kind !== key))));
    },
  });

  return (
    <>
      <div className={cn('grid gap-5 md:grid-cols-2', options.length > 2 && 'lg:grid-cols-3')}>
        {options.map((each, index) => (
          <OptionCard
            key={each.kind}
            option={each}
            changed={changes[each.kind]}
            asked={options[0].figures}
            active={index === (pointed ?? picked)}
            picked={index === picked}
            onPoint={(on) => setPointed(on ? index : null)}
            // The farm being worked on stays put until the answer is in.
            onPick={() => !state.busy && setPicked(index)}
            onOpen={() => onOpen(each, changes[each.kind])}
          />
        ))}
      </div>
      <section aria-label={t('assist.title')} className="mt-12 overflow-hidden rounded-3xl border border-border bg-card lg:mt-16">
        <header className="flex items-center gap-4 border-b border-border bg-secondary px-5 py-4">
          <GuidePerson person={person} mood={listening ? 'listening' : state.busy ? 'thinking' : 'idle'} className="w-20 shrink-0 sm:w-24" />
          <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl font-bold">{t('choose.askTitle')}</h2>
          <p className="mt-1 text-copy-16" aria-live="polite">{t('choose.changing', { name: optionTitle(option, t) })}</p>
          </div>
          <GuideSettings />
        </header>
        <AssistantPanel state={state} greeting={optionsSpeech(options, t)} onListening={setListening} className="max-h-[42rem]" />
      </section>
    </>
  );
}
