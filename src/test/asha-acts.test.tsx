import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { normalizeFarmConfig, type CalculationResult } from '@/types/farm';
import { setSound, stopSpeaking } from '@/lib/guideVoice';
import { PUNE, calc, middle, renderFarm } from './helpers/renderFarm';
// After the helper, which mocks the service.
import * as calculationService from '@/services/calculation.service';
import * as aiService from '@/services/ai.service';

vi.mock('@/services/ai.service', async (importOriginal) => ({ ...(await importOriginal<typeof aiService>()), getAiStatus: vi.fn(), readOrderWithAi: vi.fn(), streamChat: vi.fn() }));

/** The figures of a farm: a metre of length costs ₹10,000 and brings ₹5,000 a year. */
const figuresFor = (length: number) =>
  ({ flock: { birds: Math.round(length * 75) }, returns: { annualProfit: length * 5000, paybackYears: 5 }, financedCost: length * 10000, cost: { projectCost: length * 10000 } }) as unknown as CalculationResult;
const say = vi.spyOn(calculationService, 'sayToFarm');
const box = () => within(screen.getByTestId('voice-bar'));
const line = () => box().getByTestId('guide-line').textContent;
const type = async (text: string) => {
  if (!box().queryByRole('textbox')) fireEvent.click(box().getByRole('button', { name: 'Talk to Asha' }));
  fireEvent.change(box().getByRole('textbox'), { target: { value: text } });
  await act(async () => void fireEvent.click(box().getByRole('button', { name: 'Send' })));
};
const open = async (options?: { signedIn?: boolean }) => {
  if (options?.signedIn) window.localStorage.setItem('farm.draft', JSON.stringify(PUNE));
  renderFarm('/demo', options);
  await screen.findByTestId('voice-bar');
  await waitFor(() => expect(screen.getByTestId('money-year')).toBeInTheDocument());
};
const length = () => middle.config!.length;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockImplementation(async (config) => figuresFor(config.length));
  vi.mocked(aiService.getAiStatus).mockResolvedValue({ enabled: false, model: null });
});

