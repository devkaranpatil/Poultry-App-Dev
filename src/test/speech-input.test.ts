import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { speechLang, useSpeechInput } from '@/hooks/useSpeechInput';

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
