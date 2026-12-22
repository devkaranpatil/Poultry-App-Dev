import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { cn } from '@/lib/utils';
import { AssistantPanel } from './AssistantPanel';
import { useFarmAssistant } from './useFarmAssistant';

/** The assistant on every farm screen: a button in the corner that opens it beside the farm, which stays in use. */
export function FarmAssistantDock() {
  const { t } = useI18n();
  const { isAuthenticated } = useAuth();
  const farm = useFarm();
  const { pathname } = useLocation();
  // The money screens keep Back and Next at the bottom of a phone; the button stands above them.
  const aboveFooter = pathname.includes('/money/');
  const [open, setOpen] = useState(false);
  const state = useFarmAssistant({
    farm: { config: farm.config, assumptions: farm.assumptions, loanTerms: farm.loanTerms },
    onTake: (next) => farm.takeDesign({ config: next.config, assumptions: { ...defaultPoultryAssumptions(next.config.birdType, next.config.farmingModel, next.config.state), ...next.assumptions }, loanTerms: next.loanTerms }),
    ai: farm.ai,
    canAskAdvisor: isAuthenticated && farm.ai.status?.enabled === true,
  });

  // Nothing to bargain over until the farm has figures.
  if (!farm.isVisualizerReady) return null;
  if (!open)
    return (
      <Button type="button" onClick={() => setOpen(true)} className={cn('fixed right-4 z-40 min-h-12 gap-2 rounded-full px-5 text-copy-16 shadow-elevated', aboveFooter ? 'bottom-24 md:bottom-4' : 'bottom-4')}>
        <MessageCircle className="h-5 w-5" aria-hidden />
        {t('assist.open')}
      </Button>
    );
  return (
    <section
      aria-label={t('assist.title')}
      onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}
      className="fixed inset-x-0 bottom-0 z-50 flex h-[72dvh] flex-col rounded-t-2xl border border-border bg-background shadow-elevated animate-in slide-in-from-bottom-8 fade-in-0 duration-300 motion-reduce:animate-none sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[min(44rem,calc(100dvh-8rem))] sm:w-[25rem] sm:rounded-2xl"
    >
      <header className="flex shrink-0 items-center justify-between border-b border-border py-1 pl-4 pr-1">
        <h2 className="font-display text-lg font-bold">{t('assist.title')}</h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11"
          onClick={() => {
            state.voice.stop();
            setOpen(false);
          }}
          aria-label={t('assist.close')}
        >
          <X className="h-5 w-5" />
        </Button>
      </header>
      <AssistantPanel state={state} greeting={t('assist.hello')} className="flex-1" />
    </section>
  );
}