describe('an order to the guide', () => {
  it('is carried out at once, tells the change and then the money, and can be undone', async () => {
    await open();
    const before = length();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', by: 2 }] });
    await type('two metres longer');
    expect(length()).toBe(before + 2);
    // What was heard stays in sight, so a misheard word is noticed.
    expect(box().getByTestId('guide-heard')).toHaveTextContent('two metres longer');
    expect(line()).toContain(`Length: ${before + 2} metres, it was ${before} metres.`);
    // Not before the calculator has answered.
    expect(line()).not.toContain('Each year');
    await waitFor(() => expect(line()).toContain('It costs ₹20,000 more to start. Each year it now makes a profit of'));
    // The examples make way, so more of the shed is seen.
    expect(box().queryByRole('button', { name: 'I want 1,500 birds' })).toBeNull();
    fireEvent.click(box().getByRole('button', { name: 'Undo' }));
    expect(length()).toBe(before);
    expect(line()).toBe('Your farm is back as it was.');
    await type('do it again');
    expect(length()).toBe(before + 2);
    await type('redo');
    expect(line()).toBe('There is nothing to do again.');
  });

  it('is one step each, also when two come quickly one after the other', async () => {
    await open();
    const before = length();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', by: 1 }] });
    await type('one metre longer');
    await type('one metre longer');
    expect(length()).toBe(before + 2);
    await type('undo');
    expect(length()).toBe(before + 1);
    await type('undo');
    expect(length()).toBe(before);
    await type('undo');
    expect(line()).toBe('There is nothing to take back.');
  });

  it('keeps the change and says so when the figures cannot be worked out', async () => {
    await open();
    const before = length();
    calc.mockRejectedValue(new calculationService.RequestError('down', 500));
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', by: 2 }] });
    await type('two metres longer');
    await waitFor(() => expect(line()).toContain('I could not work out the new figures.'));
    expect(length()).toBe(before + 2);
    expect(box().getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('that changes nothing says so, and leaves nothing to undo', async () => {
    await open();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', to: length() }] });
    await type('the same length');
    expect(line()).toBe('It is like that already.');
    expect(box().queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('a question of the guide', () => {
  const height = { kind: 'ask' as const, question: { id: 'which-height', choices: [{ id: 'eavesHeight', actions: [{ action: 'eavesHeight', to: 3 }] }, { id: 'ridgeHeight', actions: [{ action: 'ridgeHeight', to: 5 }] }] } };

  it('changes nothing until it is answered, and an answer can be tapped', async () => {
    await open();
    const before = middle.config;
    say.mockResolvedValue(height);
    await type('make it higher');
    expect(line()).toBe('Which height do you mean?');
    expect(middle.config).toEqual(before);
    fireEvent.click(box().getByRole('button', { name: 'Ridge' }));
    expect(middle.config!.ridgeHeight).toBe(5);
    expect(box().queryByTestId('guide-choices')).toBeNull();
  });

  it('that is answered by a tap stops what was still being worked out', async () => {
    await open();
    let reply = (_: calculationService.SayAnswer) => {};
    say.mockResolvedValueOnce(height).mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    await type('make it higher');
    await type('hmm, the top one');
    fireEvent.click(box().getByRole('button', { name: 'Ridge' }));
    await act(async () => reply({ kind: 'do', actions: [{ action: 'eavesHeight', to: 3 }] }));
    expect(middle.config!.ridgeHeight).toBe(5);
    expect(line()).toContain('Ridge: 5 metres');
  });

  it('goes back to the server with the spoken answer, without the words on the buttons', async () => {
    await open();
    say.mockResolvedValueOnce(height).mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'ridgeHeight', to: 5 }] });
    await type('make it higher');
    await type('the ridge');
    expect(say.mock.calls[1][1].question).toMatchObject({ id: 'which-height' });
    expect(middle.config!.ridgeHeight).toBe(5);
  });

  it('is asked when a size is outside the limits, and yes takes the limit', async () => {
    await open();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', to: 5000 }] });
    await type('make it 5000 metres long');
    expect(line()).toMatch(/^Length can be from/);
    const before = length();
    await type('no');
    expect(length()).toBe(before);
    expect(line()).toBe('All right, your farm stays as it is. What else would you like to try?');
    await type('make it 5000 metres long');
    await type('yes');
    expect(length()).toBeGreaterThan(before);
    expect(say).toHaveBeenCalledTimes(2);
  });

  it('is not talked over by the figures of the change before it', async () => {
    await open();
    let figures = (_: CalculationResult) => {};
    calc.mockReturnValue(new Promise((resolve) => (figures = resolve)));
    say.mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'length', by: 2 }] }).mockResolvedValueOnce(height);
    await type('two metres longer');
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(2));
    await type('make it higher');
    await act(async () => figures(figuresFor(length())));
    expect(line()).toBe('Which height do you mean?');
    expect(box().queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('is gone once the farm is changed by hand', async () => {
    await open();
    say.mockResolvedValue(height);
    await type('make it higher');
    act(() => middle.edit!({ width: 9 }));
    expect(box().queryByTestId('guide-choices')).toBeNull();
  });
});

describe('answers that come late or not at all', () => {
  it('never change a farm that has changed meanwhile', async () => {
    await open();
    let reply = (_: calculationService.SayAnswer) => {};
    say.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    await type('two metres longer');
    act(() => middle.edit!({ length: 40 }));
    await act(async () => reply({ kind: 'do', actions: [{ action: 'length', by: 2 }] }));
    expect(length()).toBe(40);
    expect(line()).toBe('The farm changed while I was working on that. Please say it again.');
  });

  it('give way to a newer order', async () => {
    await open();
    const before = length();
    let reply = (_: calculationService.SayAnswer) => {};
    say.mockReturnValueOnce(new Promise((resolve) => (reply = resolve))).mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'length', by: 1 }] });
    await type('two metres longer');
    await type('no, one metre longer');
    await act(async () => reply({ kind: 'do', actions: [{ action: 'length', by: 2 }] }));
    expect(length()).toBe(before + 1);
  });

  it('say that the internet is needed', async () => {
    await open();
    say.mockRejectedValue(new TypeError('Failed to fetch'));
    await type('two metres longer');
    expect(line()).toBe('I need the internet for that. The buttons on the farm still work.');
  });
});

