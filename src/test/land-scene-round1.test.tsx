/** Fix round 1 of the pieces in the live view: what the key covers, the plan without 3D, and the pieces in one place. */
import type { ReactNode } from 'react';
import { act as reactAct, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { act, createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Farm3D from '@/app/screens/farm/Farm3D';
import { LandKey } from '@/app/screens/farm/LandKey';
import { ViewWords } from '@/components/farm/scene/ViewWords';
import { SpreadLabels } from '@/components/farm/scene/LandSheds';
import { useLandViews } from '@/components/farm/scene/useLandViews';
import { I18nProvider } from '@/context/I18nContext';
import { fitOnLand } from '@/lib/landFit';
import { letterOf, piecesOf } from '@/lib/landPieces';
import { houseFootprints } from '@/lib/shedGroups';
import { saveDraft } from '@/lib/configPersistence';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmLand } from '@/types/land';
import { calc, PUNE, renderFarm } from './helpers/renderFarm';
import { sampleResult } from './helpers/poultryResult';

const seen = vi.hoisted(() => ({ farm: null as unknown }));
// As in a browser without WebGL: the canvas cannot start.
vi.mock('@/components/farm/scene/SceneCanvas', () => ({
  SceneCanvas: () => {
    throw new Error('Error creating WebGL context');
  },
}));
vi.mock('@/context/FarmWorkspaceContext', async (original) => {
  const real = await original<typeof import('@/context/FarmWorkspaceContext')>();
  return { ...real, useFarm: () => (seen.farm as ReturnType<typeof real.useFarm>) ?? real.useFarm(), useFarmBase: () => (seen.farm ? '/farm' : real.useFarmBase()) };
});

const LAND: FarmLand = { areaSqm: 10000, reservedSqm: 3000, uses: [{ kind: 'crop', areaSqm: 900, crop: 'maize' }] };
const farm = (land?: FarmLand) => normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune', birdType: 'broiler', length: 20, width: 7.6, land });
const wrap = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  seen.farm = null;
});

describe('the pieces and what covers the picture, in one place', () => {
  const views = (config: FarmConfig, phone: boolean) => renderHook(({ config }) => useLandViews(config, () => {}, 'high', phone), { initialProps: { config }, wrapper: wrap });

  it('gives the pieces beside the places, anew whenever the land changes', () => {
    const { result, rerender } = views(farm(LAND), false);
    expect(result.current.pieces!.uses[0].crop).toBe('maize');
    rerender({ config: farm({ ...LAND, uses: [{ kind: 'crop', areaSqm: 900, crop: 'cotton' }] }) });
    expect(result.current.pieces!.uses[0].crop).toBe('cotton');
    rerender({ config: farm() });
    expect(result.current.pieces).toBeNull();
  });

  it('keeps the bottom of a phone free for the key only while there is one', () => {
    const bottom = (land: FarmLand, shedCount = 1) => {
      const { result } = views({ ...farm(land), shedCount }, true);
      reactAct(() => result.current.setScope('land'));
      return result.current.insets.bottom;
    };
    expect(bottom({ areaSqm: 10000 })).toBe(80);
    // The button is 48 px high, 12 px up; above the sheds' chip, 56 px up. Half a house number stands below its place.
    expect(bottom(LAND)).toBeGreaterThanOrEqual(82);
    expect(bottom(LAND)).toBeLessThan(100);
    expect(bottom(LAND, 2)).toBeGreaterThanOrEqual(126);
  });

  it('keeps the names off the key on a wide picture, wider when it is open, without moving the camera', () => {
    const { result } = views(farm(LAND), false);
    reactAct(() => result.current.setScope('land'));
    const camera = result.current.insets;
    expect(result.current.clear.corner!.width).toBeLessThan(256);
    reactAct(() => result.current.setKeyOpen(true));
    expect(result.current.clear.corner!.width).toBeGreaterThanOrEqual(268);
    expect(result.current.insets).toBe(camera);
  });
});

describe('what lies at the bottom of a phone’s picture', () => {
  it('ends the open card above the key’s button, and where it always did without a key', () => {
    const place = (land: FarmLand) => {
      function View() {
        const views = useLandViews(farm(land), () => {}, 'high', true);
        return (
          <>
            <button onClick={() => views.setScope('land')}>go</button>
            <ViewWords land={views} onLook={() => {}} />
          </>
        );
      }
      const { unmount } = render(<View />, { wrapper: wrap });
      fireEvent.click(screen.getByText('go'));
      fireEvent.click(screen.getByRole('button', { name: 'Details' }));
      const { className } = screen.getByTestId('land-words').parentElement!;
      unmount();
      return className.split(' ').filter((each) => each.startsWith('bottom-'));
    };
    expect(place({ areaSqm: 10000 })).toEqual(['bottom-20']);
    expect(place(LAND)).toEqual(['bottom-28']);
  });

  it('stands the key’s button above the sheds’ chip', () => {
    const config = farm(LAND);
    const pieces = piecesOf(fitOnLand(config.land!, houseFootprints(config)), config.land!);
    const { rerender } = render(<LandKey pieces={pieces} phone chip open={false} onOpen={() => {}} />, { wrapper: wrap });
    expect(screen.getByTestId('land-key').parentElement).toHaveClass('bottom-14');
    rerender(<LandKey pieces={pieces} phone open={false} onOpen={() => {}} />);
    expect(screen.getByTestId('land-key').parentElement).toHaveClass('bottom-3');
  });
});

