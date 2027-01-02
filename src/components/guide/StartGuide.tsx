import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUp, Mic, Square, Volume2, VolumeX, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { fieldControlClass } from '@/components/system/Field';
import { useI18n } from '@/context/I18nContext';
import { useSpeechInput } from '@/hooks/useSpeechInput';
import { useFirstTap, useSpeechOutput } from '@/hooks/useSpeechOutput';
import { getChoice, getSound, readToEnd, sentencesOf, setSound, startTalking, unlockSound, voiceChoice, voiceSound } from '@/lib/guideVoice';
import { cn } from '@/lib/utils';
import { GuidePerson } from './GuidePerson';
import { GuideSettings } from './GuideSettings';
import { SoundWave } from './SoundWave';
import { SpokenText } from './SpokenText';

const LINE = 'setup-line';
const WORD_MS = 55;

/**
 * The guide leading the setup: says each question from the start, shows it word by word, lights up each word as it is
 * said, and takes a tapped, spoken
 * or typed answer. After a spoken answer the microphone opens again once the next question has been asked, so the
 * whole setup can be done by talking.
 */
export function StartGuide({ lead, question, turn, index, total, onBack, onAnswer, children }: {
  /** Said before the question: hello, or the answer just heard. */
  lead: string;
  question: string;
  /** New each time there is something to say, also when the words are the same. */
  turn: number;
  index: number;
  total: number;
  onBack?: () => void;
  onAnswer: (said: string) => void;
  /** The ways to answer by hand. */
  children: ReactNode;
}) {
  const { t, language } = useI18n();
  const { person } = voiceChoice.use() ?? getChoice();
  const sound = voiceSound.use() ?? getSound();
  const voice = useSpeechOutput(language);
  const { speak, stop, supported } = voice;
  const [draft, setDraft] = useState('');
  const talking = useRef(false);
  const line = [lead, question].filter(Boolean).join(' ');

  const answer = useCallback(
    (said: string, spoken: boolean) => {
      if (!said.trim()) return;
      talking.current = spoken;
      setDraft('');
      onAnswer(said);
    },
    [onAnswer]
  );
  const speech = useSpeechInput({ locale: language, onText: setDraft, onDone: (said) => answer(said, true) });
  const { start: listen, cancel } = speech;

  // The guide talks from the start, unless this farmer has turned the voice off before.
  useEffect(startTalking, []);

  useEffect(() => {
    // An answer still being given to the question before does not count for this one.
    cancel();
    if (sound) speak(LINE, line);
  }, [line, turn, sound, speak, cancel]);

  const blocked = useFirstTap(() => !speech.listening && !speech.writing && speak(LINE, line));

  const finished = readToEnd.use();
  const lastFinished = useRef(finished);
  useEffect(() => {
    if (finished === lastFinished.current) return;
    lastFinished.current = finished;
    if (finished?.id === LINE && talking.current) listen('');
  }, [finished, listen]);

  // The next question is where a screen reader and the Tab key go on from; the first screen keeps the browser's own order.
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
  }, [index]);

  const name = t(`guide.${person}`);
  const [main, ...rest] = sentencesOf(question);
  const asking = main ?? question;
  const more = rest.join(' ');
  const from = lead ? lead.length + 1 : 0;
  const words = asking.split(/\s+/);
  // The answer said back is read first; the question follows it.
  const wait = lead ? 700 : 100;
  const after = wait + words.length * WORD_MS;
  const progress = t('start.progress', { n: index + 1, total });
  const doing = speech.listening ? 'guide.listening' : speech.writing ? 'guide.writing' : voice.speaking === LINE ? 'guide.speaking' : 'guide.ready';
  return (
    <section aria-label={t('guide.region', { name })} className="flex min-h-full min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-2">
        {onBack ? (
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={t('start.back')} onClick={onBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
        ) : (
          <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0">
            <Link to="/dashboard" aria-label={t('guide.leave')} onClick={stop}>
              <X className="h-5 w-5" />
            </Link>
          </Button>
        )}
        <div className="mx-auto flex w-full max-w-sm gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1} aria-valuetext={progress} aria-label={progress}>
          {Array.from({ length: total }, (_, at) => (
            <span key={at} className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: at < index ? '100%' : at === index ? '35%' : '0%' }} />
            </span>
          ))}
        </div>
        {supported ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            aria-pressed={sound}
            aria-label={t(sound ? 'guide.mute' : 'guide.unmute')}
            onClick={() => {
              unlockSound();
              setSound(!sound);
            }}
          >
            {sound ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </Button>
        ) : null}
        <GuideSettings />
      </div>

      <div className="flex flex-1 flex-col items-center justify-center py-4 text-center">
        <GuidePerson person={person} mood={speech.listening ? 'listening' : 'idle'} className="setup-person w-28 shrink-0 sm:w-36" />
        <SoundWave listening={speech.listening} className="mt-4 w-56" />
        <p className="mt-1 text-label-13 font-semibold text-muted-foreground" aria-live="off">
          {name} · {t(doing)}
        </p>
        <div key={turn} data-testid="guide-line" className="mt-3 w-full max-w-2xl">
          {lead ? <p className="setup-after text-copy-17 font-semibold text-primary"><SpokenText text={lead} line={line} /></p> : null}{' '}
          <h1 ref={heading} tabIndex={-1} className="mt-1 font-display text-3xl font-bold leading-tight outline-none sm:text-4xl">
            <SpokenText text={asking} line={line} from={from} wordClass="setup-word" wordStyle={(at) => ({ animationDelay: `${wait + at * WORD_MS}ms` })} />
          </h1>
          {rest.length > 0 ? ' ' : null}
          {rest.length > 0 ? (
            <p className="setup-after mx-auto mt-2 max-w-xl text-copy-15 text-muted-foreground" style={{ animationDelay: `${after}ms` }}>
              <SpokenText text={more} line={line} from={from + Math.max(0, question.indexOf(rest[0]))} />
            </p>
          ) : null}
        </div>
        {supported && sound && blocked ? (
          <Button type="button" variant="outline" className="mt-3 min-h-11 gap-2 rounded-full" onClick={unlockSound}>
            <Volume2 aria-hidden />
            {t('guide.talkToMe')}
          </Button>
        ) : null}
        <div key={`answers-${turn}`} className="setup-after mt-6 w-full max-w-2xl" style={{ animationDelay: `${after + 120}ms` }}>
          {children}
        </div>
      </div>

      <form
        className="mx-auto flex w-full max-w-xl items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          unlockSound();
          cancel();
          answer(draft, false);
        }}
      >
        {speech.supported ? (
          <Button
            type="button"
            variant={speech.listening ? 'destructive' : 'default'}
            className="h-14 shrink-0 gap-2 rounded-full px-5"
            aria-pressed={speech.listening}
            disabled={speech.writing}
            onClick={() => {
              unlockSound();
              stop();
              if (speech.listening) {
                talking.current = false;
                speech.stop();
              } else listen('');
            }}
          >
            {speech.listening ? <Square aria-hidden /> : <Mic aria-hidden />}
            {t(speech.listening ? 'guide.doneTalking' : 'guide.answerByVoice')}
          </Button>
        ) : null}
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={300}
          autoComplete="off"
          aria-label={t('guide.typeAnswer')}
          placeholder={t(speech.listening ? 'guide.listening' : 'guide.typeAnswer')}
          className={cn(fieldControlClass, 'h-14 min-w-0 flex-1 rounded-full px-5 text-copy-16')}
        />
        <Button type="submit" size="icon" className="h-14 w-14 shrink-0 rounded-full" disabled={!draft.trim()} aria-label={t('guide.sendAnswer')}>
          <ArrowUp className="h-5 w-5" />
        </Button>
      </form>
      {speech.error ? (
        <p role="alert" className="mt-2 text-center text-copy-14 text-destructive">
          {t(speech.error === 'denied' ? 'ai.voiceDenied' : speech.error === 'no-speech' ? 'ai.voiceNoSpeech' : 'ai.voiceFailed')}
        </p>
      ) : speech.supported ? (
        <p className="mt-2 text-center text-label-13 text-muted-foreground">{t(speech.onServer ? 'assist.micNoteOwn' : 'assist.micNote')}</p>
      ) : null}
    </section>
  );
}
