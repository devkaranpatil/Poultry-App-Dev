import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/messages';

/**
 * Voice questions: the browser's own speech recognition (Chrome and Edge on Android and desktop; Safari) in the app
 * language. What is heard is put in the question box for the person to check and edit; nothing is sent by itself.
 * Where the browser has no speech recognition, `supported` is false and the mic is not shown.
 */

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionClass = new () => Recognition;

export type SpeechError = 'denied' | 'no-speech' | 'failed';

export function speechLang(locale: Locale): string {
  return `${locale}-IN`;
}

function recognitionClass(): RecognitionClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** `onDone` gets everything heard once the farmer stops talking; it is not called when nothing was. */
export function useSpeechInput({ locale, onText, onDone }: { locale: Locale; onText: (text: string) => void; onDone?: (text: string) => void }) {
  const [supported] = useState(() => recognitionClass() !== null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const start = useCallback(
    (typedSoFar: string) => {
      const Klass = recognitionClass();
      if (!Klass) return;
      recognitionRef.current?.abort();
      const recognition = new Klass();
      recognition.lang = speechLang(locale);
      recognition.interimResults = true;
      recognition.continuous = false;
      const prefix = typedSoFar.trim();
      let heard = '';
      recognition.onresult = (event) => {
        heard = '';
        for (let i = 0; i < event.results.length; i += 1) heard += event.results[i][0].transcript;
        heard = heard.trim();
        onTextRef.current(prefix && heard ? `${prefix} ${heard}` : prefix || heard);
      };
      recognition.onerror = (event) => {
        setError(event.error === 'not-allowed' || event.error === 'service-not-allowed' ? 'denied' : event.error === 'no-speech' ? 'no-speech' : 'failed');
      };
      recognition.onend = () => {
        // One that was replaced or left behind has nothing more to say.
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        setListening(false);
        if (heard) onDoneRef.current?.(heard);
      };
      recognitionRef.current = recognition;
      setError(null);
      setListening(true);
      try {
        recognition.start();
      } catch {
        setListening(false);
        setError('failed');
      }
    },
    [locale]
  );

  /** Stops without using what was heard. */
  const cancel = useCallback(() => {
    const current = recognitionRef.current;
    recognitionRef.current = null;
    current?.abort();
    setListening(false);
  }, []);

  useEffect(() => cancel, [cancel]);

  return { supported, listening, error, start, stop, cancel };
}
