import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useVoiceGuide, type GuideFarm } from '@/components/assistant/useVoiceGuide';
import { VoiceBar } from '@/components/guide/VoiceBar';
import { optionSpeech, optionTitle } from '@/components/assistant/words';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useAiAssistant } from '@/hooks/useAiAssistant';
import { spokenNow } from '@/lib/guideVoice';
import { planToFarmConfig } from '@/lib/planConfig';
import { readReply, wantsToOpen } from '@/lib/spokenAnswers';
import type { FarmConfig } from '@/types/farm';
import type { FarmFigures, PlanLand, PlanOption } from '@/types/plan';
import { CompareFarms } from './CompareFarms';

const ResultFarm3D = lazy(() => import('./ResultFarm3D'));

/** A farm the farmer changed with the guide before opening it. */
export type ChangedFarm = GuideFarm & { figures: FarmFigures };

const TRY = ['assist.try.1', 'assist.try.2', 'assist.try.3', 'assist.try.4'];
const can3D = () => typeof WebGL2RenderingContext !== 'undefined';
let visits = 0;

/** Tells which farm the guide is talking about, without drawing the page again at every word. */
function FollowStory({ story, starts, onFarm }: { story: string; starts: number[]; onFarm: (index: number) => void }) {
  const now = spokenNow.use();
  const farm = now?.line === story ? starts.filter((start) => start <= now.at).length - 1 : -1;
  useEffect(() => {
    if (farm >= 0) onFarm(farm);
  }, [farm, onFarm]);
  return null;
}

/**
 * Up to three farms worked out from the answers, compared side by side: the guide walks through them and the farm being
 * talked about is the one built in 3D beside them. "Next" shows another, a wish changes the one shown, "open it" takes it.
 */
export function FarmOptions({ options, land, onOpen, links }: { options: PlanOption[]; land?: PlanLand; onOpen: (option: PlanOption, changed?: ChangedFarm) => void; /** Other ways on from here. */ links?: ReactNode }) {
  const { t, language } = useI18n();
  const { token, isAuthenticated } = useAuth();
  const [picked, setPicked] = useState(0);
  const [changes, setChanges] = useState<Record<string, ChangedFarm>>({});
  const [preview, setPreview] = useState<FarmConfig | null>(null);
  const [storyKey] = useState(() => `options${(visits += 1)}`);
  const option = options[picked];
  const planned = useMemo(() => planToFarmConfig(option.plan.config), [option]);
  const farm: GuideFarm = { ...(changes[option.kind] ?? { config: planned, assumptions: {} }), key: option.kind };
  const ai = useAiAssistant({ token, config: farm.config, assumptions: farm.assumptions, locale: language });

  const { story, starts } = useMemo(() => {
    let text = t('choose.speechIntro', { n: options.length });
    const from = options.map((each, index) => {
      text += '\n';
      const start = text.length;
      text += optionSpeech(each, index, options[0].figures, t);
      return start;
    });
    return { story: `${text}\n${t('choose.speechEnd')}`, starts: from };
  }, [options, t]);

  const show = (index: number) => {
    setPicked(index);
    guide.tell(optionSpeech(options[index], index, options[0].figures, t));
  };
  const guide = useVoiceGuide({
    farm,
    land,
    ai,
    canAskAdvisor: isAuthenticated && ai.status?.enabled === true,
    onPreview: setPreview,
    onTake: (next) => {
      const key = next.key ?? option.kind;
      const { figures } = next;
      // Without figures it is the option as it was first offered, so there is no change left to keep.
      setChanges((all) => (figures ? { ...all, [key]: { ...next, figures } } : Object.fromEntries(Object.entries(all).filter(([kind]) => kind !== key))));
    },
    onCommand: (said) => {
      const reply = readReply(said);
      if (reply === 'next') show((picked + 1) % options.length);
      else if (reply === 'back') show((picked + options.length - 1) % options.length);
      else if (reply === 'yes' || wantsToOpen(said)) onOpen(option, changes[option.kind]);
      else return false;
      return true;
    },
  });

  return (
    <>
      <FollowStory story={story} starts={starts} onFarm={setPicked} />
      <main className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[minmax(0,1fr)_minmax(26rem,1.25fr)]">
        <section aria-label={t('app.tab3d')} className="on-field relative h-[28dvh] shrink-0 overflow-hidden md:h-auto">
          {can3D() ? (
            <ErrorBoundary fallback={() => null}>
              <Suspense fallback={null}>
                <ResultFarm3D config={preview ?? farm.config} />
              </Suspense>
            </ErrorBoundary>
          ) : null}
          <div className="pointer-events-none absolute inset-x-0 top-0 p-3 sm:p-5">
            <h1 className="inline-block rounded-2xl bg-card px-4 py-1.5 font-display text-xl font-extrabold text-card-foreground sm:text-3xl">{t('choose.title')}</h1>
            <p className="mt-2 w-fit rounded-full bg-primary px-4 py-1.5 text-copy-15 font-semibold text-primary-foreground" role="status">
              {preview ? t('voice.trying') : optionTitle(option, t)}
            </p>
          </div>
        </section>
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto border-border bg-card p-2 pb-24 text-card-foreground sm:p-4 md:border-l md:pb-24">
          <CompareFarms
            options={options}
            figuresOf={(each) => changes[each.kind]?.figures ?? each.figures}
            isChanged={(each) => changes[each.kind] !== undefined}
            picked={picked}
            // The farm being worked on stays put until the answer is in.
            busy={guide.busy}
            onPick={show}
            onOpen={(each) => onOpen(each, changes[each.kind])}
          />
          <div className="mt-4 flex flex-wrap gap-2">{links}</div>
        </div>
      </main>
      <VoiceBar guide={guide} story={story} storyKey={storyKey} leads examples={TRY} />
    </>
  );
}