describe('words the rules cannot read', () => {
  const signedIn = async () => {
    vi.mocked(aiService.getAiStatus).mockResolvedValue({ enabled: true, model: 'm' });
    await open({ signedIn: true });
    await act(async () => undefined);
    say.mockResolvedValue({ kind: 'unclear' });
  };

  it('are read by the AI for a signed-in farmer, held to the same limits', async () => {
    await signedIn();
    const before = length();
    vi.mocked(aiService.readOrderWithAi).mockResolvedValue([{ action: 'length', by: 3 }]);
    await type('stretch her out a bit, say three metres');
    expect(length()).toBe(before + 3);
    vi.mocked(aiService.readOrderWithAi).mockResolvedValue([{ action: 'length', to: 9999 }]);
    await type('stretch it to the horizon');
    expect(line()).toMatch(/^Length can be from/);
    expect(length()).toBe(before + 3);
  });

  it('go to the advisor when they are a question, and then the farm is not touched', async () => {
    await signedIn();
    await type('Why does feed cost so much?');
    expect(aiService.readOrderWithAi).not.toHaveBeenCalled();
    expect(aiService.streamChat).toHaveBeenCalledTimes(1);
  });

  it('tell what still works when the AI is used up for today', async () => {
    await signedIn();
    vi.mocked(aiService.readOrderWithAi).mockRejectedValue(new aiService.AiRequestError('limit', 'DAILY_LIMIT'));
    await type('stretch her out a bit');
    expect(line()).toContain('You have used today’s AI questions.');
    expect(line()).toContain('I can still do simple changes');
  });

  it('move the farm to a place named in Hindi, without the AI', async () => {
    await open();
    say.mockResolvedValue({ kind: 'unclear' });
    await type('फार्म नाशिक में ले जाओ');
    expect(middle.config).toMatchObject({ state: 'Maharashtra', district: 'Nashik' });
  });
});

it('says where the farm is kept when told to save', async () => {
  await open();
  await type('save my farm');
  expect(line()).toBe('This is a demo farm, so it is not saved. Sign up to plan your own.');
  expect(say).not.toHaveBeenCalled();
});

it('an offered farm stands without the farmer’s own money, and Undo waits', async () => {
  await open();
  act(() => middle.edit!({ length: 30 }));
  const figures = { birds: 1, capitalCostInr: 1, financedCostInr: 1, subsidyInr: 0, netInvestmentInr: 1, annualProfitInr: 1, paybackYears: null, breakEvenPrice: 1, product: 'meat' as const };
  say.mockResolvedValue({ kind: 'offer', note: null, now: figures, proposals: [{ kind: 'smaller', changes: [], config: normalizeFarmConfig({ ...PUNE, length: 10 }), assumptions: defaultPoultryAssumptions('broiler'), figures, land: null }] });
  await type('make it cheaper');
  expect(box().queryByRole('button', { name: 'Undo' })).toBeNull();
  expect(screen.queryByTestId('money-card')).toBeNull();
  expect(screen.getByTestId('money-offered')).toHaveTextContent('An offered farm, not yours yet');
  expect(screen.getByTestId('viewport-undo')).toBeDisabled();
  await type('no');
  expect(await screen.findByTestId('money-card')).toBeInTheDocument();
  expect(screen.getByTestId('viewport-undo')).toBeEnabled();
});

describe('an answer to a question, in the words on its buttons', () => {
  const birds = { kind: 'ask' as const, question: { id: 'cage-or-floor', choices: ['layer-cage', 'layer-floor'].map((id) => ({ id, actions: [{ action: 'addBirds', to: id }] })) } };
  const sheds = { kind: 'ask' as const, question: { id: 'bigger-how', choices: [{ id: 'longer', actions: [{ action: 'length', by: 5 }] }, { id: 'shed', actions: [{ action: 'sheds', by: 1 }] }] } };

  it('takes a button read aloud, without asking the server again', async () => {
    await open();
    say.mockResolvedValueOnce(sheds);
    await type('make it bigger');
    await type('The number of sheds.');
    expect(say).toHaveBeenCalledTimes(1);
    expect(middle.config!.shedCount).toBe(2);
  });

  it.each(['no', 'cancel'])('"%s" leaves the farm as it is and closes the question', async (no) => {
    await open();
    const before = middle.config;
    say.mockResolvedValueOnce(birds);
    await type('add 500 layers');
    await type(no);
    expect(say).toHaveBeenCalledTimes(1);
    expect(middle.config).toEqual(before);
    expect(box().queryByTestId('guide-choices')).toBeNull();
    expect(line()).toBe('All right, your farm stays as it is. What else would you like to try?');
  });

  it('can be no when a district is asked for', async () => {
    await open();
    say.mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'state', to: 'Gujarat' }] });
    await type('move the farm to Gujarat');
    expect(line()).toBe('Which district in Gujarat?');
    await type('cancel');
    expect(say).toHaveBeenCalledTimes(1);
    expect(middle.config!.state).toBe('Maharashtra');
  });
});

