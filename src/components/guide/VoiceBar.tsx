import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { ArrowUp, ChevronDown, Mic, Square, Undo2, Volume2, VolumeX, X } from 'lucide-react';
import { AdvisorAnswer } from '@/components/advisor/AdvisorAnswer';
import { GUIDE, type VoiceGuide } from '@/components/assistant/useVoiceGuide';
import { Button } from '@/components/ui/button';
import { fieldControlClass } from '@/components/system/Field';
import { useI18n } from '@/context/I18nContext';
import { useSpeechInput } from '@/hooks/useSpeechInput';
import { useFirstTap } from '@/hooks/useSpeechOutput';
import { getChoice, getSound, readToEnd, setSound, startTalking, unlockSound, voiceChoice, voiceSound } from '@/lib/guideVoice';
import { cn } from '@/lib/utils';
import { GuidePerson } from './GuidePerson';
import { GuideSettings } from './GuideSettings';
import { SoundWave } from './SoundWave';
import { SpokenSentence } from './SpokenText';
import { SuggestionCard } from './SuggestionCard';

/** What has been told already, so a page does not say it again on every visit. */
const told = new Set<string>();

/**
 * The guide on every page: a small see-through button at the right with a sound bar, not a chat. It talks and listens by
 * itself; pointing at it or tapping it opens a narrow window with the words being said and a place to type. After a spoken wish the microphone opens again.
 */
