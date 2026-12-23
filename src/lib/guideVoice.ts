import type { Locale } from '@/i18n/messages';
import { createShared } from '@/lib/sharedState';
import { fetchSpeech, fetchVoices, type GuidePersonId, type HostedVoice } from '@/services/voice.service';

/**
 * The guide's one voice for the whole app. It speaks with a hosted voice when the server has one and the farmer is
 * signed in, and with the device's own voice otherwise, so there is always a way to be heard that costs nothing.
 */

const SOUND_KEY = 'farm.assistant.voice';
const CHOICE_KEY = 'farm.guide.voice.v1';
const DEVICE = 'device:';

export interface VoiceChoice {
  person: GuidePersonId;
  /** A hosted voice's id, or "device:<voice>"; null lets the app choose the best there is. */
  voice: string | null;
  slow: boolean;
}

const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice lasts for this visit.
  }
};

function readChoice(): VoiceChoice {
  const usual: VoiceChoice = { person: 'asha', voice: null, slow: false };
  try {
    const saved = JSON.parse(read(CHOICE_KEY) ?? 'null') as Partial<VoiceChoice> | null;
    if (!saved || typeof saved !== 'object') return usual;
    return { person: saved.person === 'ravi' ? 'ravi' : 'asha', voice: typeof saved.voice === 'string' ? saved.voice : null, slow: saved.slow === true };
  } catch {
    return usual;
  }
}

export const voiceChoice = createShared<VoiceChoice | null>(null);
/** Whether replies are read out by themselves. Null until the farmer has chosen, which counts as off. */
export const voiceSound = createShared<boolean | null>(null);
/** What is being read, or fetched to be read. */
export const speakingId = createShared<string | null>(null);
/** The last thing read to its end, new each time; not set when it was stopped. */
export const readToEnd = createShared<{ id: string } | null>(null);
/** The browser refused sound because nothing has been tapped on this page yet. */
export const soundBlocked = createShared(false);
/** What is being heard: the whole line, and how many of its letters have been reached, so its words can light up. */
export const spokenNow = createShared<{ line: string; at: number } | null>(null);
const hosted = createShared<{ locale: Locale; voices: HostedVoice[] } | null>(null);
export const useHostedVoices = (locale: Locale) => {
  const now = hosted.use();
  return now?.locale === locale ? now.voices : [];
};

export const getChoice = () => voiceChoice.get() ?? readChoice();
export function setChoice(patch: Partial<VoiceChoice>) {
  const next = { ...getChoice(), ...patch };
  voiceChoice.set(next);
  write(CHOICE_KEY, JSON.stringify(next));
}
/** The first tap on "Plan it with me" turns the voice on, unless the farmer has turned it off before. */
export function startTalking() {
  unlockSound();
  if (voiceSound.get() === null && read(SOUND_KEY) === null) setSound(true);
}
export const getSound = () => voiceSound.get() ?? read(SOUND_KEY) === 'on';
export function setSound(on: boolean) {
  voiceSound.set(on);
  write(SOUND_KEY, on ? 'on' : 'off');
  if (!on) stopSpeaking();
}

/** The signed-in farmer's token (set by AuthContext); hosted voices are only for them. */
export const voiceToken = createShared<string | null>(null);
let asked: { locale: Locale; answer: Promise<void> } | null = null;
export function loadHostedVoices(locale: Locale): Promise<void> {
  if (asked?.locale === locale) return asked.answer;
  const answer = fetchVoices(locale).then((voices) => {
    if (asked?.answer !== answer) return;
    if (voices) hosted.set({ locale, voices });
    // Out of reach: ask again next time.
    else asked = null;
  });
  asked = { locale, answer };
  return answer;
}

/* ------------------------------ device voices ------------------------------ */

export const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