it('a late answer does not overwrite a loan that has changed meanwhile', async () => {
  await open();
  say.mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'interestPct', to: 12 }] });
  await type('interest is 12 percent');
  let reply = (_: calculationService.SayAnswer) => {};
  say.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
  await type('interest is 9 percent');
  act(() => void fireEvent.click(screen.getByTestId('viewport-undo')));
  await act(async () => reply({ kind: 'do', actions: [{ action: 'interestPct', to: 9 }] }));
  expect(line()).toBe('The farm changed while I was working on that. Please say it again.');
});

describe('with the voice on', () => {
  const engine = { getVoices: () => [{ name: 'Heera', voiceURI: 'heera', lang: 'en-IN', localService: true }], speak: vi.fn(), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
  class Mic {
    onend: (() => void) | null = null;
    start() {}
    stop() {}
    abort() {}
  }
  beforeEach(() => {
    vi.stubGlobal('speechSynthesis', engine);
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
    vi.stubGlobal('webkitSpeechRecognition', Mic);
    setSound(true);
  });
  afterEach(() => {
    stopSpeaking();
    setSound(false);
    vi.unstubAllGlobals();
  });

  const pending = async () => {
    await open();
    let figures = (_: CalculationResult) => {};
    calc.mockReturnValue(new Promise((resolve) => (figures = resolve)));
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', by: 2 }] });
    await type('two metres longer');
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(2));
    engine.speak.mockClear();
    return () => act(async () => figures(figuresFor(length())));
  };

  it('reads the new figures aloud', async () => {
    const arrive = await pending();
    await arrive();
    // The window lights up the sentence being read; the status holds all of it.
    await waitFor(() => expect(box().getByRole('status')).toHaveTextContent('Each year'));
    await waitFor(() => expect(engine.speak).toHaveBeenCalled());
  });

  it('only writes them while the farmer is talking', async () => {
    const arrive = await pending();
    act(() => void fireEvent.click(box().getByRole('button', { name: 'Speak' })));
    await arrive();
    // Shown once the microphone is off again; until then the window shows what is being heard.
    await waitFor(() => expect(box().getByRole('status')).toHaveTextContent('Each year'));
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
    expect(engine.speak).not.toHaveBeenCalled();
  });
});

