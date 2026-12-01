import { useState } from 'react';
import { AdvisorChat } from '@/components/advisor/AdvisorChat';
import { useAuth } from '@/context/AuthContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';

/** The Ask AI tab: the assistant with the whole farm as context; a signed-out visitor is asked to sign in. */
export default function FarmAsk() {
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const [draft, setDraft] = useState('');
  const suggestions = [1, 2, 3].map((n) => t(`farm.ask.farm.${n}`));
  return (
    <section className="space-y-4">
      <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{t('farm.tab.ask')}</h1>
      <p className="text-muted-foreground">{t('ws.askAdvisorHint')}</p>
      <AdvisorChat ai={token ? farm.ai : undefined} ready={farm.isVisualizerReady && Boolean(farm.displayedResult)} suggestions={suggestions} draft={draft} onDraftChange={setDraft} wide />
    </section>
  );
}