// The usual Indian voices of Windows, Edge, Android and Apple, by who they sound like. Others are left unsorted.
const SOUNDS_LIKE: Record<GuidePersonId, RegExp> = {
  asha: /neerja|heera|swara|kalpana|ananya|kavya|aarohi|veena|lekha|isha|sangeeta|female/i,
  ravi: /prabhat|ravi|hemant|madhur|manohar|aarav|kunal|rehaan|rishi|\bmale/i,
};

/** The device's voices for a language, the most natural first. */
export function deviceVoices(locale: Locale, person?: GuidePersonId): SpeechSynthesisVoice[] {
  const other: GuidePersonId = person === 'ravi' ? 'asha' : 'ravi';
  const score = (voice: SpeechSynthesisVoice) => {
    const name = voice.name ?? '';
    return (
      (/in$/i.test(voice.lang) ? 8 : 0) +
      // "Natural" and "Google" voices sound far more human than the ones that come with Windows.
      (/natural|neural|enhanced|premium/i.test(name) ? 4 : /google/i.test(name) ? 2 : 0) +
      (person && SOUNDS_LIKE[person].test(name) ? 3 : person && SOUNDS_LIKE[other].test(name) ? -3 : 0) +
      (voice.localService ? 1 : 0)
    );
  };
  return (synth()?.getVoices() ?? [])
    .filter((voice) => voice.lang.replace('_', '-').toLowerCase().startsWith(locale))
    .sort((a, b) => score(b) - score(a));
}

const voiceKey = (voice: SpeechSynthesisVoice) => `${DEVICE}${voice.voiceURI || voice.name}`;
export const deviceVoiceId = voiceKey;

function deviceVoiceFor(locale: Locale): SpeechSynthesisVoice | null {
  const { person, voice } = getChoice();
  const all = deviceVoices(locale, person);
  return all.find((each) => voiceKey(each) === voice) ?? all[0] ?? null;
}

/** The hosted voice to use now, or null for the device's. */
export function hostedVoiceFor(locale: Locale, voices = hosted.get()?.locale === locale ? hosted.get()!.voices : []): HostedVoice | null {
  const { person, voice } = getChoice();
  if (voice?.startsWith(DEVICE)) return null;
  return voices.find((each) => each.id === voice && each.person === person) ?? voices.find((each) => each.person === person) ?? voices[0] ?? null;
}

export const canSpeak = (locale: Locale) => (voiceToken.get() !== null && hostedVoiceFor(locale) !== null) || deviceVoiceFor(locale) !== null;

/* -------------------------------- speaking --------------------------------- */

