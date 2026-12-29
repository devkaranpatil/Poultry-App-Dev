import { useMemo, useState } from 'react';
import { Box } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { isSectionId, shortSentence } from '@/components/farm/sections/sectionContent';
import { VoiceBar } from '@/components/guide/VoiceBar';
import { useAuth } from '@/context/AuthContext';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { farmTotals, type FarmTotals } from '@/lib/farmTotals';
import { formatNumber } from '@/lib/format';
import { isMoneySubstep } from '@/lib/farmPaths';
import { ownMoneyAfterLoan } from '@/lib/loan';
import { calcToFacts } from '@/lib/planConfig';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { birdNames } from '@/lib/shedGroups';
import { sectionForPart } from '@/lib/farmParts';
import { readPlace } from '@/lib/spokenAnswers';
import { readPart } from '@/lib/spokenFarms';
import { missingText } from './landCostText';
import { useFarmSwitch } from './useFarmSwitch';
import { useVoiceGuide } from './useVoiceGuide';
import { rupees } from './words';

const TRY = ['order.try.1', 'order.try.2', 'assist.try.2', 'order.try.3', 'assist.try.3'];
const SAVE_TEXT = { none: 'order.saveLater', saving: 'order.saving', saved: 'order.saved', failed: 'order.saveFailed', conflict: 'order.saveConflict' };
let visits = 0;
const moneyOf = ({ financedCost, returns }: FarmTotals) => ({ financedCostInr: financedCost, annualProfitInr: returns.annualProfit });

/** The guide on every farm screen: tells what each one shows, opens them on request, and shows changed farms on the 3D model. */
export function FarmVoice() {
  const { t } = useI18n();
  const { isAuthenticated } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  // Each opening of a farm is its own talk.
  const [key] = useState(() => `farm${(visits += 1)}`);
  const page = pathname.slice(base.length + 1).replace(/^money\//, '') || 'home';
  const onModel = page === 'home' || isSectionId(page);

  const { activeResult, history, act, autosave } = farm;
  const money = useMemo(() => (activeResult ? moneyOf(farmTotals(activeResult)) : null), [activeResult]);
  const saveText = t(base === '/demo' ? 'order.saveDemo' : base === '/start/farm' ? 'order.saveGuest' : SAVE_TEXT[autosave.status ?? 'none']);

  const switchFarm = useFarmSwitch({ base, autosave });

  const guide = useVoiceGuide({
    hands: {
      farm: { config: farm.config, assumptions: farm.assumptions, loanTerms: farm.loanTerms },
      act: (actions) => {
        // A step of its own: it never joins a number the farmer was just typing.
        history.beginGroup();
        const done = act(actions);
        history.endGroup();
        return done;
      },
      redo: history.redo,
      money,
      failed: farm.calculationError !== null,
      saveText,
    },
    farm: farm.isVisualizerReady ? { key, config: farm.config, assumptions: farm.assumptions, loanTerms: farm.loanTerms } : null,
    onTake: (next) => farm.takeDesign({ config: next.config, assumptions: { ...defaultPoultryAssumptions(next.config.birdType, next.config.farmingModel, next.config.state), ...next.assumptions }, loanTerms: next.loanTerms }),
    history: farm.history,
    onPreview: farm.setPreview,
    onCommand: (said) => {
      const part = readPart(said);
      if (part) {
        // As a tap on the part does it: closing it is one step back, however many were opened.
        const onPart = isSectionId(page);
        navigate(`${base}/${sectionForPart(part)}`, { replace: onPart, state: { part, partOpened: page === 'home' || (onPart && state?.partOpened === true) } });
        return true;
      }
      // Before the places: "open my Nagpur farm" also has the word "farm" in it.
      const change = switchFarm(said);
      if (change) return change;
      const place = readPlace(said);
      if (!place) return false;
      navigate(place === 'home' ? base : isMoneySubstep(place) ? `${base}/money/${place}` : `${base}/${place}`);
      return true;
    },
    section: isSectionId(page) ? page : undefined,
    ai: farm.ai,
    canAskAdvisor: isAuthenticated && farm.ai.status?.enabled === true,
  });

  const { displayedResult: result, config } = farm;
  const story = useMemo(() => {
    if (!farm.isVisualizerReady || !result || farm.busy) return null;
    const totals = farmTotals(result);
    const { annualProfit } = totals.returns;
    const year = t(annualProfit < 0 ? 'assist.loss' : 'assist.profit', { amount: rupees(annualProfit, t) });
    const cost = rupees(totals.financedCost, t);
    // A year's profit is never said without what is not counted in it.
    const withMissing = (said: string) => [said, missingText(config.land, t)].filter(Boolean).join(' ');
    if (page === 'home') return withMissing(t('voice.farm', { birds: formatNumber(totals.birds), bird: birdNames(config, t), place: config.district, cost, year }));
    if (page === 'cost') return t('voice.cost', { cost });
    if (page === 'earnings' || page === 'pay') return withMissing(t('voice.earnings', { year }));
    if (page === 'loan') return t('voice.loan', { own: rupees(ownMoneyAfterLoan(totals.returns, farm.loanTerms), t) });
    if (page === 'risk' || page === 'report') return t(`voice.${page}`);
    if (!isSectionId(page)) return null;
    const facts = calcToFacts(config, result);
    const section = facts.sections.find((each) => each.id === page);
    return section ? shortSentence(section, facts, t) : null;
  }, [farm.isVisualizerReady, farm.busy, farm.loanTerms, result, config, page, t]);

  // Nothing to talk about until the farm has a size and a place.
  if (!farm.isVisualizerReady) return null;
  return (
    <VoiceBar raised
      guide={guide}
      story={story}
      storyKey={`${key}:${page}`}
      leads={base !== '/demo'}
      examples={isSectionId(page) ? [`farm.ask.${page}.1`, ...TRY, `farm.ask.${page}.2`] : TRY}
      where={
        onModel ? (
          t('voice.onModel')
        ) : (
          <Link to={base} className="inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline">
            <Box className="h-4 w-4" aria-hidden />
            {t('voice.seeOnModel')}
          </Link>
        )
      }
    />
  );
}