describe('names and a corner that is taken', () => {
  it('stand outside it', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    extend(THREE as never);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    const holder = document.createElement('div');
    const canvas = document.createElement('canvas');
    holder.append(canvas);
    document.body.append(holder);
    const gl = { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
    const root = createRoot(canvas).configure({ gl: gl as unknown as THREE.WebGLRenderer, frameloop: 'never', size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 0, 10] } });
    // At the top right of the picture, inside the corner.
    const labels = [{ id: 'a', at: [350, 260, 0] as [number, number, number], node: <span>a</span> }];
    await act(async () => {
      root.render(<SpreadLabels labels={labels} zIndexRange={[1, 0]} clear={{ top: 0, bottom: 0, corner: { width: 300, height: 140 } }} />);
    });
    await act(async () => new Promise((done) => setTimeout(done, 0)));
    const [, x, y] = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec((holder.querySelector('[data-label]')!.parentElement!.parentElement as HTMLElement).style.transform)!.map(Number);
    expect(x < 500 - 22 || y > 140 + 22, `${x},${y}`).toBe(true);
    await act(async () => root.unmount());
    holder.remove();
    vi.unstubAllGlobals();
  });
});

describe('the key', () => {
  const pieces = (land: FarmLand) => {
    const config = farm(land);
    return piecesOf(fitOnLand(config.land!, houseFootprints(config)), config.land!);
  };
  const key = (phone: boolean, open: boolean, land = LAND, onOpen = () => {}) => render(<LandKey pieces={pieces(land)} phone={phone} open={open} onOpen={onOpen} />, { wrapper: wrap });

  it('gives acres, or guntha for a small piece, with the square metres of the picture and no square feet', () => {
    key(false, true, { areaSqm: 40000, reservedSqm: 9000, uses: [{ kind: 'crop', areaSqm: 8500, crop: 'maize' }, { kind: 'pond', areaSqm: 300 }] });
    const list = screen.getByRole('list');
    expect(list).toHaveTextContent('2.1 acres · 8,500 sq m');
    expect(list).toHaveTextContent('2.97 guntha · 300 sq m');
    expect(list).not.toHaveTextContent('sq ft');
  });

  it.each([
    [false, false, 'down'],
    [false, true, 'up'],
    [true, false, 'up'],
    [true, true, 'down'],
  ] as const)('points the way the list opens (phone %s, open %s)', (phone, open, way) => {
    const { container } = key(phone, open);
    expect(container.querySelector(`.lucide-chevron-${way}`)).not.toBeNull();
  });

  it('asks to be opened and closed', () => {
    const onOpen = vi.fn();
    key(false, false, LAND, onOpen);
    fireEvent.click(screen.getByRole('button', { name: 'What is what' }));
    expect(onOpen).toHaveBeenCalledWith(true);
  });

  it('letters the uses as the plan does', () => {
    expect([0, 1, 5].map(letterOf)).toEqual(['A', 'B', 'F']);
  });
});

describe('the drawn plan while Asha shows an offer', () => {
  it('has no house to press', () => {
    seen.farm = { modelConfig: farm(LAND), previewing: true, act: vi.fn() };
    render(<Farm3D part={null} onOpen={() => {}} tools={null} />, { wrapper: wrap });
    expect(screen.getByRole('img', { name: /your land from above/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /House 1/ })).toBeNull();
  });
});

describe('without 3D, land given after the screen was opened', () => {
  it('brings the plan at once, and again after it is removed and undone', async () => {
    calc.mockImplementation(async (config) => sampleResult(config));
    // The screen with the real 3D part, not the stand-in of the other screen tests.
    vi.doUnmock('@/app/screens/farm/Farm3D');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    saveDraft(PUNE);
    renderFarm('/farm');
    const picture = await screen.findByTestId('farm-picture', {}, { timeout: 3000 });
    const plan = () => picture.querySelector('[data-testid="land-plan"]');
    await screen.findByRole('img', { name: /shed|farm/i });
    expect(plan()).toBeNull();
    fireEvent.click(within(await screen.findByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Land' }));
    const area = await screen.findByLabelText(/^land area/i, {}, { timeout: 3000 });
    fireEvent.change(area, { target: { value: '2' } });
    fireEvent.blur(area);
    await vi.waitFor(() => expect(plan()).not.toBeNull(), { timeout: 3000 });
    fireEvent.click(screen.getByRole('button', { name: /remove.*land/i }));
    await vi.waitFor(() => expect(plan()).toBeNull());
    fireEvent.click(screen.getAllByRole('button', { name: /^Undo/ })[0]);
    await vi.waitFor(() => expect(plan()).not.toBeNull(), { timeout: 3000 });
    error.mockRestore();
  });
});