export function sentencesOf(text: string): string[] {
  return text.match(/[^.!?।\n]+(?:\.(?=\d)[^.!?।\n]+)*[.!?।]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
}

/** Sentences joined into pieces to fetch: the first is short, so the guide starts talking soon. */
export function piecesOf(text: string, longest = 260): string[] {
  const pieces: string[] = [];
  for (const sentence of sentencesOf(text)) {
    const words = sentence.length <= 500 ? [sentence] : (sentence.match(/[\s\S]{1,500}(?:\s|$)|[\s\S]{1,500}/g) ?? []);
    for (const part of words) {
      const last = pieces.length - 1;
      if (last > 0 && pieces[last].length + part.length < longest) pieces[last] += ` ${part.trim()}`;
      else pieces.push(part.trim());
    }
  }
  return pieces;
}

let run = 0;
let finish: ((done: boolean) => void) | null = null;
let context: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let playing: AudioBufferSourceNode | null = null;
let deviceTalking = false;
let pacer: number | undefined;
const heard = new Map<string, Promise<AudioBuffer>>();

function audio(): AudioContext | null {
  if (context) return context;
  const Klass = typeof window === 'undefined' ? undefined : window.AudioContext;
  if (!Klass) return null;
  context = new Klass();
  analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.connect(context.destination);
  return context;
}

/** Called from a tap, so the browser lets the guide speak on the screens after it. */
export function unlockSound() {
  soundBlocked.set(false);
  void audio()?.resume().catch(() => {});
}

/** Moves through a stretch of the line at the pace of the voice, for voices that do not say where they are. */
function follow(line: string, from: number, length: number, ms: number) {
  window.clearInterval(pacer);
  const began = performance.now();
  const step = () => spokenNow.set({ line, at: from + Math.floor(length * Math.min(0.999, (performance.now() - began) / ms)) });
  step();
  pacer = window.setInterval(step, 90);
}

function quiet() {
  window.clearInterval(pacer);
  spokenNow.set(null);
}

export function stopSpeaking() {
  run += 1;
  synth()?.cancel();
  deviceTalking = false;
  try {
    playing?.stop();
  } catch {
    // It had already ended.
  }
  playing = null;
  speakingId.set(null);
  quiet();
  finish?.(false);
  finish = null;
}

function end(mine: number, done: boolean) {
  if (mine !== run) return;
  deviceTalking = false;
  playing = null;
  const id = speakingId.get();
  speakingId.set(null);
  quiet();
  if (done && id) readToEnd.set({ id });
  const tell = finish;
  finish = null;
  tell?.(done);
}

function speakWithDevice(text: string, locale: Locale, mine: number, line = text, start = 0) {
  const engine = synth();
  const voice = deviceVoiceFor(locale);
  const sentences = sentencesOf(text);
  if (!engine || !voice || sentences.length === 0) return end(mine, false);
  // Chrome stops a long reading after about 15 seconds, so it is read a sentence at a time.
  let reached = start;
  sentences.forEach((sentence, index) => {
    const from = Math.max(0, line.indexOf(sentence, reached));
    reached = from + sentence.length;
    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = getChoice().slow ? 0.8 : 0.97;
    utterance.onstart = () => {
      if (mine !== run) return;
      deviceTalking = true;
      // About 14 letters a second, until the voice itself says which word it is at.
      follow(line, from, sentence.length, (sentence.length * 70) / utterance.rate);
    };
    utterance.onboundary = (event) => {
      if (mine !== run || event.name !== 'word') return;
      window.clearInterval(pacer);
      spokenNow.set({ line, at: from + event.charIndex });
    };
    utterance.onerror = (event) => {
      if (mine !== run) return;
      if (event.error === 'not-allowed') soundBlocked.set(true);
      end(mine, false);
    };
    if (index === sentences.length - 1) utterance.onend = () => end(mine, true);
    engine.speak(utterance);
  });
}

function fetchPiece(text: string, voice: HostedVoice, locale: Locale): Promise<AudioBuffer> {
  const { slow } = getChoice();
  const key = JSON.stringify([voice.id, locale, slow, text]);
  const known = heard.get(key);
  if (known) return known;
  const made = fetchSpeech(voiceToken.get()!, { text, language: locale, voice: voice.id, slow }).then((bytes) => audio()!.decodeAudioData(bytes));
  heard.set(key, made);
  made.catch(() => heard.delete(key));
  if (heard.size > 40) heard.delete(heard.keys().next().value!);
  return made;
}

async function speakHosted(text: string, voice: HostedVoice, locale: Locale, mine: number) {
  const ctx = audio();
  if (!ctx) return speakWithDevice(text, locale, mine);
  const running = () => ctx.state === 'running';
  if (!running()) {
    // Without a tap on the page, resume() never settles.
    await Promise.race([ctx.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 300))]);
    if (mine !== run) return;
    if (!running()) {
      soundBlocked.set(true);
      return end(mine, false);
    }
  }
  const pieces = piecesOf(text);
  const get = (index: number) => (index < pieces.length ? fetchPiece(pieces[index], voice, locale).catch(() => null) : null);
  let next = get(0);
  let reached = 0;
  for (let index = 0; index < pieces.length; index += 1) {
    const buffer = await next;
    if (mine !== run) return;
    // The service failed part way: the device reads the rest.
    if (!buffer) return speakWithDevice(pieces.slice(index).join('\n'), locale, mine, text, reached);
    next = get(index + 1);
    await new Promise<void>((resolve) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser!);
      source.onended = () => resolve();
      playing = source;
      const from = Math.max(reached, text.indexOf(sentencesOf(pieces[index])[0] ?? pieces[index], reached));
      reached = from + pieces[index].length;
      follow(text, from, pieces[index].length, (buffer.duration || 1) * 1000);
      source.start();
    });
    if (mine !== run) return;
  }
  end(mine, true);
}

