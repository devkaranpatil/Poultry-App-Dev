import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetHearing, speechLang, useSpeechInput } from '@/hooks/useSpeechInput';
import * as recorder from '@/lib/recorder';
import * as service from '@/services/voice.service';

type Listener = ((event: unknown) => void) | null;

/** A stand-in for the browser's SpeechRecognition. */
class FakeRecognition {
  static last: FakeRecognition | null = null;
  lang = '';
  interimResults = false;
  continuous = true;
  onresult: Listener = null;
  onerror: Listener = null;
  onend: Listener = null;
  start = vi.fn();
  stop = vi.fn(() => this.onend?.({}));
  abort = vi.fn();
  constructor() {
    FakeRecognition.last = this;
  }
  say(parts: Array<[string, boolean]>) {
    const results = parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }));
    this.onresult?.({ resultIndex: 0, results });
  }
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  FakeRecognition.last = null;
});

describe('speechLang', () => {
  it('uses the Indian variant of the app language', () => {
    expect(speechLang('en')).toBe('en-IN');
    expect(speechLang('hi')).toBe('hi-IN');
    expect(speechLang('mr')).toBe('mr-IN');
  });
});

describe('useSpeechInput', () => {
  it('is unsupported where the browser has no speech recognition', () => {
    const { result } = renderHook(() => useSpeechInput({ locale: 'en', onText: vi.fn() }));
    expect(result.current.supported).toBe(false);
  });

  it('adds what was said after the text already typed, in the app language', () => {
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition;
    const onText = vi.fn();
    const { result } = renderHook(() => useSpeechInput({ locale: 'hi', onText }));
    expect(result.current.supported).toBe(true);

    act(() => result.current.start('Shed cost'));
    const recognition = FakeRecognition.last!;
    expect(recognition.lang).toBe('hi-IN');
    expect(recognition.start).toHaveBeenCalled();
    expect(result.current.listening).toBe(true);

    act(() => recognition.say([['for 1000', false]]));
    expect(onText).toHaveBeenLastCalledWith('Shed cost for 1000');
    act(() => recognition.say([['for 1000 birds', true]]));
    expect(onText).toHaveBeenLastCalledWith('Shed cost for 1000 birds');

    act(() => result.current.stop());
    expect(result.current.listening).toBe(false);
  });

  it('reports a blocked microphone', () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    const { result } = renderHook(() => useSpeechInput({ locale: 'en', onText: vi.fn() }));
    act(() => result.current.start(''));
    act(() => {
      FakeRecognition.last!.onerror?.({ error: 'not-allowed' });
      FakeRecognition.last!.onend?.({});
    });
    expect(result.current.error).toBe('denied');
    expect(result.current.listening).toBe(false);
  });
});

describe('useSpeechInput with the server listening', () => {
  let finish: (pcm: Int16Array | null) => void;
  let fail: (error: unknown) => void;
  const recording = { stop: vi.fn(), cancel: vi.fn() };
  const spoken = new Int16Array([1, 2, 3]);

  beforeEach(() => {
    forgetHearing();
    vi.spyOn(recorder, 'canRecord').mockReturnValue(true);
    vi.spyOn(service, 'fetchHears').mockResolvedValue(true);
    vi.spyOn(recorder, 'record').mockImplementation(() => ({
      ...recording,
      done: new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
      }),
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    forgetHearing();
  });

  async function ready() {
    const onText = vi.fn();
    const onDone = vi.fn();
    const hook = renderHook(() => useSpeechInput({ locale: 'mr', onText, onDone }));
    await waitFor(() => expect(hook.result.current.onServer).toBe(true));
    return { ...hook, onText, onDone };
  }

  it('shows the microphone in a browser without speech recognition, and hands over what was heard', async () => {
    const transcribe = vi.spyOn(service, 'transcribe').mockResolvedValue('पाच हजार');
    const { result, onText, onDone } = await ready();
    expect(result.current.supported).toBe(true);
    act(() => result.current.start('मला'));
    expect(result.current.listening).toBe(true);
    await act(async () => finish(spoken));
    expect(transcribe).toHaveBeenCalledWith(spoken, 'mr', expect.any(AbortSignal), null);
    expect(onText).toHaveBeenLastCalledWith('मला पाच हजार');
    expect(onDone).toHaveBeenCalledWith('पाच हजार');
    expect(result.current).toMatchObject({ listening: false, writing: false, error: null });
  });

  it('says it is writing while the words are on their way, and drops them when cancelled', async () => {
    let answer = (_: string) => {};
    vi.spyOn(service, 'transcribe').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, onDone } = await ready();
    act(() => result.current.start(''));
    await act(async () => finish(spoken));
    expect(result.current).toMatchObject({ listening: false, writing: true });
    act(() => result.current.cancel());
    expect(result.current.writing).toBe(false);
    await act(async () => answer('late'));
    expect(onDone).not.toHaveBeenCalled();
  });

  it('tells silence, a blocked microphone and a failure apart', async () => {
    vi.spyOn(service, 'transcribe').mockResolvedValue('');
    const { result, onDone } = await ready();
    act(() => result.current.start(''));
    await act(async () => finish(null));
    expect(result.current.error).toBe('no-speech');
    act(() => result.current.start(''));
    expect(result.current.error).toBeNull();
    await act(async () => finish(spoken));
    expect(result.current.error).toBe('no-speech');
    act(() => result.current.start(''));
    await act(async () => fail(new DOMException('no', 'NotAllowedError')));
    expect(result.current.error).toBe('denied');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('uses the browser’s own recognition after the server failed', async () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    vi.spyOn(service, 'transcribe').mockRejectedValue(new Error('503'));
    const { result } = await ready();
    act(() => result.current.start(''));
    expect(FakeRecognition.last).toBeNull();
    await act(async () => finish(spoken));
    expect(result.current.error).toBe('failed');
    act(() => result.current.start(''));
    expect(FakeRecognition.last!.start).toHaveBeenCalled();
  });
});