export function VoiceBar({ guide, story, storyKey, leads = false, where, examples, raised = false }: {
  guide: VoiceGuide;
  /** What the guide says about this page, once it can. */
  story: string | null;
  storyKey: string;
  /** Talks on arriving, unless the farmer has turned the voice off. */
  leads?: boolean;
  where?: ReactNode;
  /** Message keys of things to say. */
  examples: string[];
  /** Stands above a strip of buttons at the foot of the page. */
  raised?: boolean;
}) {
  const { t, language } = useI18n();
  const { person } = voiceChoice.use() ?? getChoice();
  const sound = voiceSound.use() ?? getSound();
  const { voice, busy, send, tell, onListening } = guide;
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<'auto' | 'open' | 'shut'>('auto');
  const talking = useRef(false);

  const latest = useRef(send);
  latest.current = send;
  const submit = useCallback((text: string, spoken: boolean) => {
    if (!text.trim()) return;
    talking.current = spoken;
    setMode((now) => (now === 'shut' ? 'auto' : now));
    setDraft('');
    void latest.current(text);
  }, []);
  const speech = useSpeechInput({ locale: language, onText: setDraft, onDone: (text) => submit(text, true) });
  const { listening, writing, start: listen, cancel } = speech;

  useEffect(() => onListening(listening || writing), [listening, writing, onListening]);

  const finished = readToEnd.use();
  const lastFinished = useRef(finished);
  useEffect(() => {
    if (finished === lastFinished.current) return;
    lastFinished.current = finished;
    if (talking.current && getSound() && finished?.id === GUIDE) listen('');
  }, [finished, listen]);

  useEffect(() => {
    if (leads) startTalking();
  }, [leads]);

  // The page's own story, when the guide is not in the middle of something else.
  const quiet = !busy && !listening && !writing && !guide.offer && !guide.question && !guide.answer;
  // Not over an answer already given here: the story waits for the figures, and the farmer may have asked before them.
  const answeredOn = useRef<string>();
  useEffect(() => {
    if (guide.said) answeredOn.current = storyKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the page it was said on, not the one opened after it
  }, [guide.said]);
  useEffect(() => {
    if (!story || !quiet || told.has(storyKey)) return;
    told.add(storyKey);
    if (answeredOn.current === storyKey) return;
    tell(story);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tell` is new on every render
  }, [story, storyKey, quiet]);

  const said = guide.said || story || '';
  const aloud = guide.said ? guide.aloud : said;
  const blocked = useFirstTap(() => !listening && !writing && said && voice.speak(GUIDE, aloud));

  // The small button stands by itself; its window opens on pointing at it, stays on a tap, and comes by itself when
  // there is something to look at.
  const [near, setNear] = useState(false);
  const leaving = useRef<number>();
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  const needed = guide.shown !== null || guide.question !== null || guide.answer !== null || busy || listening || writing || speech.error !== null;
  useEffect(() => {
    if (needed) setMode((now) => (now === 'shut' ? 'auto' : now));
  }, [needed]);
  const open = mode === 'open' || (mode === 'auto' && (near || needed));
  const close = () => {
    setMode('shut');
    setNear(false);
    guide.closeAnswer();
  };
  // A tap anywhere else puts the window away; what is still being offered stays.
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (mode !== 'open') return;
    const away = (event: Event) => {
      const target = event.target as Element;
      if (box.current?.contains(target) || target.closest?.('[data-radix-popper-content-wrapper]')) return;
      setMode('auto');
      setNear(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [mode]);
  const point = (event: PointerEvent, here: boolean) => {
    if (event.pointerType === 'touch') return;
    window.clearTimeout(leaving.current);
    if (here) setNear(true);
    else
      leaving.current = window.setTimeout(() => {
        setNear(false);
        setMode((now) => (now === 'shut' ? 'auto' : now));
      }, 350);
  };

  // A long answer and the card under it scroll together. While more is out of sight below, that is said.
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const measure = useCallback(() => {
    const view = scroller.current;
    const below = Boolean(view) && view!.scrollHeight - view!.scrollTop - view!.clientHeight > 8;
    // The button goes once all has been seen: the keyboard goes to what it was scrolling.
    if (!below && view && document.activeElement === moreButton.current) view.focus();
    setMore(below);
  }, []);
  // A new answer is read from its top.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [said, open]);
  useEffect(measure);
  useEffect(() => {
    const view = scroller.current;
    if (!view || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    [view, ...view.children].forEach((each) => watch.observe(each));
    return () => watch.disconnect();
  }, [measure, open, guide.shown, guide.answer]);

  const name = t(`guide.${person}`);
  const doing = t(listening ? 'guide.listening' : writing ? 'guide.writing' : busy ? 'guide.thinking' : voice.speaking === GUIDE ? 'guide.speaking' : 'guide.ready');
  const caption = listening ? draft || t('guide.listening') : writing ? t('guide.writing') : busy ? guide.heard : voice.speaking === GUIDE ? <SpokenSentence line={said} /> : said;
  const problem = speech.error ? t(speech.error === 'denied' ? 'ai.voiceDenied' : speech.error === 'no-speech' ? 'ai.voiceNoSpeech' : 'ai.voiceFailed') : null;
  const tool = 'h-11 w-11 shrink-0 rounded-full';
  const glass = 'on-field glass-field border border-border shadow-elevated';

  return (
    <section
      ref={box}
      aria-label={t('guide.region', { name })}
      data-testid="voice-bar"
      className={cn(
        'fixed z-40 flex flex-col items-end gap-2',
        raised ? 'bottom-[var(--guide-bottom,calc(env(safe-area-inset-bottom)+5rem))] right-[var(--guide-right,0.75rem)] lg:bottom-[var(--guide-bottom,1rem)]' : 'bottom-3 right-3 sm:right-4',
        // The open window needs the height: on a phone it stands over the buttons while the farmer talks.
        raised && open && 'max-lg:bottom-[calc(env(safe-area-inset-bottom)+5rem)]'
      )}
      onPointerEnter={(event) => point(event, true)}
      onPointerLeave={(event) => point(event, false)}
      onKeyDown={(event) => event.key === 'Escape' && close()}
    >
      <p role="status" className="sr-only">{busy ? t('assist.working') : said}</p>
      {open ? (
        <div
          id="guide-window"
          data-testid="guide-window"
          // Using the window keeps it open; only pointing at it does not.
          onPointerDown={() => setMode('open')}
          className={cn(glass, 'panel-in flex w-[min(17.5rem,calc(100vw-1.5rem))] flex-col gap-2 rounded-3xl p-3', raised ? 'max-h-[calc(100dvh-11rem)] lg:max-h-[calc(100dvh-var(--guide-bottom,1rem)-10rem)]' : 'max-h-[calc(100dvh-10rem)]')}
        >
          <div className="flex items-center">
            <p className="mr-auto min-w-0 truncate pl-1 text-label-13 font-semibold text-muted-foreground" data-testid="guide-doing">
              {name} · {doing}
            </p>
            {voice.supported ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={tool}
                aria-pressed={sound}
                aria-label={t(sound ? 'guide.mute' : 'guide.unmute')}
                onClick={() => {
                  unlockSound();
                  setSound(!sound);
                  if (!sound && said) voice.speak(GUIDE, aloud);
                }}
              >
                {sound ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
              </Button>
            ) : null}
            <GuideSettings className="rounded-full" />
            <Button type="button" variant="ghost" size="icon" className={tool} aria-label={t('voice.close')} onPointerDown={(event) => event.stopPropagation()} onClick={close}>
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div ref={scroller} tabIndex={-1} onScroll={measure} data-testid="guide-scroll" className="custom-scrollbar rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain">
            {guide.heard && !busy && !listening && (guide.undo || guide.question) ? (
              <p className="truncate px-1 text-label-13 text-muted-foreground" title={guide.heard} data-testid="guide-heard">“{guide.heard}”</p>
            ) : null}
            {problem ? (
              <p role="alert" className="px-1 text-copy-15 text-destructive">{problem}</p>
            ) : guide.answer?.content ? null : (
              <p className="shrink-0 whitespace-pre-line px-1 text-copy-16 leading-snug" data-testid="guide-line" aria-hidden>
                {caption}
              </p>
            )}
            {sound && blocked && voice.supported ? <p className="px-1 text-label-13 text-primary">{t('voice.tapToHear')}</p> : null}
            {guide.shown ? (
              <SuggestionCard guide={guide} where={where} />
            ) : guide.answer?.content ? (
              <div className="rounded-2xl bg-card p-3" data-testid="guide-answer">
                <p className="mb-1 text-copy-14 font-semibold text-primary">{guide.heard}</p>
                <AdvisorAnswer message={guide.answer} pending={guide.answering} onVote={guide.rate} />
              </div>
            ) : null}
          </div>
          {more ? (
            <Button ref={moreButton} type="button" variant="ghost" className="min-h-11 shrink-0 rounded-full border border-border" onClick={() => scroller.current?.scrollBy({ top: scroller.current.clientHeight * 0.8 })}>
              <ChevronDown aria-hidden />
              {t('guide.more')}
            </Button>
          ) : null}
          {guide.question && guide.question.choices.length > 0 ? (
            <ul className="custom-scrollbar flex min-h-24 flex-col gap-1.5 overflow-y-auto" aria-label={guide.question.text} data-testid="guide-choices">
              {guide.question.choices.map((choice) => (
                <li key={choice.id}>
                  <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal rounded-2xl px-3 py-2 text-left text-copy-15" onClick={() => guide.answerWith(choice)}>
                    {choice.label}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {guide.undo ? (
            <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-full" onClick={guide.undo}>
              <Undo2 aria-hidden />
              {t('assist.undo')}
            </Button>
          ) : null}
          {guide.answering ? (
            <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-full" onClick={guide.stopAnswer}>
              <Square aria-hidden />
              {t('ai.stop')}
            </Button>
          ) : null}
          {needed || draft || guide.undo ? null : (
            <ul className="flex shrink-0 flex-col gap-1" aria-label={t('assist.tryLabel')}>
              {examples.slice(0, 3).map((key) => (
                <li key={key}>
                  <button type="button" onClick={() => submit(t(key), false)} className="min-h-11 w-full rounded-xl px-2 text-left text-copy-14 leading-tight text-muted-foreground hover:bg-accent hover:text-accent-foreground">
                    {t(key)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="relative shrink-0"
            onSubmit={(event) => {
              event.preventDefault();
              unlockSound();
              cancel();
              submit(draft, false);
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onFocus={() => setMode('open')}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }}
              maxLength={500}
              rows={2}
              placeholder={t('assist.placeholder')}
              aria-label={t('assist.placeholder')}
              className={cn(fieldControlClass, 'block h-auto w-full resize-none rounded-2xl py-2.5 pl-3.5 pr-14 text-copy-16 leading-snug')}
            />
            <Button type="submit" size="icon" className="absolute bottom-1.5 right-1.5 h-11 w-11 rounded-full" disabled={!draft.trim() || guide.answering} aria-label={t('assist.send')}>
              <ArrowUp className="h-5 w-5" />
            </Button>
          </form>
        </div>
      ) : null}

      <div className={cn(glass, 'flex h-16 shrink-0 items-center gap-2 rounded-full p-2')}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? 'guide-window' : undefined}
          aria-label={t('voice.type', { name })}
          onClick={() => {
            unlockSound();
            if (mode === 'open') close();
            else setMode('open');
          }}
          className="flex items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <GuidePerson person={person} mood={listening ? 'listening' : busy || writing ? 'thinking' : 'idle'} className="w-11" />
          <SoundWave listening={listening} thinking={busy || writing} count={9} className="h-7 w-14" />
        </button>
        {speech.supported ? (
          <Button
            type="button"
            size="icon"
            variant={listening ? 'destructive' : 'default'}
            className="h-11 w-11 shrink-0 rounded-full"
            aria-pressed={listening}
            aria-label={t(listening ? 'guide.doneTalking' : 'guide.answerByVoice')}
            disabled={guide.answering || writing}
            onClick={() => {
              unlockSound();
              voice.stop();
              if (listening) {
                talking.current = false;
                speech.stop();
              } else listen('');
            }}
          >
            {listening ? <Square className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
