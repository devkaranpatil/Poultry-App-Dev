import { createRef, type ReactNode } from 'react';
import { act, advance, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OtherSheds } from '@/components/farm/scene/OtherSheds';
import { CameraController } from '@/components/farm/CameraController';
import { BirdFlock } from '@/components/farm/scene/ShedInterior';
import { buildInteriorLayout, buildShedLayout } from '@/components/farm/scene/shedLayout';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { SpreadLabels } from '@/components/farm/scene/LandSheds';
import { SceneNames } from '@/components/farm/scene/SceneNames';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { ViewWords } from '@/components/farm/scene/ViewWords';
import { ViewMenu } from '@/app/screens/farm/ViewMenu';
import { I18nProvider } from '@/context/I18nContext';
import { farmYard } from '@/lib/farmYard';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints } from '@/lib/shedGroups';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

// The scene graph is real; only the drawing is not, as jsdom has no WebGL.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
extend(THREE);
let root: ReconcilerRoot<HTMLCanvasElement>;
let holder: HTMLDivElement;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  holder = document.createElement('div');
  const canvas = document.createElement('canvas');
  holder.append(canvas);
  document.body.append(holder);
  const gl = { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
  root = createRoot(canvas).configure({ gl: gl as unknown as THREE.WebGLRenderer, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 } });
});
afterEach(async () => {
  await act(async () => root.unmount());
  holder.remove();
  vi.restoreAllMocks();
});

async function draw(node: ReactNode) {
  let state!: ReturnType<ReturnType<typeof root.render>['getState']>;
  await act(async () => {
    state = root.render(node).getState();
  });
  return state;
}

