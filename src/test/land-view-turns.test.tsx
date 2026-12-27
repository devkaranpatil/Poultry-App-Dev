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
  const allSeen = (b = box) =>
    [b.x0, b.x1].every((x) =>
      [b.z0, b.z1].every((z) => {
        const at = new THREE.Vector3(x, 0, z).project(camera);
        return Math.abs(at.x) <= 1.0001 && Math.abs(at.y) <= 1.0001;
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

  it('keeps a zoom at an edit while what is looked at is still on the box', async () => {
    await draw(look(1));
    await fire('start');
    move((at) => void (at.radius *= 0.5));
    await fire('end');
    const zoomed = camera.position.toArray();
    await draw(edit(2));
    expect(camera.position.toArray()).toEqual(zoomed);
    // What was looked at is no longer on the box: all of it is shown again.
    await draw(edit(3, { box: { x0: 500, x1: 550, z0: 500, z1: 550 } }));
    expect(allSeen({ x0: 500, x1: 550, z0: 500, z1: 550 })).toBe(true);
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

describe("the guide's bar on a laptop", () => {
  it('is counted among what covers the picture', () => {
    const request = vi.fn();
    const view = renderHook(() => useLandViews(farm({ land: { areaSqm: 20000, lengthM: 200, widthM: 100 } }), request, 'high', false), { wrapper: wrap });
    act(() => view.result.current.setScope('land'));
    expect(request.mock.calls.at(-1)![0].insets.bottom).toBeGreaterThanOrEqual(80);
  });
});

