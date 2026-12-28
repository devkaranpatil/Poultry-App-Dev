/** Fix round 2 of the 3D land and space views: the farmer's own turn and zoom, numbers on a phone, the guide's bar. */
import type { ReactNode } from 'react';
import { act, fireEvent, renderHook } from '@testing-library/react';
import { advance, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraController } from '@/components/farm/CameraController';
import { mainRow, pinLabels, plotInScene } from '@/components/farm/scene/birdSpace';
import { SceneNames, type NamedHouse } from '@/components/farm/scene/SceneNames';
import { useLandViews } from '@/components/farm/scene/useLandViews';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { I18nProvider } from '@/context/I18nContext';
import { houseLabel } from '@/lib/farmLand';
import { farmYard } from '@/lib/farmYard';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

extend(THREE as never);

const farm = (over: Partial<FarmConfig> = {}) => normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune', birdType: 'broiler', length: 20, width: 7.6, ...over });
const wrap = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

const HEIGHT = 400;
let root: ReconcilerRoot<HTMLCanvasElement>;
let holder: HTMLDivElement;
beforeEach(() => {
  holder = document.createElement('div');
  document.body.appendChild(holder);
  const canvas = document.createElement('canvas');
  holder.appendChild(canvas);
  const noop = () => {};
  const gl = { render: noop, setPixelRatio: noop, setSize: noop, setAnimationLoop: noop, domElement: canvas, shadowMap: {}, xr: { addEventListener: noop, removeEventListener: noop } };
  root = createRoot(canvas);
  root.configure({ frameloop: 'never', size: { width: 360, height: HEIGHT, top: 0, left: 0 }, camera: { fov: 45, far: 1e5 }, gl: gl as unknown as THREE.WebGLRenderer });
});
afterEach(async () => {
  await act(async () => root.unmount());
  holder.remove();
});

type State = ReturnType<ReturnType<typeof root.render>['getState']>;

