import { useCallback, useEffect, useState } from 'react';
import type { Locale } from '@/i18n/messages';

/**
 * Reading aloud with the device's own voices. Not every device has a Hindi or Marathi one, so `supported` is false
 * until a voice for the app language is found, and nothing is read in the wrong voice.
 */
const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

function voiceFor(locale: Locale): SpeechSynthesisVoice | null {
  const voices = synth()?.getVoices() ?? [];
  const speaks = voices.filter((voice) => voice.lang.replace('_', '-').toLowerCase().startsWith(locale));
  const indian = (voice: SpeechSynthesisVoice) => (/in$/i.test(voice.lang) ? 2 : 0) + (voice.localService ? 1 : 0);
  return [...speaks].sort((a, b) => indian(b) - indian(a))[0] ?? null;
}

export function useSpeechOutput(locale: Locale) {
  const [supported, setSupported] = useState(() => voiceFor(locale) !== null);
  /** The id of what is being read, so its own button can stop it. */
  const [speaking, setSpeaking] = useState<string | null>(null);

  // Browsers load their voices late and say so with an event.
  useEffect(() => {
    const engine = synth();
    const look = () => setSupported(voiceFor(locale) !== null);
    look();
    engine?.addEventListener?.('voiceschanged', look);
    return () => engine?.removeEventListener?.('voiceschanged', look);
  }, [locale]);

  const stop = useCallback(() => {
    synth()?.cancel();
    setSpeaking(null);
  }, []);

  const speak = useCallback(
    (id: string, text: string) => {
      const engine = synth();
      const voice = voiceFor(locale);
      if (!engine || !voice) return;
      engine.cancel();
      // Chrome stops a long reading after about 15 seconds, so it is read a sentence at a time.
      const sentences = text.match(/[^.!?।\n]+(?:\.(?=\d)[^.!?।\n]+)*[.!?।]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
      sentences.forEach((sentence, index) => {
        const utterance = new SpeechSynthesisUtterance(sentence);
        utterance.voice = voice;
        utterance.lang = voice.lang;
        utterance.rate = 0.95;
        if (index === sentences.length - 1) utterance.onend = () => setSpeaking((now) => (now === id ? null : now));
        engine.speak(utterance);
      });
      if (sentences.length > 0) setSpeaking(id);
    },
    [locale]
  );

  useEffect(() => () => synth()?.cancel(), []);

  return { supported, speaking, speak, stop };
}

export type SpeechOutput = ReturnType<typeof useSpeechOutput>;
