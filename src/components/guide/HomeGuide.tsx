import { useNavigate } from 'react-router-dom';
import { useVoiceGuide } from '@/components/assistant/useVoiceGuide';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useAiAssistant } from '@/hooks/useAiAssistant';
import { getChoice, voiceChoice } from '@/lib/guideVoice';
import { wantsNewFarm } from '@/lib/spokenAnswers';
import { DEFAULT_CONFIG } from '@/types/farm';
import { VoiceBar } from './VoiceBar';

const EXAMPLES = ['guide.try.plan', 'guide.try.1', 'guide.try.2', 'guide.try.3'];
const NOTHING = {};

/** The guide on signed-in pages without a farm: it answers general questions and leads to a farm. */
export function HomeGuide() {
  const { t, language } = useI18n();
  const { token } = useAuth();
  const navigate = useNavigate();
  const { person } = voiceChoice.use() ?? getChoice();
  const ai = useAiAssistant({ token, config: DEFAULT_CONFIG, assumptions: NOTHING, locale: language, noFarm: true });
  const guide = useVoiceGuide({
    farm: null,
    ai,
    canAskAdvisor: token !== null && ai.status?.enabled === true,
    onCommand: (said) => {
      if (!wantsNewFarm(said)) return false;
      navigate('/start');
      return true;
    },
  });
  return (
    <>
      {/* Room to scroll the end of the page clear of the guide. */}
      <div className="h-20" aria-hidden />
      <VoiceBar guide={guide} story={t('guide.hello', { name: t(`guide.${person}`) })} storyKey="hello" examples={EXAMPLES} />
    </>
  );
}
