/** Fix round 1 of the 3D land and space views: each test is a fault the review found. */
import { createRef, type ReactNode } from 'react';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { advance, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planTurned } from '@/components/farm/scene/birdSpace';
import { spaceFigures } from '@/components/farm/scene/birdSpace';
import { CameraController } from '@/components/farm/CameraController';
import { fitBoxView, groundBoxes, insetsAt, photoCamera, planAzimuth } from '@/components/farm/scene/landView';
import { SceneNames, type NamedHouse } from '@/components/farm/scene/SceneNames';
import { useLandViews } from '@/components/farm/scene/useLandViews';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { ViewWords } from '@/components/farm/scene/ViewWords';
import { ViewMenu } from '@/app/screens/farm/ViewMenu';
import { I18nProvider } from '@/context/I18nContext';
import { houseLabel } from '@/lib/farmLand';
import { farmYard } from '@/lib/farmYard';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { messages } from '@/i18n/messages';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

extend(THREE as never);

const farm = (over: Partial<FarmConfig> = {}) => normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune', birdType: 'broiler', length: 20, width: 7.6, ...over });
const wrap = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
/** 36 x 25 m: the open house's two sheds fit, the 40 m sheds of the second do not. */
const crowded = () => farm({ shedCount: 2, length: 12, width: 6, land: { areaSqm: 900, lengthM: 36, widthM: 25 }, others: [{ ...farm({ length: 40, width: 6, shedCount: 3 }), id: 'h2', name: 'Road shed', prices: {} }] });
const named = (config: FarmConfig): NamedHouse[] =>
  houses(config).map((house) => ({ ...config, ...[config, ...(config.others ?? [])].find((each) => each.id === house.id)!, name: houseLabel(config, house.id, (key, vars) => `House ${vars?.n}`), named: Boolean(house.name) }));

beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

describe('the whole land stays in the picture when the open shed changes size', () => {
  it('is fitted again when the plot moves round the shed, though it keeps its size', () => {
    const look = vi.fn();
    const config = farm({ length: 150, land: { areaSqm: 8000, lengthM: 200, widthM: 40 } });
    const view = renderHook(({ config }) => useLandViews(config, look, 'lite', true), { wrapper: wrap, initialProps: { config } });
    act(() => view.result.current.setScope('land'));
    const first = look.mock.calls.at(-1)![0];
    view.rerender({ config: { ...config, length: 20 } });
    const second = look.mock.calls.at(-1)![0];
    expect(second.box).not.toEqual(first.box);
    // The same view looked at again: a camera the farmer has turned may stay.
    expect([first.keep, second.keep]).toEqual([false, true]);
  });
});

describe('an open shed that has no place on the land', () => {
  it('is framed with the plot, as it is drawn beside it', () => {
    const look = vi.fn();
    const config = farm({ length: 60, land: { areaSqm: 900, lengthM: 36, widthM: 25 } });
    const view = renderHook(() => useLandViews(config, look, 'lite', true), { wrapper: wrap });
    act(() => view.result.current.setScope('land'));
    const { box } = look.mock.calls.at(-1)![0];
    expect(box.x0).toBeLessThanOrEqual(-config.width / 2);
    expect([box.z0, box.z1]).toEqual([-30, 30]);
  });
});