describe('the camera and the names', () => {
  it('fits the land again when the picture changes shape, as when a panel opens beside it', async () => {
    const controls = createRef<never>();
    const request = { id: 1, kind: 'look' as const, box: { x0: -100, x1: 100, z0: -50, z1: 50 }, polar: 0.45, insets: { top: 0, bottom: 0 }, keep: false };
    const limits = { minDistance: 2, maxDistance: 5000 };
    const view = () => <CameraController config={DEFAULT_CONFIG} orbitControlsRef={controls} request={request} reducedMotion limits={limits} />;
    const state = await draw(view());
    const wide = state.camera.position.length();
    await act(async () => state.setSize(200, 800));
    await draw(view());
    expect(state.camera.position.length()).toBeGreaterThan(wide * 1.3);
  });

  it('moves the camera before the names are placed, so they never lag a frame behind', async () => {
    const controls = createRef<never>();
    const limits = { minDistance: 2, maxDistance: 500 };
    const labels = [{ id: 'a', at: [5, 0, 0] as [number, number, number], node: <span>a</span> }];
    const scene = (request: Parameters<typeof CameraController>[0]['request']) => (
      <>
        <SpreadLabels labels={labels} zIndexRange={[1, 0]} />
        <CameraController config={DEFAULT_CONFIG} orbitControlsRef={controls} request={request} reducedMotion={false} limits={limits} />
      </>
    );
    await draw(scene(null));
    const spot = () => (holder.querySelector('[data-label]')!.parentElement!.parentElement as HTMLElement).style.transform;
    const state = await draw(scene({ id: 1, kind: 'preset', preset: 'top' }));
    state.camera.position.set(0, 20, 40);
    state.camera.lookAt(0, 0, 0);
    await draw(scene({ id: 2, kind: 'zoom', factor: 3 }));
    const places: string[] = [];
    for (const frame of [1, 1.05, 1.1]) {
      await act(async () => advance(frame));
      // What the frame shows must be what the camera of that same frame sees.
      const point = new THREE.Vector3(5, 0, 0);
      state.camera.updateMatrixWorld();
      point.project(state.camera);
      const x = ((point.x + 1) / 2) * 360;
      expect(Number(/translate3d\((-?[\d.]+)px/.exec(spot())![1])).toBeCloseTo(x, 0);
      places.push(spot());
    }
    expect(new Set(places).size).toBeGreaterThan(1);
  });
});

const shed = { ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune', birdType: 'broiler' as const, length: 30, width: 7 };
const others = (farm: FarmConfig) => normalizeFarmConfig(farm);
/** Two broiler houses, one with the farmer's own long name, and layers. */
const houses = (over: Partial<FarmConfig> = {}) =>
  others({ ...shed, id: 'h1', others: [{ ...shed, id: 'h2', name: 'Shed by <b>the</b> old well', length: 40, prices: {} }, { ...shed, id: 'h3', birdType: 'layer-floor', prices: {} }], ...over } as FarmConfig);
const named = (farm: FarmConfig) =>
  [farm, ...farm.others!].map(({ id, name, birdType, shedCount, eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem }) => ({ id, name: name ?? birdType, named: Boolean(name), birdType, shedCount, eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem }));

describe('names and what covers the picture', () => {
  it('stay clear of the parts that are covered', async () => {
    const labels = [{ id: 'high', at: [0, 9, 0] as [number, number, number], node: <span>a</span> }, { id: 'low', at: [0, -9, 0] as [number, number, number], node: <span>b</span> }];
    const state = await draw(<SpreadLabels labels={labels} zIndexRange={[1, 0]} clear={{ top: 192, bottom: 192 }} />);
    state.camera.position.set(0, 0, 25);
    state.camera.lookAt(0, 0, 0);
    await act(async () => advance(1));
    const rows = [...holder.querySelectorAll<HTMLElement>('[data-label]')].map((label) => Number(/translate3d\(-?[\d.]+px, ?(-?[\d.]+)px/.exec((label.parentElement!.parentElement as HTMLElement).style.transform)![1]));
    for (const y of rows) {
      expect(y).toBeGreaterThanOrEqual(0.3 * 640);
      expect(y).toBeLessThanOrEqual(0.7 * 640);
    }
  });
});

describe('two houses of one bird', () => {
  const show = async (farm: FarmConfig, onOpenHouse: (id: string) => void, extra: Partial<Parameters<typeof SceneNames>[0]> = {}) => {
    const fit = farm.land ? fitOnLand(farm.land, houseFootprints(farm)) : null;
    drawn = await draw(
      <I18nProvider>
        <SceneNames config={farm} houses={named(farm)} placed={farmYard(farm).placed} fit={fit} whole={false} openedPart={null} onOpenPart={() => {}} onOpenHouse={onOpenHouse} {...extra} />
      </I18nProvider>
    );
  };
  let drawn: Awaited<ReturnType<typeof draw>>;
  const state = () => drawn;
  const button = (id: string) => holder.querySelector<HTMLButtonElement>(`button[data-house="${id}"]`)!;

  it('names each beside the open shed and opens each by its own id', async () => {
    const open = vi.fn();
    await show(houses(), open);
    expect(button('h2')).toHaveTextContent('Shed by <b>the</b> old well · 1 shed');
    expect(button('h2').querySelector('b')).toBeNull();
    expect(button('h3')).toHaveTextContent(/Layer/);
    button('h2').click();
    button('h3').click();
    expect(open.mock.calls).toEqual([['h2'], ['h3']]);
    // The parts of the open shed and the other houses' names share one layer, which keeps them apart.
    expect(holder.querySelectorAll('[data-label="part-roof"], [data-label="h2"]')).toHaveLength(2);
  });

  it('has one building for each other house, found by its id and not its bird', async () => {
    const farm = houses();
    const state = await draw(<OtherSheds placed={farmYard(farm).placed} quality="lite" />);
    const found: string[] = [];
    state.scene.traverse((each) => each.name.startsWith('other-shed-') && found.push(each.name));
    expect(found.sort()).toEqual(['other-shed-h2', 'other-shed-h3']);
    await show(farm, vi.fn());
    expect(button('h2').dataset.testid).toBe('other-shed-h2');
  });

  it('numbers two unnamed houses of one bird, and gives each its own badge', async () => {
    const farm = houses();
    delete farm.others![0].name;
    const alerts = { byHouse: new Map([['h2', { count: 2, level: 'now' as const }], ['h1', { count: 1, level: 'soon' as const }]]), onOpen: vi.fn() };
    await show(farm, vi.fn(), { alerts });
    expect(button('h2')).toHaveTextContent('House 2 · Broiler · 1 shed');
    const badges = [...holder.querySelectorAll<HTMLElement>('[data-testid="shed-alert-broiler"]')];
    expect(badges.map((each) => each.dataset.house).sort()).toEqual(['h1', 'h2']);
  });

  it('on land, names every house and the metres when all of it is looked at, and no parts', async () => {
    const farm = houses({ land: { areaSqm: 20000, lengthM: 200, widthM: 100 } });
    await show(farm, vi.fn(), { whole: true });
    // A wide picture: a phone's has the houses' numbers alone (land-view-fixes).
    await act(async () => state().setSize(1000, 640));
    await show(farm, vi.fn(), { whole: true });
    const ids = [...holder.querySelectorAll<HTMLElement>('[data-label]')].map((each) => each.dataset.label);
    expect(ids).toEqual(expect.arrayContaining(['h1', 'h2', 'h3', 'land-width', 'land-length', 'land-edge']));
    expect(ids.filter((id) => id!.startsWith('part-'))).toEqual([]);
    expect(holder).toHaveTextContent('100 m');
  });
});

describe('the View menu and the words over the picture', () => {
  const width = window.innerWidth;
  afterEach(() => Object.assign(window, { innerWidth: width }));

  beforeEach(() => vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }));
  afterEach(() => vi.unstubAllGlobals());

  function View({ farm }: { farm: FarmConfig }) {
    const controller = useSceneController({ config: farm, isReady: true });
    return (
      <>
        <ViewMenu controller={controller} />
        <ViewWords land={controller.land} onLook={controller.lookAt} />
        <output data-testid="scope">{controller.land.scope}</output>
      </>
    );
  }
  const open = (farm: FarmConfig) => {
    window.localStorage.setItem('farm.locale', 'en');
    render(<I18nProvider><View farm={farm} /></I18nProvider>);
    fireEvent.click(screen.getByTestId('view-menu'));
  };

  it('offers the whole land only when the land is known', () => {
    open(others(shed as FarmConfig));
    expect(screen.queryByTestId('view-land')).toBeNull();
    expect(screen.getByTestId('view-space')).toHaveAccessibleName('Space for birds');
  });

  it('says the birds’ space outside the canvas, with the figure’s source, and takes another broiler age', () => {
    open(others({ ...shed, stockingDensity: 0.7 } as FarmConfig));
    fireEvent.click(screen.getByTestId('view-space'));
    const words = screen.getByTestId('space-words');
    expect(words).toHaveTextContent('Tight: 30% less space than the official figure.');
    expect(words).toHaveTextContent('Official (NABARD): 1 sq ft');
    expect(within(words).getAllByRole('listitem').map((each) => each.textContent)).toContain('TNAU, day 19 to 42: 1.1 sq ft');
    fireEvent.click(within(words).getByRole('button', { name: 'Day 0 to 18' }));
    expect(within(words).getByRole('button', { name: 'Day 0 to 18' })).toHaveAttribute('aria-pressed', 'true');
    expect(words).not.toHaveTextContent('day 19 to 42: 1.1');
    fireEvent.click(within(words).getByRole('button', { name: 'Back to the shed' }));
    expect(screen.getByTestId('scope')).toHaveTextContent('shed');
  });

  it('says how full the land is, how many sheds it cannot draw and how much is short', async () => {
    open(others({ ...shed, shedCount: 4, land: { areaSqm: 1600, lengthM: 40, widthM: 40 } } as FarmConfig));
    // In the usual view the screen says it under the picture (FarmWarnings), so nothing lies over the shed.
    expect(document.body).not.toHaveTextContent(/did not fit|We could not place/);
    fireEvent.click(screen.getByTestId('view-land'));
    const words = screen.getByTestId('land-words');
    expect(words).toHaveTextContent(/Sheds stand on [\d,]+ sq m of 1,600 sq m\./);
    expect(words).toHaveTextContent(/\d+ sheds did not fit\. Only the open one is drawn, beside your land\./);
    await waitFor(() => expect(words).toHaveTextContent(/more land is needed/));
    expect(within(words).queryByRole('button', { name: 'See all your land' })).toBeNull();
  });

  it('is a short bar on a phone: all the words stay readable, and its buttons come with "Details"', () => {
    Object.assign(window, { innerWidth: 360 });
    open(others({ ...shed, stockingDensity: 0.7 } as FarmConfig));
    fireEvent.click(screen.getByTestId('view-space'));
    const words = screen.getByTestId('space-words');
    expect(words).toHaveTextContent('Tight: 30% less space');
    expect(words).toHaveTextContent('Each block beside the shed is for 100 birds.');
    expect(within(words).queryByRole('button', { name: 'All ages' })).toBeNull();
    const more = within(words).getByRole('button', { name: 'Details' });
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    // A phone shows one age's block until another is asked for.
    expect(within(words).getByRole('button', { name: 'Day 19 to 42' })).toHaveAttribute('aria-pressed', 'true');
    expect(words).not.toHaveTextContent('day 0 to 18: 0.5');
    fireEvent.click(within(words).getByRole('button', { name: 'All ages' }));
    expect(words).toHaveTextContent('day 0 to 18: 0.5');
  });

  it('on a phone leaves the warning about sheds to the line under the picture, and still says it to a screen reader', () => {
    Object.assign(window, { innerWidth: 360 });
    open(others({ ...shed, shedCount: 4, land: { areaSqm: 1600, lengthM: 40, widthM: 40 } } as FarmConfig));
    fireEvent.click(screen.getByTestId('view-land'));
    const warning = within(screen.getByTestId('land-words')).getByText(/did not fit/);
    expect(warning.closest('.sr-only')).not.toBeNull();
  });

  it('offers all of a large plot and the way back to its sheds', () => {
    open(others({ ...shed, land: { areaSqm: 404686 } } as FarmConfig));
    fireEvent.click(screen.getByTestId('view-land'));
    const words = () => screen.getByTestId('land-words');
    fireEvent.click(within(words()).getByRole('button', { name: 'See all your land' }));
    fireEvent.click(within(words()).getByRole('button', { name: 'Back to the sheds' }));
    expect(within(words()).getByRole('button', { name: 'See all your land' })).toBeInTheDocument();
  });
});

describe('a farm part opened beside the picture', () => {
  it('is not closed by looking at the floor or the land', async () => {
    const changed = vi.fn();
    let lookAt!: (scope: 'space') => void;
    function Probe() {
      lookAt = useSceneController({ config: others(shed as FarmConfig), isReady: true, selectedPart: null, onSelectedPartChange: changed }).lookAt;
      return null;
    }
    render(<I18nProvider><Probe /></I18nProvider>);
    await act(async () => lookAt('space'));
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('leaving the birds out of the picture', () => {
  it('frees the flock’s own buffers, not only its shapes', async () => {
    const layout = buildShedLayout({ length: 14, width: 7, eavesHeight: 2.1, ridgeHeight: 3.5, roofType: 'gable' });
    const interior = buildInteriorLayout({ length: 14, width: 7, birdType: 'broiler', feedingSystem: 'manual', cageTiers: 3, birds: 1054, quality: 'high' });
    const state = await draw(<BirdFlock layout={layout} interior={interior} quality="high" />);
    const flock: THREE.InstancedMesh[] = [];
    state.scene.traverse((each) => (each as THREE.InstancedMesh).isInstancedMesh && flock.push(each as THREE.InstancedMesh));
    expect(flock).toHaveLength(3);
    const freed = vi.fn();
    for (const mesh of flock) mesh.addEventListener('dispose' as never, freed);
    await draw(null);
    expect(freed).toHaveBeenCalledTimes(3);
  });
});
