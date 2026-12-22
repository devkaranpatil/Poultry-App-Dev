import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { AssistantPanel } from '@/components/assistant/AssistantPanel';
import type { FarmAssistantState } from '@/components/assistant/useFarmAssistant';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/context/I18nContext';
import { getChoice, unlockSound, voiceChoice } from '@/lib/guideVoice';
import { createShared } from '@/lib/sharedState';
import { cn } from '@/lib/utils';
import { GuidePerson } from './GuidePerson';
import { GuideSettings } from './GuideSettings';

/** Open on one page, open on the next. */
const dockOpen = createShared(false);

/** What the guide is doing, in words. */
function useDoing(state: FarmAssistantState, listening: boolean) {
  const { t } = useI18n();
  return t(listening ? 'guide.listening' : state.busy ? 'guide.thinking' : state.voice.speaking ? 'guide.speaking' : 'guide.ready');
}

/** The guide in the corner of a page: a person who opens a conversation beside the page, which stays in use. */
export function GuideDock({ state, label, greeting, examples, actions, raised = false }: {
  state: FarmAssistantState;
  /** On the button that opens it. */
  label: string;
  greeting: string;
  examples?: string[];
  actions?: ReactNode;
  /** Above a bar at the foot of a phone. */
  raised?: boolean;
}) {
  const { t } = useI18n();
  const { person } = voiceChoice.use() ?? getChoice();
  const open = dockOpen.use();
  const [listening, setListening] = useState(false);
  const doing = useDoing(state, listening);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  const close = () => {
    state.voice.stop();
    dockOpen.set(false);
  };
  // Focus goes back to the button the panel came from.
  useEffect(() => {
    if (wasOpen.current && !open) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!open)
    return (
      <button
        ref={opener}
        type="button"
        onClick={() => {
          unlockSound();
          dockOpen.set(true);
        }}
        className={cn(
          'fixed right-4 z-40 flex min-h-14 items-center gap-3 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-5 text-copy-16 font-semibold text-card-foreground shadow-elevated transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
          raised ? 'bottom-24 md:bottom-4' : 'bottom-4'
        )}
      >
        <GuidePerson person={person} className="w-14" />
        {label}
      </button>
    );
  return (
    <section
      aria-label={t('assist.title')}
      onKeyDown={(event) => event.key === 'Escape' && !event.defaultPrevented && close()}
      className="fixed inset-x-0 bottom-0 z-50 flex h-[78dvh] flex-col rounded-t-2xl border border-border bg-background text-foreground shadow-elevated animate-in slide-in-from-bottom-8 fade-in-0 duration-300 motion-reduce:animate-none sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[min(46rem,calc(100dvh-8rem))] sm:w-[25rem] sm:rounded-2xl"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-border py-2 pl-4 pr-1">
        <GuidePerson person={person} mood={listening ? 'listening' : state.busy ? 'thinking' : 'idle'} className="my-1 w-16 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold leading-tight">{t(`guide.${person}`)}</h2>
          <p className="text-copy-14 text-muted-foreground" data-testid="guide-doing">{doing}</p>
        </div>
        <GuideSettings />
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={close} aria-label={t('assist.close')}>
          <X className="h-5 w-5" />
        </Button>
      </header>
      <AssistantPanel state={state} greeting={greeting} examples={examples} actions={actions} onListening={setListening} className="flex-1" />
    </section>
  );
}
