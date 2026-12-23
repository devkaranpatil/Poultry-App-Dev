import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeGuide } from '@/components/guide/HomeGuide';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import { getSound, mouthNow, piecesOf, setChoice, setSound, speak, speakingId, startTalking, stopSpeaking, voiceToken } from '@/lib/guideVoice';
import { loadStartAnswers } from '@/lib/startAnswers';
import Start from '@/pages/Start';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);

type Said = { onboundary?: (e: { name: string; charIndex: number }) => void; text: string; voice: { name: string }; onend?: () => void; onstart?: () => void; onerror?: (e: { error: string }) => void };
/** A device that finishes each sentence only when told to. */
const spoken: Said[] = [];
const engine = {
  getVoices: () => [
    { name: 'Microsoft Ravi - English (India)', voiceURI: 'ravi', lang: 'en-IN', localService: true },
    { name: 'Microsoft Heera - English (India)', voiceURI: 'heera', lang: 'en-IN', localService: true },
    { name: 'Microsoft Neerja Online (Natural) - English (India)', voiceURI: 'neerja', lang: 'en-IN', localService: false },
  ],
  speak: (u: Said) => void spoken.push(u),
  cancel: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};

class FakeRecognition {
  static now: FakeRecognition | null = null;
  static starts = 0;
  onresult: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  onerror = null;
  start() {
    FakeRecognition.now = this;
    FakeRecognition.starts += 1;
  }
  stop() {
    this.onend?.();
  }
  abort() {
    this.onend?.();
  }
  hear(text: string) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
    this.onend?.();
  }
}
const hear = (text: string) => act(() => FakeRecognition.now!.hear(text));
const finishTalking = () => act(() => spoken[spoken.length - 1].onend?.());

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  spoken.length = 0;
  FakeRecognition.starts = 0;
  vi.stubGlobal('speechSynthesis', engine);
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
});
afterEach(() => {
  stopSpeaking();
  vi.unstubAllGlobals();
});

function show(page: JSX.Element, path = '/start') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider>
          <AuthProvider>
            <Routes>
              <Route path="/start" element={page} />
              <Route path="/start/result" element={<p>result page</p>} />
            </Routes>
          </AuthProvider>
        </I18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}
const line = () => screen.getByTestId('guide-line').textContent;

