import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/messages';
import { canSpeak, loadHostedVoices, speak as say, speakingId, stopSpeaking, synth, useHostedVoices, voiceChoice, voiceToken } from '@/lib/guideVoice';

/**
 * Reading aloud in the guide's voice (src/lib/guideVoice.ts). `supported` is false until there is a voice for the app
 * language, on the server or the device, and nothing is read in the wrong one.
 */
export function useSpeechOutput(locale: Locale) {
  const token = voiceToken.use();
  const voices = useHostedVoices(locale);
  const choice = voiceChoice.use();
  const [supported, setSupported] = useState(() => canSpeak(locale));
  /** The id of what is being read, so its own button can stop it. */
  const speaking = speakingId.use();
  const started = useRef(false);

  useEffect(() => {
    if (token) void loadHostedVoices(locale);
  }, [token, locale]);

  // Browsers load their voices late and say so with an event.
  useEffect(() => {
    const engine = synth();
    const look = () => setSupported(canSpeak(locale));
    look();
    engine?.addEventListener?.('voiceschanged', look);
    return () => engine?.removeEventListener?.('voiceschanged', look);
  }, [locale, token, voices, choice]);

  const speak = useCallback(
    (id: string, text: string) => {
      started.current = true;
      void say(id, text, locale);
    },
    [locale]
  );

  useEffect(
    () => () => {
      if (started.current) stopSpeaking();
    },
    []
  );

  return { supported, speaking, speak, stop: stopSpeaking };
}

export type SpeechOutput = ReturnType<typeof useSpeechOutput>;
