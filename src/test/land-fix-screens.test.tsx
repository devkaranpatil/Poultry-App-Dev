/** Fixes on the screens after the farmer test of 2026-12-30: one figure of missing ground, removing a piece, what is cut, and the rest. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
// First: it mocks the calculation service before anything else loads it.
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { LandLoan } from '@/components/farm/LandLoan';
import { poultryLoanTerms } from '@/lib/loan';
import { LandMoney } from '@/components/farm/LandMoney';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { ViewMenu } from '@/app/screens/farm/ViewMenu';
import { ViewWords } from '@/components/farm/scene/ViewWords';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { I18nProvider, translate } from '@/context/I18nContext';
import { loadDraft, saveDraft } from '@/lib/configPersistence';
import { areaWords, landShortage, squarePlotSqm } from '@/lib/farmLand';
import { clearGuestFarm } from '@/lib/guestFarm';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { sampleResult } from './helpers/poultryResult';

const ACRE = 4046.86;
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const t = (key: string, vars?: Record<string, string | number>) => en(key, vars);
const farm = (land: FarmConfig['land'], more: Partial<FarmConfig> = {}): FarmConfig => normalizeFarmConfig({ ...PUNE, ...more, land });
/** Two long sheds on far too little ground: the placing rule's leftover and the square's figure differ. */
const SHORT = () => farm({ areaSqm: 600 }, { length: 30, width: 9, shedCount: 2 });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  clearGuestFarm();
  middle.broken = false;
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

const openCost = async (config: FarmConfig) => {
  saveDraft(config);
  renderFarm('/farm/money/cost');
  return screen.findByTestId('land-money', {}, { timeout: 5000 });
};
const openPart = async (part: string, config: FarmConfig) => {
  saveDraft(config);
  renderFarm('/farm');
  await screen.findByTestId('viewer', {}, { timeout: 5000 });
  fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: part }));
  return screen.getByTestId('part-editor');
};
function View({ config }: { config: FarmConfig }) {
  const controller = useSceneController({ config, isReady: true });
  return (
    <>
      <ViewMenu controller={controller} />
      <ViewWords land={controller.land} onLook={controller.lookAt} />
    </>
  );
}

describe('one figure of missing ground', () => {
  const missing = () => Math.ceil(squarePlotSqm(SHORT())! - 600);

  it('is what a square plot still needs, for one rule', () => {
    expect(landShortage(SHORT())).toEqual({ missing: missing(), shape: false, squareSqm: squarePlotSqm(SHORT()) });
    expect(landShortage(farm(undefined))).toEqual({ missing: 0, shape: false, squareSqm: null });
    expect(landShortage(farm({ areaSqm: 3600, lengthM: 300, widthM: 12 }, { length: 40, width: 8 }))).toMatchObject({ missing: 0, shape: true });
  });

  it('is said on Cost, for a square plot, and that a long strip may need less', async () => {
    const section = await openCost(SHORT());
    expect(section).toHaveTextContent(en('land.cost.short', { area: areaWords(missing(), t) }));
    expect(en('land.cost.short')).toContain('square plot');
    expect(en('land.cost.short')).toContain('long strip may need less');
  });

  it('is the same in the Land part', async () => {
    const editor = await openPart('Land', SHORT());
    expect(editor).toHaveTextContent(en('land.screen.shortSquare', { area: areaWords(missing(), t) }));
  });

  it('is the same in the box over the 3D view', async () => {
    render(<View config={SHORT()} />, { wrapper: I18nProvider });
    fireEvent.click(screen.getByTestId('view-menu'));
    fireEvent.click(screen.getByTestId('view-land'));
    await waitFor(() => expect(screen.getByTestId('land-words')).toHaveTextContent(en('land.view.live.short', { area: areaWords(missing(), t) })));
  });
});

