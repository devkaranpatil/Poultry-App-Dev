/** Round 2 after review: figures never stand under another farm, house or bird; tiny ground; one search; retries; focus. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
// First: it mocks the calculation service before anything else loads it.
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ViewMenu } from '@/app/screens/farm/ViewMenu';
import { ViewWords } from '@/components/farm/scene/ViewWords';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { I18nProvider, translate } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { acresFed, manureNutrients } from '@/lib/cropPlan';
import { manureYear } from '@/app/screens/farm/farmGround';
import { renderBankSummaryHtml } from '@/lib/export/printReport';
import { buildReportData } from '@/lib/export/reportData';
import { landShortage } from '@/lib/farmLand';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { clearGuestFarm } from '@/lib/guestFarm';
import FarmStep from '@/pages/farm/FarmStep';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { sampleResult, SAMPLE_CONFIG } from './helpers/poultryResult';

const ACRE = 4046.86;
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const farm = (land: FarmConfig['land'], more: Partial<FarmConfig> = {}): FarmConfig => normalizeFarmConfig({ ...PUNE, ...more, land });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  clearGuestFarm();
  middle.broken = false;
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});
afterEach(() => vi.useRealTimers());

let held: ReturnType<typeof useFarm>;
function Probe() {
  held = useFarm();
  return null;
}
/** The Cost page of this farm, with a hand on the workspace to change it as the rest of the app does. */
const openCost = async (config: FarmConfig) => {
  saveDraft(config);
  const view = render(
    <MemoryRouter initialEntries={['/money/cost']}>
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider>
          <AuthProvider>
            <FarmWorkspaceProvider>
              <Probe />
              <Routes>
                <Route path="/money/:step" element={<FarmStep />} />
              </Routes>
            </FarmWorkspaceProvider>
          </AuthProvider>
        </I18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  await screen.findByTestId('land-money', {}, { timeout: 5000 });
  return view;
};
const offline = () => calc.mockRejectedValue(new TypeError('Failed to fetch'));
const online = () => calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
const note = () => screen.queryByText(en('ws.waitingOffline'));
const figures = () => screen.queryByTestId('land-money');
const failed = () => screen.findByText(en('calc.error.offline'), {}, { timeout: 5000 });

const TWO = () => {
  const one = farm({ areaSqm: 3 * ACRE });
  return normalizeFarmConfig({ ...one, others: [{ ...one, id: 'h2', birdType: 'desi', prices: {} }] } as never);
};
const CHANGES: Array<[string, () => void]> = [
  ['another house is opened', () => void held.act([{ action: 'openHouse', to: 'h2' }])],
  ['the bird is another', () => void held.act([{ action: 'bird', to: 'layer-floor' }])],
  ['a house is added', () => void held.act([{ action: 'addHouse', to: 'layer-cage' }])],
  ['another farm with the same house ids takes its place', () => held.replaceConfig({ ...TWO(), length: 44 })],
];

describe('figures are shown only for the farm they were worked out for', () => {
  it.each(CHANGES)('offline, after %s, none are shown', async (_name, change) => {
    await openCost(TWO());
    offline();
    act(change);
    await failed();
    expect(figures()).toBeNull();
    expect(note()).toBeNull();
  });

  it('while loading, another house opened leaves the page and a half-typed piece where they are, marked as being worked out', async () => {
    await openCost(TWO());
    fireEvent.click(screen.getByRole('button', { name: en('land.cost.addLease') }));
    const area = document.getElementById('land-new-area') as HTMLInputElement;
    fireEvent.change(area, { target: { value: '1.5' } });
    act(() => void held.act([{ action: 'openHouse', to: 'h2' }]));
    expect(figures()!.closest('.opacity-60')).not.toBeNull();
    expect(document.getElementById('land-new-area')).toBe(area);
    await waitFor(() => expect(figures()!.closest('.opacity-60')).toBeNull(), { timeout: 5000 });
    expect(document.getElementById('land-new-area')).toBe(area);
    expect(area).toHaveValue('1.5');
  });

  it('keeps the form through a change of the land area', async () => {
    await openCost(TWO());
    offline();
    act(() => void held.act([{ action: 'landArea', to: 2 * ACRE }]));
    await waitFor(() => expect(note()).toBeInTheDocument(), { timeout: 5000 });
    expect(figures()).not.toBeNull();
    // A further edit does not take the note away while it is worked out again.
    act(() => void held.act([{ action: 'landArea', to: 2.5 * ACRE }]));
    expect(note()).toBeInTheDocument();
  });

  it('says they are from before the latest changes, in all three languages', () => {
    expect(en('ws.waitingOffline')).toContain('latest changes');
    expect(translate('hi', 'ws.waitingOffline')).toContain('हाल के बदलावों');
    expect(translate('mr', 'ws.waitingOffline')).toContain('अलीकडच्या बदलांआधीचे');
  });
});

describe('once online again', () => {
  const stuck = async () => {
    const view = await openCost(farm({ areaSqm: ACRE }));
    vi.useFakeTimers();
    offline();
    act(() => void held.act([{ action: 'landArea', to: 2 * ACRE }]));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(note()).toBeInTheDocument();
    calc.mockClear();
    return view;
  };
  const reconnect = () => act(async () => void window.dispatchEvent(new Event('online')));
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('tries twice more, spaced, then stops', async () => {
    await stuck();
    await reconnect();
    expect(calc).toHaveBeenCalledTimes(1);
    await wait(1000);
    expect(calc).toHaveBeenCalledTimes(1);
    await wait(3000);
    expect(calc).toHaveBeenCalledTimes(2);
    await wait(12_000);
    expect(calc).toHaveBeenCalledTimes(3);
    await wait(120_000);
    expect(calc).toHaveBeenCalledTimes(3);
  });

  it('stops as soon as one works', async () => {
    await stuck();
    await reconnect();
    online();
    await wait(4000);
    expect(calc).toHaveBeenCalledTimes(2);
    expect(note()).toBeNull();
    await wait(120_000);
    expect(calc).toHaveBeenCalledTimes(2);
  });

  it('stops when the farm is closed', async () => {
    const view = await stuck();
    await reconnect();
    view.unmount();
    await wait(120_000);
    expect(calc).toHaveBeenCalledTimes(1);
  });
});

describe('focus is not lost', () => {
  it('goes to the heading when Retry goes away', async () => {
    await openCost(farm({ areaSqm: ACRE }));
    offline();
    act(() => void held.act([{ action: 'landArea', to: 2 * ACRE }]));
    const retry = await screen.findByRole('button', { name: en('right.retryCalculation') }, { timeout: 5000 });
    retry.focus();
    online();
    fireEvent.click(retry);
    await waitFor(() => expect(note()).toBeNull(), { timeout: 5000 });
    expect(document.activeElement?.id).toBe('step-heading');
  });

  const landPart = async (config: FarmConfig) => {
    saveDraft(config);
    renderFarm('/farm');
    await screen.findByTestId('viewer', {}, { timeout: 5000 });
    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Land' }));
    return screen.getByTestId('part-editor');
  };

  it.each([['with something on it', farm({ areaSqm: ACRE, parts: [{ kind: 'buy', areaSqm: ACRE / 2 }] }), true], ['with nothing on it', farm({ areaSqm: ACRE }), false]])(
    'goes to the area field when land %s is removed',
    async (_name, config, asks) => {
      const editor = await landPart(config);
      const press = (name: string) => {
        const button = within(editor).getByRole('button', { name });
        button.focus();
        fireEvent.click(button);
      };
      press(en('land.screen.removeLand'));
      if (asks) press(en('land.screen.removeAll'));
      expect(document.activeElement?.id).toBe('land-area');
    }
  );

  it('does not open the keypad when the land is removed by a tap', async () => {
    const editor = await landPart(farm({ areaSqm: ACRE }));
    fireEvent.click(within(editor).getByRole('button', { name: en('land.screen.removeLand') }), { detail: 1 });
    expect(middle.config!.land).toBeUndefined();
    expect(document.activeElement?.id).not.toBe('land-area');
  });

  it('asks about a piece with the keyboard on Cancel', async () => {
    await openCost(farm({ areaSqm: 2 * ACRE, parts: [{ kind: 'lease', areaSqm: ACRE }] }));
    fireEvent.click(screen.getByRole('button', { name: en('land.cost.removePiece', { n: 1 }) }));
    expect(document.activeElement).toHaveTextContent(en('land.cost.cancel'));
  });
});

describe('small words and figures', () => {
  it('says farm, not field, when ground leaves the farm', () => {
    expect(translate('hi', 'land.cost.groundOff')).toContain('फार्म से');
    expect(translate('mr', 'land.cost.groundOff')).toContain('फार्ममधून');
  });

  it('never calls small ground "0 acres" on the bank page', () => {
    const config = normalizeFarmConfig({ ...SAMPLE_CONFIG, state: 'Maharashtra', land: { areaSqm: 4 * ACRE, reservedSqm: ACRE, uses: [{ kind: 'pond', areaSqm: 100 }, { kind: 'road', areaSqm: 0.3 * ACRE }] } });
    const tr = (key: string, vars?: Record<string, string | number>) => en(key, vars);
    const page = renderBankSummaryHtml(buildReportData({ config, result: sampleResult(config), translate: tr } as never), { t: tr, locale: 'en' });
    expect(page).not.toMatch(/(^|[^\d.,])0 acres/);
    expect(page).toContain('1,076 sq ft');
    expect(page).toContain('0.3 acres');
  });

  it.each([
    ['below ten', { length: 10, width: 6, shedCount: 1 }],
    ['ten or more', { length: 90, width: 10, shedCount: 10 }],
  ])('says the manure acres %s', async (_name, sheds) => {
    const config = farm({ areaSqm: 3 * ACRE }, { birdType: 'layer-floor', ...sheds });
    const { kg } = manureYear(config, defaultPoultryAssumptions('layer-floor', config.farmingModel, config.state));
    const acres = acresFed(manureNutrients(kg), 'maize')!.acres;
    const below = acres < 10;
    expect(below).toBe(_name === 'below ten');
    const shown = below ? Math.round(acres * 10) / 10 : Math.round(acres);
    saveDraft(config);
    renderFarm('/farm');
    await screen.findByTestId('viewer', {}, { timeout: 5000 });
    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Manure & waste' }));
    const words = within(screen.getByTestId('part-editor')).getByTestId('manure-acres').querySelector('p')!.textContent!;
    expect(words).toContain(` ${shown.toLocaleString('en-IN')} acre`);
  });
});

describe('the shortage is searched for once', () => {
  const SHORT = () => farm({ areaSqm: 600 }, { length: 30, width: 9, shedCount: 2 });

  it('gives the last answer again for the same land and sheds', () => {
    const first = landShortage(SHORT());
    expect(landShortage(SHORT())).toBe(first);
    expect(landShortage(farm({ areaSqm: 700 }, { length: 30, width: 9, shedCount: 2 })).missing).toBe(first.missing - 100);
  });

  it('is not searched for again when only a rent changes', () => {
    const land = { areaSqm: 300, parts: [{ kind: 'lease' as const, areaSqm: 100, rentInrPerYear: 1000 }] };
    const first = landShortage(farm(land, { length: 40 }));
    expect(landShortage(farm({ ...land, parts: [{ ...land.parts[0], rentInrPerYear: 2000 }] }, { length: 40 }))).toBe(first);
    expect(landShortage(farm({ ...land, reservedSqm: 50 }, { length: 40 }))).not.toBe(first);
  });

  it('puts the 3D box on screen first and the figure after', async () => {
    function View({ config }: { config: FarmConfig }) {
      const controller = useSceneController({ config, isReady: true });
      return (
        <>
          <ViewMenu controller={controller} />
          <ViewWords land={controller.land} onLook={controller.lookAt} />
        </>
      );
    }
    render(<View config={farm({ areaSqm: 500 }, { length: 30, width: 9, shedCount: 2 })} />, { wrapper: I18nProvider });
    fireEvent.click(screen.getByTestId('view-menu'));
    fireEvent.click(screen.getByTestId('view-land'));
    const box = screen.getByTestId('land-words');
    expect(box).not.toHaveTextContent('more land is needed');
    await waitFor(() => expect(box).toHaveTextContent('more land is needed'));
  });
});
