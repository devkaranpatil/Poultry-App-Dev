import { Play, Settings2, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useI18n } from '@/context/I18nContext';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
import { deviceVoiceId, deviceVoices, getChoice, hostedVoiceFor, setChoice, unlockSound, useHostedVoices, voiceChoice, voiceToken } from '@/lib/guideVoice';
import { cn } from '@/lib/utils';
import type { GuidePersonId } from '@/services/voice.service';
import { GuidePerson } from './GuidePerson';

const PEOPLE: GuidePersonId[] = ['asha', 'ravi'];
const SAMPLE = 'voice-sample';

/** "Microsoft Neerja Online (Natural) - English (India)" is shown as "Neerja (Natural)". */
const shortName = (name: string) => name.replace(/^(Microsoft|Google)\s+/, (maker) => (maker.startsWith('Google') ? 'Google ' : '')).replace(/\s+Online\b/, '').replace(/\s+-\s+.*$/, '');

/** Who the guide is, which voice speaks, and how fast. Each voice can be heard before it is chosen. */
export function GuideSettings({ className }: { className?: string }) {
  const { t, language } = useI18n();
  const choice = voiceChoice.use() ?? getChoice();
  const signedIn = voiceToken.use() !== null;
  const loaded = useHostedVoices(language);
  const hosted = signedIn ? loaded : [];
  const voice = useSpeechOutput(language);
  const device = deviceVoices(language, choice.person).slice(0, 6);
  const mine = hosted.filter((each) => each.person === choice.person);
  const current = hostedVoiceFor(language, hosted)?.id ?? (device.some((each) => deviceVoiceId(each) === choice.voice) ? choice.voice : device[0] ? deviceVoiceId(device[0]) : null);
  const options = [
    ...mine.map((each) => ({ id: each.id, name: each.name, note: t(each.recommended ? 'guide.voice.best' : each.latest ? 'guide.voice.newest' : 'guide.voice.human') })),
    ...device.map((each) => ({ id: deviceVoiceId(each), name: shortName(each.name ?? each.lang), note: t('guide.voice.device') })),
  ];
  const hear = () => {
    unlockSound();
    voice.speak(SAMPLE, t('guide.sample', { name: t(`guide.${getChoice().person}`) }));
  };
  return (
    <Popover onOpenChange={(open) => !open && voice.speaking === SAMPLE && voice.stop()}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className={cn('h-11 w-11 shrink-0', className)} aria-label={t('guide.settings')}>
          <Settings2 className="h-5 w-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="z-[60] max-h-[70dvh] w-80 space-y-4 overflow-y-auto overflow-x-hidden p-4">
        <fieldset className="min-w-0">
          <legend className="text-copy-15 font-semibold">{t('guide.who')}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {PEOPLE.map((person) => (
              <button
                key={person}
                type="button"
                aria-pressed={choice.person === person}
                onClick={() => {
                  if (choice.person === person) return;
                  setChoice({ person, voice: null });
                  hear();
                }}
                className={cn('flex flex-col items-center gap-2 rounded-2xl border-2 p-3 text-copy-15 font-semibold', choice.person === person ? 'border-primary bg-accent text-accent-foreground' : 'border-border hover:bg-accent')}
              >
                <GuidePerson person={person} className="w-16" />
                {t(`guide.${person}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="min-w-0">
          <legend className="text-copy-15 font-semibold">{t('guide.voice')}</legend>
          {options.length === 0 ? <p className="mt-1 text-copy-14 text-muted-foreground">{t('guide.voice.none')}</p> : null}
          <div className="mt-2 grid gap-1.5">
            {options.map((option) => (
              <label key={option.id} className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-1.5 text-copy-15', current === option.id ? 'border-primary bg-accent text-accent-foreground' : 'border-border hover:bg-accent')}>
                <input
                  type="radio"
                  name="guide-voice"
                  className="h-4 w-4 accent-primary"
                  checked={current === option.id}
                  onChange={() => {
                    setChoice({ voice: option.id });
                    hear();
                  }}
                />
                <span className="min-w-0 flex-1 truncate font-semibold">{option.name}</span>
                <span className="shrink-0 text-label-13">{option.note}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-11 items-center gap-3 text-copy-15">
          <input type="checkbox" className="h-5 w-5 accent-primary" checked={choice.slow} onChange={(event) => setChoice({ slow: event.target.checked })} />
          {t('guide.slow')}
        </label>
        {voice.supported ? (
          <Button type="button" variant="outline" className="min-h-11 w-full gap-2" onClick={() => (voice.speaking === SAMPLE ? voice.stop() : hear())}>
            {voice.speaking === SAMPLE ? <Square aria-hidden /> : <Play aria-hidden />}
            {t(voice.speaking === SAMPLE ? 'assist.stopVoice' : 'guide.hear')}
          </Button>
        ) : null}
        <p className="text-label-13 text-muted-foreground">{t('guide.voice.note')}</p>
      </PopoverContent>
    </Popover>
  );
}