describe("the farmer's own turn and zoom", () => {
  const box = { x0: -25, x1: 25, z0: -50, z1: 50 };
  const limits = { minDistance: 2, maxDistance: 5000 };
  const insets = { top: 128, bottom: 80 };
  const look = (id: number, over: object = {}) => ({ id, kind: 'look' as const, box, polar: 0.45, azimuth: -Math.PI / 2, insets, keep: false, ...over });
  /** What an edit sends: the same view looked at again, a step longer. */
  const edit = (id: number, over: object = {}) => look(id, { keep: true, box: { ...box, z1: 52 }, ...over });

  let camera: THREE.PerspectiveCamera;
  const listeners: Record<string, Set<() => void>> = { start: new Set(), end: new Set() };
  const controls = {
    target: new THREE.Vector3(),
    update: () => camera?.lookAt(controls.target),
    addEventListener: (type: string, each: () => void) => listeners[type]?.add(each),
    removeEventListener: (type: string, each: () => void) => listeners[type]?.delete(each),
  };
  const ref = { current: controls } as never;
  beforeEach(() => {
    controls.target.set(0, 0, 0);
    Object.values(listeners).forEach((set) => set.clear());
    camera = undefined as never;
  });

  const draw = async (request: object): Promise<State> => {
    let state!: State;
    await act(async () => {
      state = root.render(<CameraController config={DEFAULT_CONFIG} orbitControlsRef={ref} request={request as never} reducedMotion limits={limits} />).getState();
    });
    camera = state.camera as THREE.PerspectiveCamera;
    camera.updateMatrixWorld();
    return state;
  };
  const resize = async (request: object, width: number) => {
    const state = await draw(request);
    await act(async () => state.setSize(width, HEIGHT));
    return draw(request);
  };
  const fire = (type: 'start' | 'end') => act(async () => listeners[type].forEach((each) => each()));
  const around = () => new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const move = (change: (at: THREE.Spherical) => void) => {
    const at = around();
    change(at);
    camera.position.setFromSpherical(at).add(controls.target);
    controls.update();
    camera.updateMatrixWorld();
  };
  /** A sideways drag of this many pixels, as the orbit controls turn it. */
  const turn = (px: number) => move((at) => void (at.theta -= (2 * Math.PI * px) / HEIGHT));
  const drag = async (px: number) => {
    await fire('start');
    turn(px);
    await fire('end');
  };
  const allSeen = (b = box, edge = 1.0001) =>
    [b.x0, b.x1].every((x) =>
      [b.z0, b.z1].every((z) => {
        const at = new THREE.Vector3(x, 0, z).project(camera);
        return Math.abs(at.x) <= edge && Math.abs(at.y) <= edge;
      })
    );

  it.each([8, 15, 25, 200])('keeps the angle of a %i px drag through an edit, with all the box in sight', async (px) => {
    await draw(look(1));
    await draw(look(1));
    await drag(px);
    const { theta, phi } = around();
    await draw(edit(2));
    expect(around().theta).toBeCloseTo(theta, 3);
    expect(around().phi).toBeCloseTo(phi, 3);
    expect(allSeen({ ...box, z1: 52 })).toBe(true);
  });

  it('keeps the angle through an edit and the undo of it, and through the next edit', async () => {
    await draw(look(1));
    await drag(25);
    const { theta } = around();
    await draw(edit(2, { box: { ...box, z1: 150 } }));
    await draw(look(3, { keep: true }));
    await draw(edit(4));
    expect(around().theta).toBeCloseTo(theta, 3);
    expect(allSeen({ ...box, z1: 52 })).toBe(true);
  });

  it('fits from that angle when the picture changes size', async () => {
    await draw(look(1));
    await drag(25);
    const { theta } = around();
    await resize(look(1), 260);
    expect(around().theta).toBeCloseTo(theta, 3);
    expect(allSeen()).toBe(true);
  });

  it('never fits during a drag, but when it ends', async () => {
    await draw(look(1));
    await fire('start');
    turn(25);
    const held = camera.position.toArray();
    await draw(edit(2, { box: { ...box, z1: 400 } }));
    expect(camera.position.toArray()).toEqual(held);
    const { theta } = around();
    await fire('end');
    await draw(edit(2, { box: { ...box, z1: 400 } }));
    expect(around().theta).toBeCloseTo(theta, 3);
    expect(allSeen({ ...box, z1: 400 })).toBe(true);
  });

  /** The wheel or two fingers: the camera comes to this share of its distance. */
  const zoom = async (share: number) => {
    await fire('start');
    move((at) => void (at.radius *= share));
    await fire('end');
  };
  const larger = { x0: -100, x1: 100, z0: -200, z1: 200 };

  it('drops one notch of the wheel when a narrower picture would cut the land', async () => {
    await draw(look(1));
    await zoom(0.95);
    // At most a hair over the edge: the tight fit leaves a notch no more room than that.
    expect(allSeen(box, 1.03)).toBe(true);
    await resize(look(1), 260);
    expect(allSeen()).toBe(true);
  });

  it.each([
    ['one notch of the wheel', 0.95],
    ['a small pinch', 0.9],
    ['a deep zoom', 0.4],
  ])('fits larger land again after %s, from the same angle', async (_, share) => {
    await draw(look(1));
    await drag(25);
    await zoom(share);
    const { theta } = around();
    await draw(edit(2, { box: larger }));
    expect(allSeen(larger)).toBe(true);
    expect(around().theta).toBeCloseTo(theta, 3);
  });

  it('keeps a deep zoom through an edit that does not move the ground, and through a new picture size', async () => {
    await draw(look(1));
    await zoom(0.4);
    expect(allSeen()).toBe(false);
    const zoomed = camera.position.toArray();
    await draw(edit(2, { box }));
    expect(camera.position.toArray()).toEqual(zoomed);
    await resize(edit(2, { box }), 260);
    expect(camera.position.toArray()).toEqual(zoomed);
  });

  it('keeps a deep zoom on a shed at the edge through length steps, each of which shifts the ground a little', async () => {
    await draw(look(1));
    // Slid to the low corner and past it, where the first shed stands, then zoomed in.
    await fire('start');
    const by = new THREE.Vector3(box.x0 - 2, 0, box.z0 - 2).sub(controls.target);
    controls.target.add(by);
    camera.position.add(by);
    controls.update();
    await fire('end');
    await zoom(0.4);
    const zoomed = camera.position.toArray();
    // Twelve steps move it further than one change may: each is measured from the one before.
    for (let step = 1; step <= 12; step += 1) {
      await draw(edit(step + 1, { box: { ...box, z0: box.z0 - step / 2, z1: box.z1 - step / 2 } }));
      expect(camera.position.toArray()).toEqual(zoomed);
    }
    await draw(edit(14, { box: larger }));
    expect(allSeen(larger)).toBe(true);
  });

  it('keeps a deep zoom while the built corner of large land grows by a step', async () => {
    await draw(look(1));
    await zoom(0.4);
    const zoomed = camera.position.toArray();
    await draw(edit(2, { box: { ...box, z1: box.z1 + 0.5 } }));
    expect(camera.position.toArray()).toEqual(zoomed);
  });

  it('does not keep a zoom through an edit that moves the ground, though all of it would be seen', async () => {
    await draw(look(1));
    await zoom(0.4);
    await draw(edit(2, { box: { x0: -5, x1: 5, z0: -10, z1: 10 } }));
    expect(allSeen({ x0: -5, x1: 5, z0: -10, z1: 10 })).toBe(true);
    const fitted = around().radius;
    await draw(look(3, { box: { x0: -5, x1: 5, z0: -10, z1: 10 } }));
    expect(around().radius).toBeCloseTo(fitted, 3);
  });

  it('goes to a named view from a turned camera, and leaves the land alone after', async () => {
    await draw(look(1));
    await drag(200);
    const turned = camera.position.toArray();
    const preset = { id: 2, kind: 'preset' as const, preset: 'auto' as const };
    await draw(preset);
    const home = camera.position.toArray();
    expect(home).not.toEqual(turned);
    await resize(preset, 260);
    expect(camera.position.toArray()).toEqual(home);
  });

  it('takes the default angle when the view is opened again', async () => {
    await draw(look(1));
    const first = around().theta;
    await drag(200);
    await draw(look(2, { keep: false }));
    expect(around().theta).toBeCloseTo(first, 3);
  });

  it('takes the new side of an edited land while the farmer has not turned', async () => {
    await draw(look(1));
    await draw(edit(2, { azimuth: 0 }));
    expect(around().theta).toBeCloseTo(0, 3);
  });
});