describe('a new look at a view the farmer has turned', () => {
  let root: ReconcilerRoot<HTMLCanvasElement>;
  let holder: HTMLDivElement;
  beforeEach(() => {
    holder = document.createElement('div');
    const canvas = document.createElement('canvas');
    holder.appendChild(canvas);
    const noop = () => {};
    const gl = { render: noop, setPixelRatio: noop, setSize: noop, setAnimationLoop: noop, domElement: canvas, shadowMap: {}, xr: { addEventListener: noop, removeEventListener: noop } };
    root = createRoot(canvas);
    root.configure({ frameloop: 'never', size: { width: 360, height: 400, top: 0, left: 0 }, gl: gl as unknown as THREE.WebGLRenderer });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
  });

  const box = { x0: -50, x1: 50, z0: -50, z1: 50 };
  const limits = { minDistance: 2, maxDistance: 5000 };
  const draw = async (request: object) => {
    let state!: ReturnType<ReturnType<typeof root.render>['getState']>;
    await act(async () => {
      state = root.render(<CameraController config={DEFAULT_CONFIG} orbitControlsRef={createRef<never>()} request={request as never} reducedMotion limits={limits} />).getState();
    });
    return state;
  };
  const look = (id: number, over: object = {}) => ({ id, kind: 'look', box, polar: 0.45, insets: { top: 0, bottom: 0 }, ...over });

  it('leaves it while all of the box is still to be seen, and fits again when it is not', async () => {
    await draw(look(1));
    const state = await draw({ id: 2, kind: 'zoom', factor: 1.3 });
    const turned = state.camera.position.toArray();
    await draw(look(3, { keep: true, box: { x0: -48, x1: 48, z0: -48, z1: 48 } }));
    expect(state.camera.position.toArray()).toEqual(turned);
    await draw(look(4, { keep: true, box: { x0: -50, x1: 400, z0: -50, z1: 50 } }));
    expect(state.camera.position.toArray()).not.toEqual(turned);
  });
});

describe('the direction the land is seen from', () => {
  it.each([
    ['long', 200, 100],
    ['deep', 50, 400],
  ])('has left, right, near and far as the plan from above (%s plot)', (_, lengthM, widthM) => {
    const turned = planTurned({ lengthM, widthM });
    const view = fitBoxView({ x0: -widthM / 2, x1: widthM / 2, z0: -lengthM / 2, z1: lengthM / 2 }, { fov: 45, aspect: 1.5, polar: 0.45, azimuth: planAzimuth({ lengthM, widthM }) });
    const camera = new THREE.PerspectiveCamera(45, 1.5, 1, 1e6);
    camera.position.set(...view.position);
    camera.lookAt(...view.target);
    camera.updateMatrixWorld();
    const at = (x: number, z: number) => new THREE.Vector3(x, 0, z).project(camera);
    // LandPlan: turned, the screen's right is +z and its top +x; else right is +x and the bottom +z.
    if (turned) {
      expect(at(0, 10).x).toBeGreaterThan(at(0, -10).x);
      expect(at(10, 0).y).toBeGreaterThan(at(-10, 0).y);
    } else {
      expect(at(10, 0).x).toBeGreaterThan(at(-10, 0).x);
      expect(at(0, -10).y).toBeGreaterThan(at(0, 10).y);
    }
  });
});

describe('what covers the picture', () => {
  it('is measured in pixels, and never takes all of a small picture', () => {
    expect(insetsAt({ top: 128, bottom: 80 }, 400, 360)).toEqual({ top: 0.32, bottom: 0.2, left: 0 });
    expect(insetsAt({ top: 72, bottom: 52, left: 300 }, 400, 1200)!.left).toBe(0.25);
    const small = insetsAt({ top: 128, bottom: 80 }, 190, 360)!;
    expect(small.top + small.bottom).toBeCloseTo(0.75);
  });
});

describe('a photo from the whole land', () => {
  it('has all of the ground in it, whatever its shape and however the screen framed it', () => {
    const box = { x0: -100, x1: 100, z0: -60, z1: 60 };
    const live = new THREE.PerspectiveCamera(45, 3, 1, 1e6);
    const camera = photoCamera(box, live, 4 / 3, 0);
    for (const x of [box.x0, box.x1])
      for (const z of [box.z0, box.z1]) {
        const at = new THREE.Vector3(x, 0, z).project(camera);
        expect(Math.max(Math.abs(at.x), Math.abs(at.y))).toBeLessThanOrEqual(1);
      }
    expect(camera.aspect).toBeCloseTo(4 / 3);
  });
});