/** Reads `text`. Resolves true when it was read to the end, false when it was stopped or could not be heard. */
export function speak(id: string, text: string, locale: Locale): Promise<boolean> {
  stopSpeaking();
  const signedIn = voiceToken.get() !== null;
  if (!text.trim() || (!signedIn && !canSpeak(locale))) return Promise.resolve(false);
  const mine = run;
  const done = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  speakingId.set(id);
  const start = () => {
    if (mine !== run) return;
    const voice = signedIn ? hostedVoiceFor(locale) : null;
    if (voice) void speakHosted(text, voice, locale, mine);
    else speakWithDevice(text, locale, mine);
  };
  // The first line of a visit waits a moment to learn which voices there are, so it is not said in another voice.
  if (signedIn && hosted.get()?.locale !== locale) void Promise.race([loadHostedVoices(locale), new Promise((resolve) => setTimeout(resolve, 1500))]).then(start);
  else start();
  return done;
}

/* ---------------------------------- mouth ---------------------------------- */

export type Mouth = 'rest' | 'small' | 'open' | 'round';
const wave = new Uint8Array(512);
const bands = new Uint8Array(256);

function loudness(from: AnalyserNode): number {
  from.getByteTimeDomainData(wave);
  let sum = 0;
  for (const sample of wave) sum += ((sample - 128) / 128) ** 2;
  return Math.sqrt(sum / wave.length);
}

/** How loud the guide is at this moment, 0 to 1. The device's voice cannot be measured, so it keeps the pace of speech. */
export function voiceLevel(now: number): number {
  if (playing && analyser) return Math.min(1, loudness(analyser) * 5);
  return deviceTalking ? 0.35 + 0.35 * Math.abs(Math.sin(now / 130)) * Math.abs(Math.sin(now / 410)) : 0;
}

/** The voice spread over `count` bars, each 0 to 1. The device's voice is drawn at the pace of speech. */
export function voiceBands(count: number, now: number): number[] {
  if (playing && analyser) {
    analyser.getByteFrequencyData(bands);
    // Speech sits in the lower third; the strongest part is drawn in the middle.
    return Array.from({ length: count }, (_, at) => {
      const from = 2 + Math.floor((Math.abs(at - (count - 1) / 2) / (count / 2)) * 70);
      return Math.min(1, ((bands[from] + bands[from + 1]) / 510) * 1.15);
    });
  }
  const level = voiceLevel(now);
  return Array.from({ length: count }, (_, at) => level * (1.25 - Math.abs(at - (count - 1) / 2) / (count * 0.6)) * (0.45 + 0.55 * Math.abs(Math.sin(now / 95 + at * 1.7) * Math.cos(now / 170 + at * 0.6))) * 1.3);
}

/** The shape of the mouth for the sound being heard at this moment. */
export function mouthNow(now: number): Mouth {
  if (playing && analyser) {
    const loud = loudness(analyser);
    if (loud < 0.015) return 'rest';
    if (loud < 0.05) return 'small';
    // "Oo" and "oh" keep their strength low down; "aa" and "ee" spread it higher.
    analyser.getByteFrequencyData(bands);
    const strength = (from: number, to: number) => bands.subarray(from, to).reduce((a, b) => a + b, 0) / (to - from);
    return strength(3, 12) > strength(14, 40) * 1.9 ? 'round' : 'open';
  }
  // The device's voice cannot be listened to, so the mouth keeps the pace of speech.
  if (deviceTalking) return (['small', 'open', 'small', 'round', 'rest', 'open', 'small'] as const)[Math.floor(Math.abs(Math.sin(Math.floor(now / 110) * 12.9898)) * 997) % 7];
  return 'rest';
}
