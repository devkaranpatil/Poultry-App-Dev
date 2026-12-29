/** Fixes on the screens after the farmer test of 2026-12-30: one figure of missing ground, removing a piece, what is cut, and the rest. */
import { fireEvent, render, screen, within } from '@testing-library/react';
// First: it mocks the calculation service before anything else loads it.
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ViewMenu } from '@/app/screens/farm/ViewMenu';
import { ViewWords } from '@/components/farm/scene/ViewWords';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { I18nProvider, translate } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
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

  it('is the same in the box over the 3D view', () => {
    render(<View config={SHORT()} />, { wrapper: I18nProvider });
    fireEvent.click(screen.getByTestId('view-menu'));
    fireEvent.click(screen.getByTestId('view-land'));
    expect(screen.getByTestId('land-words')).toHaveTextContent(en('land.view.live.short', { area: areaWords(missing(), t) }));
  });
});