const ACRES3 = 3 * ACRE;
const PIECES = [{ kind: 'lease', areaSqm: ACRE, rentInrPerYear: 40000 }, { kind: 'buy', areaSqm: ACRE, priceInr: 900000 }] as const;
const click = (name: string, inside: HTMLElement = document.body) => fireEvent.click(within(inside).getByRole('button', { name }));
/** The farm's land as it was last saved. */
const landNow = () => loadDraft()!.land;

let held: ReturnType<typeof useFarm>;
function Probe() {
  held = useFarm();
  return held.displayedResult ? <LandMoney result={held.displayedResult} /> : null;
}

describe('removing a piece asks what becomes of its ground', () => {
  const ask = async (land: FarmConfig['land']) => {
    saveDraft(farm(land));
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <I18nProvider>
            <AuthProvider>
              <FarmWorkspaceProvider>
                <Probe />
              </FarmWorkspaceProvider>
            </AuthProvider>
          </I18nProvider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    await screen.findByTestId('land-money', {}, { timeout: 5000 });
    const piece = screen.getByTestId('land-piece-1');
    click(en('land.cost.removePiece', { n: 1 }), piece);
    expect(landNow()?.parts).toHaveLength(land!.parts!.length);
    return screen.getByTestId('land-piece-1');
  };

  it('takes it off the farm: the area drops by the piece, in one step', async () => {
    const piece = await ask({ areaSqm: ACRES3, parts: [...PIECES] });
    click(en('land.cost.groundOff'), piece);
    await waitFor(() => expect(landNow()?.areaSqm).toBeCloseTo(2 * ACRE, 0));
    expect(landNow()?.parts).toEqual([PIECES[1]]);
    act(() => void held.history.undo());
    await waitFor(() => expect(landNow()?.areaSqm).toBeCloseTo(ACRES3, 0));
    expect(landNow()?.parts).toHaveLength(2);
  });

  it('keeps it as own land', async () => {
    const piece = await ask({ areaSqm: ACRES3, parts: [...PIECES] });
    click(en('land.cost.groundKeep'), piece);
    await waitFor(() => expect(landNow()?.parts).toEqual([PIECES[1]]));
    expect(landNow()?.areaSqm).toBeCloseTo(ACRES3, 0);
  });

  it('cancels, and hands the keyboard back', async () => {
    const piece = await ask({ areaSqm: ACRES3, parts: [...PIECES] });
    click(en('land.cost.cancel'), piece);
    expect(document.activeElement).toHaveTextContent(en('land.cost.removePiece', { n: 1 }));
    expect(landNow()?.parts).toHaveLength(2);
  });

  it('does not leave a farm with no ground', async () => {
    const piece = await ask({ areaSqm: ACRE, parts: [PIECES[0]] });
    click(en('land.cost.groundOff'), piece);
    expect(within(screen.getByTestId('land-piece-1')).getByRole('alert')).toHaveTextContent(en('land.cost.nothingLeft'));
    expect(landNow()?.areaSqm).toBeCloseTo(ACRE, 0);
  });
});

const BESIDE = () =>
  farm({ areaSqm: ACRES3, reservedSqm: ACRE, parts: [...PIECES], uses: [{ kind: 'pond', areaSqm: ACRE / 2 }, { kind: 'crop', crop: 'maize', areaSqm: ACRE / 2 }] });

describe('what is cut or removed is named', () => {
  it('names each use the smaller kept ground cut, and what is left of it', async () => {
    const editor = await openPart('Land', BESIDE());
    const kept = within(editor).getByRole('textbox', { name: /Ground kept for other uses/ });
    fireEvent.focus(kept);
    fireEvent.change(kept, { target: { value: '0.25' } });
    fireEvent.blur(kept);
    const box = within(editor).getByTestId('land-uses-cut');
    expect(box).toHaveTextContent('Pond: cut from 0.5 acre to 0.25 acre.');
    expect(box).toHaveTextContent('Maize, 0.5 acre: removed.');
  });

  it('says that the lease, purchase and crops go with the land, before it goes', async () => {
    const editor = await openPart('Land', BESIDE());
    click(en('land.screen.removeLand'), editor);
    const box = within(editor).getByTestId('land-remove-ask');
    for (const name of ['Leased ground', 'Bought ground', 'Pond', 'Maize']) expect(box).toHaveTextContent(name);
    expect(middle.config!.land).toBeDefined();
    click(en('land.screen.removeAll'), box);
    expect(middle.config!.land).toBeUndefined();
  });

  it('removes a land with nothing on it at once', async () => {
    const editor = await openPart('Land', farm({ areaSqm: ACRE }));
    click(en('land.screen.removeLand'), editor);
    expect(middle.config!.land).toBeUndefined();
  });
});