const ten = () =>
  farm({
    shedCount: 2,
    length: 45,
    land: { areaSqm: 48600, lengthM: 180, widthM: 270 },
    others: Array.from({ length: 9 }, (_, i) => ({ ...farm({ length: 45, shedCount: 2 }), id: `h${i + 2}`, prices: {} })),
  });
const named = (config: FarmConfig): NamedHouse[] =>
  houses(config).map((house) => ({ ...config, ...[config, ...(config.others ?? [])].find((each) => each.id === house.id)!, name: houseLabel(config, house.id, (_, vars) => `House ${vars?.n}`), named: false }));

describe('numbers on the houses of a phone picture of all the land', () => {
  const show = async (config: FarmConfig, onOpenHouse = vi.fn()) => {
    const fit = fitOnLand(config.land!, houseFootprints(config));
    let state!: State;
    await act(async () => {
      state = root.render(
        <I18nProvider>
          <SceneNames config={config} houses={named(config)} placed={farmYard(config).placed} fit={fit} whole openedPart={null} onOpenHouse={onOpenHouse} />
        </I18nProvider>
      ).getState();
    });
    // All the plot in view, from straight above.
    state.camera.position.set(0, 420, 0.01);
    state.camera.lookAt(0, 0, 0);
    state.camera.updateMatrixWorld();
    await act(async () => advance(1));
    return { state, fit, onOpenHouse };
  };
  const at = (id: string) => {
    const spot = holder.querySelector(`[data-label="${id}"]`)!.parentElement!.parentElement as HTMLElement;
    const [, x, y] = /translate3d\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(spot.style.transform)!;
    return { x: Number(x), y: Number(y) };
  };

  it('puts each number on its own house, with no line, and none on another number', async () => {
    const config = ten();
    const { state, fit } = await show(config);
    const place = plotInScene(fit, config.id);
    for (const house of named(config)) {
      const row = mainRow(fit.placed.filter((shed) => shed.houseId === house.id))!;
      const seen = [row.x0, row.x1].flatMap((x) =>
        [row.z0, row.z1].map((z) => {
          const p = new THREE.Vector3(x + place.x, house.ridgeHeight, z + place.z).project(state.camera);
          return { x: ((p.x + 1) / 2) * 360, y: ((1 - p.y) / 2) * HEIGHT };
        })
      );
      const here = at(house.id);
      expect(here.x).toBeGreaterThanOrEqual(Math.min(...seen.map((p) => p.x)) - 0.5);
      expect(here.x).toBeLessThanOrEqual(Math.max(...seen.map((p) => p.x)) + 0.5);
      expect(here.y).toBeGreaterThanOrEqual(Math.min(...seen.map((p) => p.y)) - 0.5);
      expect(here.y).toBeLessThanOrEqual(Math.max(...seen.map((p) => p.y)) + 0.5);
      const line = holder.querySelector<HTMLElement>(`[data-label="${house.id}"] > span[aria-hidden]`)!;
      expect(parseFloat(line.style.width || '0')).toBeLessThan(1);
    }
    const button = holder.querySelector<HTMLElement>('[data-testid="land-house-h2"]')!;
    expect(button).toHaveAccessibleName('2. House 2, 2 sheds');
    expect(button.firstElementChild!.className).toContain('h-7');
  });

  it('gives a tap to the house whose number is nearest', async () => {
    const { onOpenHouse } = await show(ten());
    const centres: Record<string, number> = { h2: 100, h3: 130 };
    for (const [id, x] of Object.entries(centres)) {
      holder.querySelector<HTMLElement>(`[data-testid="land-house-${id}"]`)!.getBoundingClientRect = () => ({ left: x - 22, top: 78, width: 44, height: 44 }) as DOMRect;
    }
    for (const other of holder.querySelectorAll<HTMLElement>('[data-pinned]')) {
      if (!centres[other.dataset.testid!.replace('land-house-', '')]) other.getBoundingClientRect = () => ({ left: 900, top: 900, width: 44, height: 44 }) as DOMRect;
    }
    fireEvent.click(holder.querySelector('[data-testid="land-house-h3"]')!, { detail: 1, clientX: 108, clientY: 100 });
    expect(onOpenHouse.mock.calls).toEqual([['h2']]);
    // A key press has no place of its own.
    fireEvent.click(holder.querySelector('[data-testid="land-house-h3"]')!, { detail: 0 });
    expect(onOpenHouse).toHaveBeenLastCalledWith('h3');
  });

  it('leaves one to three houses as they were', async () => {
    const config = ten();
    await show({ ...config, others: config.others!.slice(0, 2) });
    expect(holder.querySelector('[data-pinned]')).toBeNull();
  });
});

