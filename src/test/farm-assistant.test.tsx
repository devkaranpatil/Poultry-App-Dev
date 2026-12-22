import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { lengthForBirds, flockSize } from '@/lib/flock';
import { normalizeFarmConfig } from '@/types/farm';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
import { readPlace, readReply, wantsNewFarm } from '@/lib/spokenAnswers';
import { PUNE, middle, renderFarm } from './helpers/renderFarm';
// After the helper, which mocks the service.
import * as calculationService from '@/services/calculation.service';

const figures = { birds: 5000, capitalCostInr: 1, financedCostInr: 2_800_000, subsidyInr: 0, netInvestmentInr: 1, annualProfitInr: -900000, paybackYears: null, breakEvenPrice: 118, product: 'meat' as const };

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the guide inside a farm', () => {
  it('takes a whole design with its own prices, and puts the farm back on Undo', async () => {
    const layers = normalizeFarmConfig({ ...PUNE, birdType: 'layer-cage', length: 33 });
    const own = { ...defaultPoultryAssumptions('layer-cage', 'independent', PUNE.state), eggInr: 7.77 };
    const bargain = vi.spyOn(calculationService, 'bargainFarm').mockResolvedValue({
      kind: 'answer',
      note: null,
      now: figures,
      proposals: [{ kind: 'bird', changes: [{ field: 'birdType', from: 'broiler', to: 'layer' }], config: layers, assumptions: own, figures: { ...figures, annualProfitInr: 700000 }, land: null }],
    });
    renderFarm('/demo');
    const bar = await screen.findByTestId('voice-bar');
    fireEvent.click(within(bar).getByRole('button', { name: 'Talk to Asha' }));
    const ask = (text: string) => {
      fireEvent.change(within(bar).getByRole('textbox'), { target: { value: text } });
      fireEvent.click(within(bar).getByRole('button', { name: 'Send' }));
    };
    ask('other bird');
    const before = bargain.mock.calls[0][1];
    expect(before.config.birdType).toBe('broiler');
    // The farm on offer is the one drawn, and nothing is taken yet.
    await within(bar).findByTestId('proposal');
    expect(middle.config).toMatchObject({ birdType: 'layer-cage', length: 33 });
    ask('no');
    await waitFor(() => expect(within(bar).queryByTestId('proposal')).toBeNull());
    expect(middle.config?.birdType).toBe('broiler');
    expect(bargain).toHaveBeenCalledTimes(1);

    ask('other bird');
    await within(bar).findByTestId('proposal');
    ask('yes');
    await waitFor(() => expect(within(bar).queryByTestId('proposal')).toBeNull());
    ask('again');
    await waitFor(() => expect(bargain).toHaveBeenCalledTimes(3));
    // The bird changed, and its usual egg price did not replace the one the offer was worked out with.
    expect(bargain.mock.calls[2][1].config).toMatchObject({ birdType: 'layer-cage', length: 33 });
    expect(bargain.mock.calls[2][1].assumptions).toMatchObject({ eggInr: 7.77 });
    fireEvent.click(await within(bar).findByRole('button', { name: 'Undo' }));
    ask('and again');
    await waitFor(() => expect(bargain).toHaveBeenCalledTimes(4));
    expect(bargain.mock.calls[3][1].config).toEqual(before.config);
    expect(bargain.mock.calls[3][1].assumptions).toEqual(before.assumptions);
  });

  it('opens a screen when asked, and has no chat window', async () => {
    renderFarm('/demo');
    const bar = await screen.findByTestId('voice-bar');
    fireEvent.click(within(bar).getByRole('button', { name: 'Talk to Asha' }));
    fireEvent.change(within(bar).getByRole('textbox'), { target: { value: 'Show me the water' } });
    fireEvent.click(within(bar).getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' })).toBeInTheDocument();
    expect(screen.queryByRole('log')).toBeNull();
  });

  it('adds and takes away birds with big buttons', async () => {
    renderFarm('/demo');
    const group = await screen.findByRole('group', { name: 'Birds' });
    const count = () => Number(within(group).getAllByText(/\d/)[0].textContent!.replace(/,/g, ''));
    const start = count();
    fireEvent.click(within(group).getByRole('button', { name: 'Birds: more' }));
    const more = count();
    expect(more).toBeGreaterThan(start);
    fireEvent.click(within(group).getByRole('button', { name: 'Birds: less' }));
    expect(count()).toBeLessThan(more);
  });
});

it('spreads the birds asked for over every shed', () => {
  const farm = normalizeFarmConfig({ ...PUNE, shedCount: 2 });
  const length = lengthForBirds(4000, farm)!;
  const each = flockSize({ length, width: farm.width, birdType: farm.birdType, housing: farm.housingSystem, stockingDensity: farm.stockingDensity })!;
  expect(each).toBeGreaterThanOrEqual(2000);
  expect(each).toBeLessThan(2150);
});

describe('reading aloud', () => {
  const engine = { getVoices: vi.fn(), speak: vi.fn(), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
  beforeEach(() => {
    vi.stubGlobal('speechSynthesis', engine);
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stays off without a voice for the language', () => {
    engine.getVoices.mockReturnValue([{ lang: 'en-IN', localService: true }]);
    expect(renderHook(() => useSpeechOutput('mr')).result.current.supported).toBe(false);
    expect(renderHook(() => useSpeechOutput('en')).result.current.supported).toBe(true);
  });

  it('reads sentence by sentence, keeps decimals whole, and stops on leaving', () => {
    engine.getVoices.mockReturnValue([{ lang: 'en-US' }, { lang: 'en-IN' }]);
    const { result, unmount } = renderHook(() => useSpeechOutput('en'));
    act(() => result.current.speak('a', 'It costs ₹2.8 lakh less. Each year: a profit.'));
    expect(engine.speak.mock.calls.map(([u]) => u.text)).toEqual(['It costs ₹2.8 lakh less.', 'Each year: a profit.']);
    expect(engine.speak.mock.calls[0][0].lang).toBe('en-IN');
    expect(result.current.speaking).toBe('a');
    engine.cancel.mockClear();
    unmount();
    expect(engine.cancel).toHaveBeenCalled();
  });
});

describe('short spoken words', () => {
  it.each([
    ['Yes.', 'yes'], ['use this one', 'yes'], ['हाँ', 'yes'], ['हो', 'yes'],
    ['Next one', 'next'], ['दूसरा दिखाओ', 'next'], ['पुढचा', 'next'],
    ['no thanks', 'no'], ['नहीं', 'no'], ['नको', 'no'],
    ['put it back', 'undo'],
    ['no contract farming', null], ['yes but cheaper', null], ['fewer birds', null],
  ])('%s', (said, reply) => expect(readReply(said)).toBe(reply));

  it.each([
    ['Show me the water', 'water'], ['open the loan', 'loan'], ['पानी दिखाओ', 'water'], ['कर्ज दाखवा', 'loan'], ['show me the farm', 'home'],
    ['show me a cheaper farm', null], ['show me a farm with fewer birds', null], ['how much water do they need', null],
  ])('%s', (said, place) => expect(readPlace(said)).toBe(place));

  it.each([['Plan a new farm', true], ['नया फार्म बनाना है', true], ['नवीन फार्म बनवायचा आहे', true], ['How do I start a farm?', false], ['What is a broiler?', false]])('%s', (said, wants) => expect(wantsNewFarm(said)).toBe(wants));
});