describe('offline, a change on Cost', () => {
  const area = () => within(screen.getByTestId('land-money')).getByRole('textbox', { name: /Land area/ });
  const change = (value: string) => {
    fireEvent.focus(area());
    fireEvent.change(area(), { target: { value } });
    fireEvent.blur(area());
  };

  it('keeps the form and the last figures, says they are old, and works them out once online', async () => {
    await openCost(farm({ areaSqm: ACRE }));
    const field = area();
    calc.mockRejectedValue(new TypeError('Failed to fetch'));
    change('2');
    expect(await screen.findByText(en('ws.waitingOffline'), {}, { timeout: 5000 })).toBeInTheDocument();
    expect(area()).toBe(field);
    expect(screen.getByTestId('in-short')).toHaveTextContent('birds');
    expect(screen.queryByText(en('calc.error.offline'))).toBeNull();

    calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
    const before = calc.mock.calls.length;
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(screen.queryByText(en('ws.waitingOffline'))).toBeNull(), { timeout: 5000 });
    expect(calc.mock.calls.length).toBeGreaterThan(before);
    expect(area()).toBe(field);
  });

  it('still says so when the server refuses for another reason', async () => {
    await openCost(farm({ areaSqm: ACRE }));
    calc.mockRejectedValue(new Error('boom'));
    change('2');
    expect(await screen.findByText(en('calc.error.server'), {}, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe('small things', () => {
  it('takes the keyboard to the area of a piece being added', async () => {
    await openCost(farm({ areaSqm: ACRE }));
    click(en('land.cost.addLease'));
    await waitFor(() => expect(document.activeElement?.id).toBe('land-new-area'));
  });

  it('marks the drip help for own ground "Verify"', async () => {
    const editor = await openPart('Water', farm({ areaSqm: ACRES3, reservedSqm: ACRE, uses: [{ kind: 'crop', crop: 'maize', areaSqm: ACRE }] }));
    expect(within(editor).getByTestId('drip-help')).toHaveTextContent('Verify');
  });

  it('says the acres the manure feeds in whole acres or guntha', async () => {
    const editor = await openPart('Manure & waste', farm({ areaSqm: ACRES3 }, { birdType: 'layer-floor', housingSystem: 'open-sided', length: 60, width: 10, shedCount: 8 }));
    expect(within(editor).getByTestId('manure-acres').querySelector('p')!.textContent).toMatch(/about [\d,]+ acres/);
  });

  it('speaks of the debt cover above only where one stands above', () => {
    const parts = [{ kind: 'buy', areaSqm: ACRE, priceInr: 900000, loan: { loanSharePct: 80, interestPct: 10, tenureYears: 8, moratoriumMonths: 0, frequency: 'half-yearly' } }] as never;
    const config = farm(undefined);
    const { returns } = sampleResult(config);
    const shed = poultryLoanTerms(config.birdType);
    const none = render(<LandLoan parts={parts} returns={returns} shedTerms={{ ...shed, loanSharePct: 0 }} />, { wrapper: I18nProvider });
    expect(screen.getByTestId('both-loans')).not.toHaveTextContent(en('land.cost.loan.shedOnly'));
    none.unmount();
    render(<LandLoan parts={parts} returns={returns} shedTerms={shed} />, { wrapper: I18nProvider });
    expect(screen.getByTestId('both-loans')).toHaveTextContent(en('land.cost.loan.shedOnly'));
  });
});