describe('numbers on houses that are very large on the screen', () => {
  it('are placed at once, when the camera is close', () => {
    const houses = Array.from({ length: 10 }, () => ({ x0: -4000, x1: 4000, y0: -3000, y1: 3000 }));
    const started = performance.now();
    const spots = pinLabels(houses);
    expect(performance.now() - started).toBeLessThan(100);
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(30);
  });
});

describe('where numbers on houses go', () => {
  /** As it was first written: every place sorted by its distance from the middle, the roomiest and nearest taken. */
  const sorted = (houses: Array<{ x0: number; x1: number; y0: number; y1: number }>) => {
    const done: Array<{ x: number; y: number }> = [];
    for (const { x0, x1, y0, y1 } of houses) {
      const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      const room = (at: { x: number; y: number }) => Math.min(30, ...done.map((other) => Math.hypot(other.x - at.x, other.y - at.y)));
      const away = (at: { x: number; y: number }) => Math.hypot(at.x - middle.x, at.y - middle.y);
      const steps = (from: number, to: number, round: number) => {
        const [low, high] = [Math.max(from, round - 60), Math.min(to, round + 60)];
        return Array.from({ length: Math.ceil((high - low) / 3) + 1 }, (_, i) => Math.min(low + i * 3, high));
      };
      const places = [middle, ...steps(x0, x1, middle.x).flatMap((x) => steps(y0, y1, middle.y).map((y) => ({ x, y })))].sort((a, b) => away(a) - away(b));
      done.push(places.reduce((best, at) => (room(at) > room(best) ? at : best)));
    }
    return done;
  };
  /** Ten houses whose numbers have room in the middle, and ten that stand on one another. */
  const spread = Array.from({ length: 10 }, (_, i) => ({ x0: i * 100, x1: i * 100 + 90, y0: 0, y1: 200 }));
  const heaped = Array.from({ length: 10 }, (_, i) => ({ x0: i * 7, x1: i * 7 + 80 + (i % 3) * 40, y0: (i % 4) * 9, y1: (i % 4) * 9 + 14 + (i % 2) * 60 }));

  it.each([
    ['apart', spread],
    ['on one another', heaped],
  ])('is as it was (houses %s)', (_, houses) => {
    expect(pinLabels(houses)).toEqual(sorted(houses));
  });

  it('takes no search where the middle of each house is free', () => {
    const started = performance.now();
    for (let frame = 0; frame < 300; frame += 1) pinLabels(spread);
    expect(performance.now() - started).toBeLessThan(150);
  });
});