describe('the guide in the setup questions', () => {
  it('talks from the start in the most natural voice, and can be turned off for good', async () => {
    show(<Start />);
    expect(await screen.findByTestId('guide-line')).toHaveTextContent('Namaste! I am Asha. Which district and state is your farm in?');
    expect(spoken.map((s) => s.text).join(' ')).toBe(line());
    // The most natural woman's voice there is, for Asha.
    expect(spoken[0].voice.name).toContain('Neerja');
    fireEvent.click(screen.getByRole('button', { name: 'Turn the voice off' }));
    expect(engine.cancel).toHaveBeenCalled();
    expect(getSound()).toBe(false);
    cleanup();
    spoken.length = 0;
    show(<Start />);
    await screen.findByTestId('guide-line');
    expect(spoken).toHaveLength(0);
  });

  it('starts talking at the first tap when the browser had refused sound', async () => {
    show(<Start />);
    await screen.findByTestId('guide-line');
    act(() => spoken[0].onerror?.({ error: 'not-allowed' }));
    expect(screen.getByRole('button', { name: 'Talk to me' })).toBeInTheDocument();
    spoken.length = 0;
    fireEvent.click(document.body);
    await waitFor(() => expect(spoken.map((s) => s.text).join(' ')).toBe(line()));
    expect(screen.queryByRole('button', { name: 'Talk to me' })).toBeNull();
  });

  it('can be done from start to end by talking: one tap on the microphone, then only answers', async () => {
    show(<Start />);
    fireEvent.click(await screen.findByRole('button', { name: 'Speak' }));
    hear('Maharashtra');
    expect(line()).toBe('Maharashtra. Good. And which district?');
    expect(FakeRecognition.starts).toBe(1);
    // The microphone waits until the question has been asked.
    finishTalking();
    expect(FakeRecognition.starts).toBe(2);
    hear('Nashik');
    expect(line()).toBe('Nashik. Good. Will you sell eggs, meat, or desi birds?');
    finishTalking();
    hear('eggs');
    expect(line()).toBe('Eggs. Good. Will the hens live in cages, or on the floor?');
    finishTalking();
    hear('in cages');
    expect(line()).toMatch(/^In cages\. Good\. How many birds/);
    finishTalking();
    hear('5000 birds and 10 lakh');
    expect(line()).toBe('5,000 birds, ₹10 lakh to invest. Good. Will you take a loan from a bank? Yes, no, or not sure.');
    finishTalking();
    hear('the weather is nice');
    expect(line()).toMatch(/^Sorry, I did not catch that\. Will you take a loan/);
    finishTalking();
    hear('no');
    expect(line()).toMatch(/^Without a loan\. Good\. How much land/);
    finishTalking();
    hear('two acres');
    expect(await screen.findByText('result page')).toBeInTheDocument();
    expect(loadStartAnswers()).toMatchObject({ goal: 'eggs', layerHousing: 'cage', birds: '5000', budget: '1000000', loan: 'no', state: 'Maharashtra', district: 'Nashik', landAcres: '2' });
  });

  it('takes typed answers, and keeps the question when a number cannot be right', async () => {
    setSound(false);
    show(<Start />);
    const type = (text: string) => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Or type your answer' }), { target: { value: text } });
      fireEvent.click(screen.getByRole('button', { name: 'Send answer' }));
    };
    await screen.findByTestId('guide-line');
    type('Pune');
    type('meat');
    type('900000000 birds');
    expect(line()).toMatch(/^That number is too big or too small/);
    expect(screen.getByRole('heading', { name: 'How many birds are you thinking of?' })).toBeInTheDocument();
    type('go back');
    expect(screen.getByRole('heading', { name: 'Will you sell eggs, meat, or desi birds?' })).toBeInTheDocument();
    expect(spoken).toHaveLength(0);
    // A typed answer does not open the microphone.
    expect(FakeRecognition.starts).toBe(0);
  });

  it('changes who guides, and speaks in that person’s voice', async () => {
    setSound(true);
    show(<Start />);
    fireEvent.click(await screen.findByRole('button', { name: 'Guide and voice' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ravi' }));
    expect(line()).toMatch(/^Namaste! I am Ravi\./);
    expect(spoken[spoken.length - 1].voice.name).toContain('Ravi');
    expect(JSON.parse(window.localStorage.getItem('farm.guide.voice.v1')!)).toMatchObject({ person: 'ravi' });
  });
});

describe('the guide on pages without a farm', () => {
  const open = async () => {
    show(<HomeGuide />);
    return screen.findByTestId('voice-bar');
  };
  const type = (bar: HTMLElement, text: string) => {
    if (!within(bar).queryByRole('textbox')) fireEvent.click(within(bar).getByRole('button', { name: 'Talk to Asha' }));
    fireEvent.change(within(bar).getByRole('textbox'), { target: { value: text } });
    fireEvent.click(within(bar).getByRole('button', { name: 'Send' }));
  };

  it('is a voice with a sound bar and one line, not a chat', async () => {
    const bar = await open();
    expect(within(bar).getByTestId('sound-wave')).toHaveAttribute('data-state', 'idle');
    // Small until it is pointed at; it goes again when the pointer leaves.
    expect(within(bar).queryByTestId('guide-window')).toBeNull();
    fireEvent.pointerEnter(bar, { pointerType: 'mouse' });
    expect(within(bar).getByTestId('guide-line')).toHaveTextContent(/I am Asha/);
    fireEvent.pointerLeave(bar, { pointerType: 'mouse' });
    await waitFor(() => expect(within(bar).queryByTestId('guide-window')).toBeNull());
    type(bar, 'What is a broiler?');
    await waitFor(() => expect(within(bar).getByTestId('guide-line')).toHaveTextContent(/I cannot answer questions right now/));
    // Only the latest line: the first one and the question are gone.
    const window = within(bar).getByTestId('guide-window');
    expect(window).not.toHaveTextContent(/I am Asha/);
    expect(window).not.toHaveTextContent(/What is a broiler\?/);
    fireEvent.pointerDown(window);
    fireEvent.pointerDown(document.body);
    expect(within(bar).queryByTestId('guide-window')).toBeNull();
    fireEvent.click(within(bar).getByRole('button', { name: 'Talk to Asha' }));
    fireEvent.keyDown(within(bar).getByTestId('guide-window'), { key: 'Escape' });
    expect(within(bar).queryByTestId('guide-window')).toBeNull();
  });

  it('listens again after answering a spoken question, with the sound bar showing it', async () => {
    setSound(true);
    const bar = await open();
    fireEvent.click(within(bar).getByRole('button', { name: 'Speak' }));
    expect(within(bar).getByTestId('sound-wave')).toHaveAttribute('data-state', 'listening');
    hear('What is a broiler?');
    await waitFor(() => expect(within(bar).getByTestId('sound-wave')).toHaveAttribute('data-state', 'speaking'));
    expect(FakeRecognition.starts).toBe(1);
    finishTalking();
    await waitFor(() => expect(FakeRecognition.starts).toBe(2));
  });
});

describe('words that light up', () => {
  const marks = () => [...document.querySelectorAll('[data-said]')].map((word) => `${word.textContent}:${word.getAttribute('data-said')}`);
  it('follows the voice through the question, and lets go when it ends', async () => {
    setSound(true);
    show(<Start />);
    await waitFor(() => expect(spoken.length).toBeGreaterThan(1));
    const at = spoken.findIndex((each) => each.text.startsWith('Which district'));
    act(() => spoken[at].onstart?.());
    act(() => spoken[at].onboundary?.({ name: 'word', charIndex: 'Which district and '.length }));
    expect(marks()).toEqual(expect.arrayContaining(['district:past', 'state:now', 'farm:next']));
    // The hello before it has been said.
    expect(marks()[0]).toBe('Namaste!:past');
    finishTalking();
    expect(marks()).toEqual([]);
  });
});

describe('the voice', () => {
  it('is turned on by "Plan it with me", but not against the farmer’s own choice', () => {
    startTalking();
    expect(getSound()).toBe(true);
    setSound(false);
    startTalking();
    expect(getSound()).toBe(false);
  });

  it('starts with a short piece and keeps every word', () => {
    const text = 'Hello. It costs ₹2.8 lakh less. Each year: a profit.\nThen more.';
    expect(piecesOf(text)[0]).toBe('Hello.');
    expect(piecesOf(text).join(' ')).toBe(text.replace('\n', ' '));
    expect(piecesOf('word '.repeat(400)).every((piece) => piece.length <= 500)).toBe(true);
  });

  describe('from the server', () => {
    const asked: Array<Record<string, unknown>> = [];
    let failing = false;
    beforeEach(() => {
      asked.length = 0;
      failing = false;
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes('/api/voice/speak')) {
          asked.push(JSON.parse(String(init?.body)));
          return failing ? new Response('{}', { status: 503 }) : new Response(new Uint8Array([1]), { status: 200 });
        }
        return new Response(JSON.stringify({ success: true, enabled: true, voices: [{ id: 'ishita', name: 'Ishita', person: 'asha', recommended: true }, { id: 'ratan', name: 'Ratan', person: 'ravi' }] }));
      }));
      vi.stubGlobal('AudioContext', class {
        state = 'running';
        destination = {};
        resume = async () => {};
        decodeAudioData = async () => ({});
        createAnalyser = () => ({ connect() {}, fftSize: 0, getByteTimeDomainData: (a: Uint8Array) => a.fill(200), getByteFrequencyData: (a: Uint8Array) => a.fill(90) });
        createBufferSource = () => {
          const source = { buffer: null, onended: null as null | (() => void), connect() {}, start: () => void setTimeout(() => source.onended?.(), 150), stop() {} };
          return source;
        };
      });
      voiceToken.set('token');
    });

    it('is used for a signed-in farmer, in the chosen person’s voice, and moves the mouth', async () => {
      setChoice({ person: 'ravi', voice: null });
      const done = speak('x', 'Hello there. How many birds?', 'en');
      await waitFor(() => expect(mouthNow(0)).toBe('open'));
      expect(await done).toBe(true);
      expect(asked.map((a) => a.text)).toEqual(['Hello there.', 'How many birds?']);
      expect(asked[0]).toMatchObject({ voice: 'ratan', language: 'en' });
      expect(spoken).toHaveLength(0);
      expect(mouthNow(0)).toBe('rest');
      expect(speakingId.get()).toBeNull();
    });

    it('hands over to the device’s voice when the server cannot speak', async () => {
      failing = true;
      void speak('x', 'A line not heard before.', 'en');
      await waitFor(() => expect(spoken.map((s) => s.text)).toEqual(['A line not heard before.']));
    });

    it('says nothing more once stopped', async () => {
      const done = speak('x', 'One more line. And another.', 'en');
      stopSpeaking();
      expect(await done).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(spoken).toHaveLength(0);
      expect(speakingId.get()).toBeNull();
    });
  });
});