describe('a goal and the bargaining over it', () => {
  const talk = { goal: 'words' as const, wish: 'I want more profit', without: [], skipped: [] };
  const figures = (birds: number, costInr: number) => ({ birds, capitalCostInr: costInr, financedCostInr: costInr, subsidyInr: 0, netInvestmentInr: costInr, annualProfitInr: 240000, paybackYears: 3, breakEvenPrice: 100, product: 'meat' as const });
  const farmOf = (birds: number, costInr: number) => ({ kind: 'contract' as const, changes: [], config: normalizeFarmConfig({ ...PUNE, farmingModel: 'contract' }), assumptions: defaultPoultryAssumptions('broiler', 'contract', 'Maharashtra'), figures: figures(birds, costInr), land: null });
  const money = { kind: 'ask' as const, question: { id: 'budget', choices: [{ id: 'skip', actions: [] }] }, talk };
  const offer = { kind: 'offer' as const, note: null, now: { ...figures(1000, 500000), annualProfitInr: -120000 }, proposals: [farmOf(2000, 900000)], talk: { ...talk, budgetInr: 1000000 } };
  const lastSent = () => say.mock.calls[say.mock.calls.length - 1];

  it('asks for the money, sends the answer with the talk, and tells the result a month', async () => {
    await open();
    const before = middle.config;
    say.mockResolvedValueOnce(money).mockResolvedValueOnce({ ...offer, moreLoses: true });
    await type('I want more profit');
    expect(line()).toBe('How much money can you start with, your own and a loan together?');
    await type('10 lakh');
    expect(lastSent()[1]).toMatchObject({ question: { id: 'budget' }, talk });
    expect(line()).toContain('More of the same birds would only lose more money.');
    expect(line()).toContain('Each month: a profit of ₹20,000, where now it is a loss of ₹10,000.');
    expect(within(screen.getByTestId('proposal')).getByText('Profit a month')).toBeInTheDocument();
    fireEvent.click(box().getByRole('button', { name: 'Keep mine' }));
    expect(middle.config).toEqual(before);
  });

  it('takes "I don\'t know" by button, by its words and by a plain no', async () => {
    await open();
    for (const answer of [() => act(async () => void fireEvent.click(box().getByRole('button', { name: "I don't know" }))), () => type("I don't know"), () => type('no')]) {
      say.mockResolvedValueOnce(money);
      await type('I want more profit');
      say.mockResolvedValueOnce(offer);
      await answer();
      expect(['skip', 'no']).toContain(lastSent()[0]);
      expect(screen.getByTestId('proposal')).toBeInTheDocument();
      await type('no');
    }
  });

  it('sends the farm on offer along, and keeps it when nothing is left', async () => {
    await open();
    say.mockResolvedValueOnce(offer);
    await type('I want more profit');
    say.mockResolvedValueOnce({ ...offer, note: 'nothing-left', proposals: [] });
    await type('no cages');
    expect(lastSent()[1].talk).toMatchObject({ budgetInr: 1000000, shown: { birds: 2000, costInr: 900000 } });
    expect(line()).toContain('No farm I can work out fits all of that.');
    expect(screen.getByTestId('proposal')).toBeInTheDocument();
  });

  it('forgets the talk on "start over", and sends no farm that is no longer on offer', async () => {
    await open();
    say.mockResolvedValue(offer);
    await type('I want more profit');
    await type('no');
    await type('I want more profit');
    expect(lastSent()[1].talk).toMatchObject({ budgetInr: 1000000, shown: undefined });
    await type('start over');
    await type('I want more profit');
    expect(lastSent()[1].talk).toBeNull();
  });

  it.each(['cancel', 'nope', 'रहने दो', 'राहू दे'])('ends the money question on "%s", and does not send it on', async (text) => {
    await open();
    say.mockResolvedValueOnce(money);
    await type('I want more profit');
    const sent = say.mock.calls.length;
    await type(text);
    expect(say.mock.calls).toHaveLength(sent);
    expect(line()).toContain('your farm stays as it is.');
  });

  it('keeps what an order allows again', async () => {
    await open();
    say.mockResolvedValueOnce({ ...offer, talk: { ...talk, without: ['contract'] } });
    await type('I want more profit');
    say.mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'farmingModel', to: 'contract' }], talk });
    await type('switch to contract');
    say.mockResolvedValueOnce(offer);
    await type('I want more profit');
    expect(lastSent()[1].talk).toMatchObject({ without: [] });
  });

  it('can bargain over a farm the advisor worked out, apart from the goal before it', async () => {
    vi.mocked(aiService.getAiStatus).mockResolvedValue({ enabled: true, model: 'm' });
    await open({ signedIn: true });
    await act(async () => undefined);
    say.mockResolvedValueOnce({ ...offer, talk: { ...offer.talk, without: ['layer-cage'] } });
    await type('I want more profit');
    const advised = farmOf(3000, 700000);
    let written = () => {};
    const writing = new Promise<void>((resolve) => (written = resolve));
    vi.mocked(aiService.streamChat).mockImplementationOnce(async (_token, _context, _messages, onText, _signal, onSources) => {
      await writing;
      onText('Contract earns more.');
      onSources?.([], [], { baseline: figures(1000, 500000), scenario: advised.figures, design: { config: advised.config, assumptions: advised.assumptions } } as unknown as aiService.AiScenario, {} as never);
      return 'Contract earns more.';
    });
    say.mockResolvedValueOnce({ kind: 'unclear' });
    await type('Why is contract farming better?');
    await act(async () => written());
    expect(screen.getByTestId('proposal')).toBeInTheDocument();
    say.mockResolvedValueOnce({ ...offer, note: 'nothing-left', proposals: [] });
    await type('too costly');
    expect(lastSent()[1].talk).toMatchObject({ goal: 'none', budgetInr: 1000000, without: ['layer-cage'], shown: { birds: 3000, costInr: 700000 } });
    expect(lastSent()[1].talk).not.toHaveProperty('wish');
  });

  it('asks what is wrong with a farm that is not liked', async () => {
    await open();
    say.mockResolvedValueOnce({ kind: 'ask', question: { id: 'what-wrong', choices: ['cost', 'income', 'size', 'bird'].map((id) => ({ id, actions: [] })) }, talk: { ...talk, goal: 'none' } });
    await type("I don't like this farm");
    expect(line()).toBe('What is wrong with it?');
    say.mockResolvedValueOnce(offer);
    await act(async () => void fireEvent.click(box().getByRole('button', { name: 'The cost' })));
    expect(lastSent()[0]).toBe('cost');
    expect(screen.getByTestId('proposal')).toBeInTheDocument();
  });
});