describe("the guide's bar on a laptop", () => {
  it('is counted among what covers the picture', () => {
    const request = vi.fn();
    const view = renderHook(() => useLandViews(farm({ land: { areaSqm: 20000, lengthM: 200, widthM: 100 } }), request, 'high', false), { wrapper: wrap });
    act(() => view.result.current.setScope('land'));
    expect(request.mock.calls.at(-1)![0].insets.bottom).toBeGreaterThanOrEqual(80);
  });
});


describe('the land taken away while a view is open', () => {
  const land = farm({ land: { areaSqm: 100 * 4046.86 } });
  const bare = farm();
  const open = (scope: 'land' | 'space') => {
    const view = renderHook(({ config }) => useSceneController({ config, isReady: true }), { wrapper: wrap, initialProps: { config: land } });
    act(() => view.result.current.lookAt(scope));
    return view;
  };

  it('closes the whole land view and sends the camera back to the shed; the undo stays there', () => {
    const view = open('land');
    expect(view.result.current.cameraRequest).toMatchObject({ kind: 'look' });
    view.rerender({ config: bare });
    const request = view.result.current.cameraRequest;
    expect(request).toMatchObject({ kind: 'preset', preset: 'auto' });
    expect(view.result.current.land.scope).toBe('shed');
    view.rerender({ config: land });
    expect(view.result.current.land.scope).toBe('shed');
    expect(view.result.current.cameraRequest).toBe(request);
  });

  it('moves nothing in the space view, which needs no land', () => {
    const view = open('space');
    const request = view.result.current.cameraRequest;
    view.rerender({ config: bare });
    expect(view.result.current.land.scope).toBe('space');
    expect(view.result.current.cameraRequest).toBe(request);
  });

  it('moves nothing when no view of the land is open', () => {
    const view = renderHook(({ config }) => useSceneController({ config, isReady: true }), { wrapper: wrap, initialProps: { config: land } });
    const request = view.result.current.cameraRequest;
    view.rerender({ config: bare });
    expect(view.result.current.cameraRequest).toBe(request);
  });
});
