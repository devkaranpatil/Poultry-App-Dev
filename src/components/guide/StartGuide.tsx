import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, Square, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fieldControlClass } from '@/components/system/Field';
import { useI18n } from '@/context/I18nContext';
import { useSpeechInput } from '@/hooks/useSpeechInput';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
import { getChoice, getSound, readToEnd, setSound, soundBlocked, unlockSound, voiceChoice, voiceSound } from '@/lib/guideVoice';
import { cn } from '@/lib/utils';
import { GuidePerson } from './GuidePerson';
import { GuideSettings } from './GuideSettings';

const LINE = 'setup-line';

/**
 * The guide in the setup questions: says each one, and takes a spoken or typed answer. After a spoken answer the
 * microphone opens again once the next question has been asked, so the whole setup can be done by talking.
 */
export function StartGuide({ line, turn, onAnswer }: {
  /** What the guide says now. */
  line: string;
  /** New each time there is something to say, also when the words are the same. */
  turn: number;
  onAnswer: (said: string) => void;
}) {
  const { t, language } = useI18n();
  const { person } = voiceChoice.use() ?? getChoice();
  const sound = voiceSound.use() ?? getSound();
  const blocked = soundBlocked.use();
  const voice = useSpeechOutput(language);
  const { speak, stop, supported } = voice;
  const [draft, setDraft] = useState('');
  const talking = useRef(false);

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

  useEffect(() => {
    // An answer still being given to the question before does not count for this one.
    cancel();
    if (sound) speak(LINE, line);
  }, [line, turn, sound, speak, cancel]);

  const finished = readToEnd.use();
  const lastFinished = useRef(finished);
  useEffect(() => {
    if (finished === lastFinished.current) return;
    lastFinished.current = finished;
    if (finished?.id === LINE && talking.current) listen('');
  }, [finished, listen]);

  const name = t(`guide.${person}`);
  const doing = speech.listening ? 'guide.listening' : voice.speaking === LINE ? 'guide.speaking' : null;
  return (
    <section aria-label={t('guide.region', { name })} className="flex items-start gap-3 sm:gap-6">
      <GuidePerson person={person} mood={speech.listening ? 'listening' : 'idle'} className="mt-1 w-20 shrink-0 sm:w-32" />
      <div className="min-w-0 flex-1">
        <div className="rounded-3xl rounded-tl-md border border-border bg-card p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-label-13 font-semibold text-muted-foreground">
              {name}
              {doing ? ` · ${t(doing)}` : ''}
            </p>
            <div className="-mr-2 -mt-2 flex">
              {supported ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11"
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
          </div>
          <p key={turn} className="panel-in text-copy-17 leading-relaxed" data-testid="guide-line">
            {line}
          </p>
          {supported && (!sound || blocked) ? (
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11 gap-2"
              onClick={() => {
                unlockSound();
                if (sound) speak(LINE, line);
                else setSound(true);
              }}
            >
              <Volume2 aria-hidden />
              {t('guide.talkToMe')}
            </Button>
          ) : null}
        </div>
        <form
          className="mt-3 flex items-center gap-2"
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
              variant={speech.listening ? 'default' : 'outline'}
              className="h-12 shrink-0 gap-2 rounded-full px-4"
              aria-pressed={speech.listening}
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
            className={cn(fieldControlClass, 'h-12 min-w-0 flex-1 rounded-full px-4 text-copy-16')}
          />
          <Button type="submit" size="icon" className="h-12 w-12 shrink-0 rounded-full" disabled={!draft.trim()} aria-label={t('guide.sendAnswer')}>
            <ArrowUp className="h-5 w-5" />
          </Button>
        </form>
        {speech.error ? (
          <p role="alert" className="mt-2 text-copy-14 text-destructive">
            {t(speech.error === 'denied' ? 'ai.voiceDenied' : speech.error === 'no-speech' ? 'ai.voiceNoSpeech' : 'ai.voiceFailed')}
          </p>
        ) : speech.supported ? (
          <p className="mt-2 text-label-13 text-muted-foreground">{t('assist.micNote')}</p>
        ) : null}
      </div>
    </section>
  );
}
