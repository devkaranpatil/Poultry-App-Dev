import type { ReactNode } from 'react';
import { useFarmAssistant } from '@/components/assistant/useFarmAssistant';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useAiAssistant } from '@/hooks/useAiAssistant';
import { getChoice, voiceChoice } from '@/lib/guideVoice';
import { DEFAULT_CONFIG } from '@/types/farm';
import { GuideDock } from './GuideDock';

const EXAMPLES = ['guide.try.1', 'guide.try.2', 'guide.try.3'];
const NOTHING = {};

/** The guide on signed-in pages without a farm: it answers general questions and leads to a farm. */
export function HomeGuide({ actions }: { actions?: ReactNode }) {
  const { t, language } = useI18n();
  const { token } = useAuth();
  const { person } = voiceChoice.use() ?? getChoice();
  const ai = useAiAssistant({ token, config: DEFAULT_CONFIG, assumptions: NOTHING, locale: language, noFarm: true });
  const state = useFarmAssistant({ farm: null, ai, canAskAdvisor: token !== null && ai.status?.enabled === true, onTake: () => {} });
  const name = t(`guide.${person}`);
  return <GuideDock state={state} label={t('guide.ask', { name })} greeting={t('guide.hello', { name })} examples={EXAMPLES} actions={actions} />;
}