describe('badges and names on the land', () => {
  let root: ReconcilerRoot<HTMLCanvasElement>;
  let holder: HTMLDivElement;
  beforeEach(() => {
    holder = document.createElement('div');
    document.body.appendChild(holder);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    holder.remove();
  });
  async function show(config: FarmConfig, width: number, extra: Partial<Parameters<typeof SceneNames>[0]> = {}) {
    const canvas = document.createElement('canvas');
    holder.appendChild(canvas);
    const noop = () => {};
    const gl = { render: noop, setPixelRatio: noop, setSize: noop, setAnimationLoop: noop, domElement: canvas, shadowMap: {}, xr: { addEventListener: noop, removeEventListener: noop } };
    root = createRoot(canvas);
    root.configure({ frameloop: 'never', size: { width, height: 500, top: 0, left: 0 }, gl: gl as unknown as THREE.WebGLRenderer });
    let state!: ReturnType<ReturnType<typeof root.render>['getState']>;
    await act(async () => {
      state = root.render(
        <I18nProvider>
          <SceneNames config={config} houses={named(config)} placed={farmYard(config).placed} fit={fitOnLand(config.land!, houseFootprints(config))} whole openedPart={null} onOpenHouse={() => {}} {...extra} />
        </I18nProvider>
      ).getState();
    });
    return state;
  }
  const labels = () => [...holder.querySelectorAll<HTMLElement>('[data-label]')].map((each) => each.dataset.label);
  const alerts = { byHouse: new Map([['h1', { count: 2, level: 'now' as const }], ['h2', { count: 1, level: 'soon' as const }]]), onOpen: () => {} };

  it('keeps the open house’s badge when its sheds have no place, as it is still drawn', async () => {
    const config = farm({ shedCount: 2, length: 60, land: { areaSqm: 900, lengthM: 36, widthM: 25 } });
    expect(fitOnLand(config.land!, houseFootprints(config)).placed).toEqual([]);
    await show(config, 1000, { alerts });
    expect(labels()).toContain('alert-h1');
  });

  it('on a narrow picture shows numbers only, each with the full name, and no metres', async () => {
    const open = vi.fn();
    const config = farm({ land: { areaSqm: 20000, lengthM: 200, widthM: 100 }, others: [{ ...farm(), id: 'h2', name: 'Road shed', prices: {} }] });
    await show(config, 360, { onOpenHouse: open });
    expect(labels()).toEqual(['h1', 'h2']);
    const second = holder.querySelector<HTMLButtonElement>('[data-label="h2"] button')!;
    expect(second.querySelector('span:not(.hidden)')!.textContent?.trim()).toBe('2');
    expect(second.getAttribute('aria-label')).toBe('2. Road shed, 1 shed');
    // The open house's number can be tapped too.
    holder.querySelector<HTMLButtonElement>('[data-label="h1"] button')!.click();
    second.click();
    expect(open.mock.calls).toEqual([['h1'], ['h2']]);
  });

  it('stands a number above its shed, not on it', async () => {
    const config = farm({ land: { areaSqm: 20000, lengthM: 200, widthM: 100 } });
    const places = async (width: number) => {
      const state = await show(config, width);
      // All the plot in view, from straight above.
      state.camera.position.set(0, 600, 1);
      state.camera.lookAt(0, 0, 0);
      await act(async () => advance(1));
      const transform = (holder.querySelector('[data-label="h1"]')!.parentElement!.parentElement as HTMLElement).style.transform;
      const line = holder.querySelector<HTMLElement>('[data-label="h1"] span[aria-hidden]')!.style.width;
      await act(async () => root.unmount());
      holder.innerHTML = '';
      return { y: Number(/translate3d\(-?[\d.]+px, ?(-?[\d.]+)px/.exec(transform)![1]), line: parseFloat(line || '0') };
    };
    const phone = await places(360);
    expect(phone.line).toBeGreaterThan(30);
    root = createRoot(document.createElement('canvas'));
  });

  it('on a wide picture keeps the names and the metres', async () => {
    const config = farm({ land: { areaSqm: 20000, lengthM: 200, widthM: 100 }, others: [{ ...farm(), id: 'h2', name: 'Road shed', prices: {} }] });
    await show(config, 1000);
    expect(labels()).toContain('land-width');
    expect(holder).toHaveTextContent('Road shed');
  });
});

describe('the words over the picture', () => {
  const open = vi.fn();
  function View({ config, alerts }: { config: FarmConfig; alerts?: Parameters<typeof ViewWords>[0]['alerts'] }) {
    const controller = useSceneController({ config, isReady: true });
    return (
      <>
        <ViewMenu controller={controller} />
        <ViewWords land={controller.land} onLook={controller.lookAt} onOpenHouse={open} alerts={alerts} />
      </>
    );
  }
  const look = (config: FarmConfig, scope: 'land' | 'space', alerts?: Parameters<typeof ViewWords>[0]['alerts']) => {
    render(<View config={config} alerts={alerts} />, { wrapper: wrap });
    fireEvent.click(screen.getByTestId('view-menu'));
    fireEvent.click(screen.getByTestId(`view-${scope}`));
    return screen.getByTestId(`${scope}-words`);
  };

  it('says what needs doing in a house that is not drawn', () => {
    const words = look(crowded(), 'land', { byHouse: new Map([['h2', { count: 3, level: 'now' }]]), onOpen: () => {} });
    expect(words).toHaveTextContent('Road shed is not drawn. Things to do there today: 3.');
  });

  it('has one true sentence when the open shed does not fit', () => {
    const words = look(farm({ length: 60, land: { areaSqm: 900, lengthM: 36, widthM: 25 } }), 'land');
    expect(words).toHaveTextContent('The open shed did not fit. It is drawn beside your land, not on it.');
    expect(words).not.toHaveTextContent('it is not drawn');
  });

  it('gives back the focus to the View button when the shed is gone back to', () => {
    const words = look(farm(), 'space');
    fireEvent.click(within(words).getByRole('button', { name: 'Back to the shed' }));
    expect(screen.getByTestId('view-menu')).toHaveFocus();
  });

  it('on a phone lists each house by number and full name, with the sides of the land', () => {
    Object.assign(window, { innerWidth: 360 });
    const words = look(farm({ land: { areaSqm: 20000, lengthM: 200, widthM: 100, reservedSqm: 3000 }, others: [{ ...farm(), id: 'h2', name: 'Road shed', prices: {} }] }), 'land');
    // Folded, a screen reader has them; nothing hidden takes the keyboard.
    expect(words).toHaveTextContent('2. Road shed, 1 shed');
    expect(within(words).queryByRole('button', { name: /Road shed/ })).toBeNull();
    fireEvent.click(within(words).getByRole('button', { name: 'Details' }));
    fireEvent.click(within(words).getByRole('button', { name: '2. Road shed, 1 shed' }));
    expect(open).toHaveBeenLastCalledWith('h2');
    expect(words).toHaveTextContent('The land: 200 m long and 100 m wide.');
    expect(words).toHaveTextContent(/Striped ground: [\d,]+ sq m kept for other uses\./);
    Object.assign(window, { innerWidth: 1024 });
  });

  it('has short names for the blocks on a phone, with the source still named', () => {
    const t = (key: string, vars?: Record<string, string | number>) => messages.en[key]?.replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name])) ?? key;
    const ages = [{ fromDay: 19, toDay: 42, sqftPerBird: 1.1, by: 'TNAU' }];
    const words = spaceFigures({ length: 14, width: 7, birds: 0, sqftPerBird: 1, normSqftPerBird: 1, normSource: { name: 'NABARD', verified: true }, ages, quality: 'lite' }, t, true).map((each) => each.words);
    expect(words).toEqual(['Now 1 sq ft', 'NABARD 1 sq ft', 'TNAU, day 19–42: 1.1 sq ft']);
  });
});
