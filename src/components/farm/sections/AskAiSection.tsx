import { useMemo, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdvisorChat } from '@/components/advisor/AdvisorChat';
import { AuthModal } from '@/components/auth/AuthModal';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useAiAssistant } from '@/hooks/useAiAssistant';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { planToFarmConfig, type FarmFacts } from '@/lib/planConfig';
import type { SectionId } from '@/types/plan';
import { sectionTitleKey } from './sectionContent';

/** "Ask AI about this" (spec section 7): the existing advisor, told which section the farmer is reading. */
export function AskAiSection({ plan, sectionId, assumptions = {} }: { plan: FarmFacts; sectionId: SectionId; assumptions?: Partial<PoultryAssumptions> }) {
  const { t, language } = useI18n();
  const { isAuthenticated, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const config = useMemo(() => planToFarmConfig(plan.config), [plan.config]);
  const ai = useAiAssistant({ token, config, assumptions, locale: language, section: sectionId });
  const title = t('farm.ask.title', { section: t(sectionTitleKey(sectionId)) });
  const suggestions = [1, 2, 3].map((n) => t(`farm.ask.${sectionId}.${n}`));

  const start = () => {
    if (!isAuthenticated) {
      setAuthOpen(true);
      return;
    }
    setOpen(true);
  };

  return (
    <div className="surface p-5">
      {!open ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="lg" onClick={start}>
            <MessageCircle />
            {t('farm.ask.button')}
          </Button>
          <p className="text-copy-14 text-muted-foreground">{t('farm.ask.time')}</p>
        </div>
      ) : (
        <section aria-label={title} className="space-y-3">
          <h2 className="font-display text-lg font-extrabold">{title}</h2>
          <p className="text-copy-14 text-muted-foreground">{t('farm.ask.time')}</p>
          <div className="h-[min(28rem,70dvh)]">
            <AdvisorChat ai={ai} ready suggestions={suggestions} draft={draft} onDraftChange={setDraft} inputRef={inputRef} wide />
          </div>
        </section>
      )}
      <AuthModal open={authOpen} mode={authMode} onOpenChange={setAuthOpen} onModeChange={setAuthMode} redirectTo={window.location.pathname} />
    </div>
  );
}
