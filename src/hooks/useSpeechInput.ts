import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/messages';
import { voiceToken } from '@/lib/guideVoice';
import { canRecord, record, type Recording } from '@/lib/recorder';
import { createShared } from '@/lib/sharedState';
import { fetchHears, transcribe } from '@/services/voice.service';

/**
 * What the farmer says, as text in the app language. Kukkut's own server writes it down when it can (docs/adr/0008);
 * otherwise the browser's own speech recognition does (Chrome, Edge, Safari). Where there is neither, `supported` is
 * false and the mic is not shown.
 */

const serverHears = createShared(false);
let asked = false;
/** After a failure the browser's own recognition is used for a while, where there is one. */
const REST_MS = 60_000;
const LONGEST_WAIT_MS = 25_000;
let failedAt = -Infinity;

async function askServer() {
  if (asked || !canRecord()) return;
  asked = true;
  const hears = await fetchHears();
  if (hears === null) asked = false;
  else serverHears.set(hears);
}

/** For tests: as on a new visit. */
export function forgetHearing() {
  asked = false;
  failedAt = -Infinity;
  serverHears.set(false);
}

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
  const hears = serverHears.use();
  const [inBrowser] = useState(() => recognitionClass() !== null);
  const supported = hears || inBrowser;
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  /** The recording is on its way to text. */
  const [writing, setWriting] = useState(false);
  const recognitionRef = useRef<Recognition | null>(null);
  const recordingRef = useRef<{ recording: Recording; abort: AbortController } | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => void askServer(), []);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    recordingRef.current?.recording.stop();
    setListening(false);
  }, []);

  /** Stops without using what was heard. */
  const cancel = useCallback(() => {
    const current = recognitionRef.current;
    recognitionRef.current = null;
    current?.abort();
    const recorded = recordingRef.current;
    recordingRef.current = null;
    recorded?.recording.cancel();
    recorded?.abort.abort();
    setListening(false);
    setWriting(false);
  }, []);

  const startOnServer = useCallback(
    async (prefix: string) => {
      const mine = { recording: record(), abort: new AbortController() };
      recordingRef.current = mine;
      setError(null);
      setListening(true);
      let timer: number | undefined;
      let problem: SpeechError | null = null;
      let heard = '';
      try {
        const pcm = await mine.recording.done;
        if (recordingRef.current !== mine) return;
        setListening(false);
        if (pcm?.length) {
          setWriting(true);
          timer = window.setTimeout(() => mine.abort.abort(), LONGEST_WAIT_MS);
          heard = await transcribe(pcm, locale, mine.abort.signal, voiceToken.get());
        }
        if (!heard) problem = 'no-speech';
      } catch (reason) {
        problem = (reason as Error)?.name === 'NotAllowedError' ? 'denied' : 'failed';
        if (problem === 'failed') failedAt = Date.now();
      } finally {
        window.clearTimeout(timer);
      }
      // One that was replaced or left behind has nothing more to say.
      if (recordingRef.current !== mine) return;
      recordingRef.current = null;
      setListening(false);
      setWriting(false);
      setError(problem);
      if (!heard) return;
      onTextRef.current(prefix ? `${prefix} ${heard}` : heard);
      onDoneRef.current?.(heard);
    },
    [locale]
  );

  const start = useCallback(
    (typedSoFar: string) => {
      cancel();
      const Klass = recognitionClass();
      if (serverHears.get() && !(Klass && Date.now() - failedAt < REST_MS)) {
        void startOnServer(typedSoFar.trim());
        return;
      }
      if (!Klass) return;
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
    [locale, cancel, startOnServer]
  );

  useEffect(() => cancel, [cancel]);

  return { supported, onServer: hears, listening, writing, error, start, stop, cancel };
}
