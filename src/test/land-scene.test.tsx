import type { ReactNode } from 'react';
import { act, advance, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BirdSpaceFloor } from '@/components/farm/scene/BirdSpaceFloor';
import { LandGround } from '@/components/farm/scene/LandGround';
import { LandSheds } from '@/components/farm/scene/LandSheds';
import { BROILER_SPACE_BY_AGE, spaceFigures, spaceWords } from '@/components/farm/scene/birdSpace';
import { I18nProvider, translate } from '@/context/I18nContext';
import { ACRE, REAL, STRIP_OF_LAND, TEN_HOUSES, house, landFit, sheds } from './fixtures/landFits';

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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function draw(node: ReactNode) {
  let scene!: THREE.Scene;
  await act(async () => {
    scene = root.render(<I18nProvider>{node}</I18nProvider>).getState().scene;
  });
  scene.updateMatrixWorld(true);
  return scene;
}
const mesh = (scene: THREE.Scene, name: string) => scene.getObjectByName(name) as THREE.InstancedMesh;
function at(object: THREE.InstancedMesh, i: number) {
  const matrix = new THREE.Matrix4();
  object.getMatrixAt(i, matrix);
  return new THREE.Vector3().setFromMatrixPosition(matrix.premultiply(object.matrixWorld));
}

describe('the land in 3D', () => {
  it('lays the plot round the open shed, which stands at the origin', async () => {
    const scene = await draw(<LandGround fit={ACRE.fit} openHouseId="h1" quality="high" />);
    const box = new THREE.Box3().setFromObject(scene.getObjectByName('land-marks')!);
    expect(box.min.x).toBeCloseTo(20 - 31.8, 3);
    expect(box.max.x).toBeCloseTo(20 + 31.8, 3);
    expect(holder).toHaveTextContent('about 63.6 m');
    expect(holder).toHaveTextContent('5 m kept free');
  });

  it('shows the ground kept for other uses, and draws less on lite', async () => {
    const full = mesh(await draw(<LandGround fit={STRIP_OF_LAND.fit} openHouseId="h1" quality="high" />), 'land-marks').count;
    expect(holder).toHaveTextContent('Kept for other uses');
    const lite = mesh(await draw(<LandGround fit={STRIP_OF_LAND.fit} openHouseId="h1" quality="lite" />), 'land-marks').count;
    expect(lite).toBeLessThan(full);
  });

  it('draws nothing for land with no size', async () => {
    const scene = await draw(<LandGround fit={landFit({ placed: [], plot: { lengthM: 0, widthM: 0, assumedSquare: true } })} openHouseId="h1" quality="high" />);
    expect(scene.getObjectByName('land-ground')).toBeUndefined();
  });

  it('draws every placed shed but the open one, at its place and size', async () => {
    const scene = await draw(<LandSheds {...ACRE} openHouseId="h1" quality="high" onOpenHouse={() => {}} />);
    expect(mesh(scene, 'land-sheds-h1').count).toBe(1);
    expect(at(mesh(scene, 'land-sheds-h1'), 0).x).toBeCloseTo(17.6, 4);
    const other = mesh(scene, 'land-sheds-h2');
    expect(at(other, 0).toArray().map((n) => Math.round(n * 10) / 10)).toEqual([38, 0, -8]);
    other.geometry.computeBoundingBox();
    const size = other.geometry.boundingBox!.getSize(new THREE.Vector3());
    // The roof reaches past the walls: 0.45 m at the ends.
    expect(size.z).toBeCloseTo(30.9, 2);
    expect(size.y).toBeGreaterThan(3.4);
  });

  it('opens another house by its name, once for each house, and leaves the open one alone', async () => {
    const open = vi.fn();
    await draw(<LandSheds {...TEN_HOUSES} openHouseId="h1" quality="high" onOpenHouse={open} />);
    const names = [...holder.querySelectorAll<HTMLButtonElement>('button')];
    expect(names).toHaveLength(9);
    names[0].click();
    expect(open).toHaveBeenCalledExactlyOnceWith('h2');
    expect(holder).toHaveTextContent('House 1');
  });

  it('keeps 500 sheds to one draw a house, and frees their shapes', async () => {
    const houses = Array.from({ length: 10 }, (_, i) => house(`h${i}`, `House ${i}`));
    const fit = landFit({ placed: houses.flatMap((each, i) => sheds(each.id, Array.from({ length: 50 }, (_, n) => [n * 20, i * 70] as [number, number]), 60, 7.6)) });
    const scene = await draw(<LandSheds fit={fit} houses={houses} openHouseId="h0" quality="high" />);
    const drawn: THREE.InstancedMesh[] = [];
    scene.traverse((object) => (object as THREE.InstancedMesh).isInstancedMesh && drawn.push(object as THREE.InstancedMesh));
    expect(drawn).toHaveLength(10);
    expect(drawn.reduce((sum, each) => sum + each.count, 0)).toBe(499);
    const freed = vi.fn();
    for (const each of drawn) each.geometry.addEventListener('dispose', freed);
    (drawn[0].material as THREE.Material).addEventListener('dispose', freed);
    await draw(null);
    expect(freed.mock.calls.length).toBeGreaterThanOrEqual(11);
  });

  it('names the open house when it has one shed, and when that has no place on the land', async () => {
    await draw(<LandSheds {...REAL.acres100} openHouseId="h1" quality="high" onOpenHouse={() => {}} />);
    expect(holder).toHaveTextContent('1House 1· 1 shed');
    await draw(<LandSheds {...REAL.keptAll} openHouseId="h1" quality="high" onOpenHouse={() => {}} />);
    expect(holder).toHaveTextContent('1House 1');
  });

  it.each(['acres10', 'acres20', 'acres100', 'acres500'] as const)('keeps the names apart when all the land is in view on a phone: %s', async (name) => {
    const { fit } = REAL[name];
    await draw(<LandSheds {...REAL[name]} openHouseId="h1" quality="lite" onOpenHouse={() => {}} />);
    const { camera, scene } = root.render(<I18nProvider><LandSheds {...REAL[name]} openHouseId="h1" quality="lite" onOpenHouse={() => {}} /></I18nProvider>).getState();
    const middle = scene.getObjectByName('land-sheds')!.position;
    const far = Math.max(fit.plot.lengthM, fit.plot.widthM);
    await act(async () => {
      Object.assign(camera, { far: far * 6 });
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
      camera.position.set(middle.x, far * 1.4, middle.z + far * 1.4);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
    });
    await act(async () => advance(1));
    const spots = [...holder.querySelectorAll<HTMLElement>('[data-label]')].map((label) => {
      const at = /translate3d\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec((label.parentElement!.parentElement as HTMLElement).style.transform)!;
      return { x: Number(at[1]), y: Number(at[2]) };
    });
    expect(spots).toHaveLength(REAL[name].houses.length);
    spots.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(22);
      expect(a.x).toBeLessThanOrEqual(338);
      // jsdom measures nothing, so each name counts as its smallest size, 44 px.
      for (const b of spots.slice(i + 1)) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(44);
    });
  });

  it('reads no sizes from the page while the camera turns, works the places out once a frame, and stops watching at the end', async () => {
    const watching = new Map<Element, ResizeObserverCallback>();
    vi.stubGlobal('ResizeObserver', class {
      private mine: Element[] = [];
      constructor(private readonly changed: ResizeObserverCallback) {}
      observe(el: Element) {
        this.mine.push(el);
        watching.set(el, this.changed);
      }
      unobserve() {}
      disconnect() {
        for (const el of this.mine) watching.delete(el);
      }
    });
    const read = vi.fn();
    for (const name of ['offsetWidth', 'offsetHeight', 'clientWidth', 'clientHeight'] as const) vi.spyOn(HTMLElement.prototype, name, 'get').mockImplementation(() => (read(), 60));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => (read(), { width: 60, height: 60 } as DOMRect));
    await draw(<LandSheds {...TEN_HOUSES} openHouseId="h1" quality="lite" onOpenHouse={() => {}} />);
    const { camera } = root.render(<I18nProvider><LandSheds {...TEN_HOUSES} openHouseId="h1" quality="lite" onOpenHouse={() => {}} /></I18nProvider>).getState();
    const look = async (angle: number, frame: number) => {
      camera.position.set(Math.sin(angle) * 300, 300, Math.cos(angle) * 300);
      camera.lookAt(0, 0, 0);
      await act(async () => advance(frame));
    };
    const at = () => [...holder.querySelectorAll<HTMLElement>('[data-label]')].map((label) => (label.parentElement!.parentElement as HTMLElement).style.transform);
    await look(0, 1);
    const before = at();
    expect(before).toHaveLength(10);
    expect(watching.size).toBe(10);
    read.mockClear();
    const projected = vi.spyOn(THREE.Vector3.prototype, 'project');
    await look(1, 2);
    expect(at()).not.toEqual(before);
    expect(projected).toHaveBeenCalledTimes(10);
    await look(2, 3);
    expect(read).not.toHaveBeenCalled();

    // A name that has become wider moves the others away.
    const [wide, ...rest] = at();
    const [el, changed] = [...watching].find(([box]) => (box as HTMLElement).dataset.label === 'h2')!;
    changed([{ target: el, contentRect: { width: 330, height: 200 } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
    await look(2, 4);
    expect(at()).not.toEqual([wide, ...rest]);
    expect(read).not.toHaveBeenCalled();
    await draw(null);
    expect(watching.size).toBe(0);
  });

  it('frees the materials of the ground', async () => {
    const scene = await draw(<LandGround fit={ACRE.fit} openHouseId="h1" quality="high" />);
    const freed = new Set<string>();
    for (const name of ['land-fill', 'land-marks']) (mesh(scene, name).material as THREE.Material).addEventListener('dispose', () => freed.add(name));
    await draw(null);
    expect([...freed].sort()).toEqual(['land-fill', 'land-marks']);
  });
});

describe('the birds’ space in 3D', () => {
  const floor = { length: 14, width: 7, birds: 1054, sqftPerBird: 1, normSqftPerBird: 1, normSource: { name: 'NABARD', verified: true }, quality: 'high' as const };

  it('marks one square a bird inside the walls, with the official square beside the shed', async () => {
    const scene = await draw(<BirdSpaceFloor {...floor} />);
    const marked = mesh(scene, 'bird-space-floor');
    expect(marked.count).toBe(1054);
    for (let i = 0; i < marked.count; i += 1) {
      expect(Math.abs(at(marked, i).x)).toBeLessThan(3.5);
      expect(Math.abs(at(marked, i).z)).toBeLessThan(7);
    }
    expect(at(mesh(scene, 'bird-space-usual'), 0).x).toBeLessThan(-3.5);
    expect(holder).toHaveTextContent('One square is one bird: 1,054 birds.');
    expect(holder).not.toHaveTextContent('Tight');
  });

  it('tells tight space by its pattern and in words, and says when only a part is marked', async () => {
    const scene = await draw(<BirdSpaceFloor {...floor} length={100} width={10} sqftPerBird={0.7} birds={15377} />);
    const marked = mesh(scene, 'bird-space-floor');
    expect(marked.count).toBeLessThanOrEqual(2000);
    expect(marked.geometry).toBe(mesh(scene, 'bird-space-now').geometry);
    expect(marked.geometry).not.toBe(mesh(scene, 'bird-space-usual').geometry);
    expect(holder).toHaveTextContent('Tight: 30% less space than the official figure.');
    expect(holder).toHaveTextContent(/of 15,377 birds are marked/);
    expect(holder).toHaveTextContent('Now: 0.7 sq ft');
  });

  it('adds a block for each broiler age asked for', async () => {
    const scene = await draw(<BirdSpaceFloor {...floor} ages={BROILER_SPACE_BY_AGE.ages} />);
    expect(mesh(scene, 'bird-space-day-19').count).toBe(100);
    expect(holder).toHaveTextContent('TNAU, day 19 to 42: 1.1 sq ft');
  });

  it('calls a figure official only when an official source confirms it, in every language', async () => {
    await draw(<BirdSpaceFloor {...floor} />);
    expect(holder).toHaveTextContent('Official (NABARD): 1 sq ft');
    const controlled = { ...floor, sqftPerBird: 0.5, normSqftPerBird: 0.7, normSource: { name: null, verified: false } };
    await draw(<BirdSpaceFloor {...controlled} />);
    expect(holder).toHaveTextContent('Usual: 0.7 sq ft (Verify)');
    expect(holder).toHaveTextContent('Tight: 29% less space than the usual figure (Verify).');
    expect(holder).not.toHaveTextContent(/official/i);
    for (const normSource of [controlled.normSource, null]) {
      for (const [language, official, verify] of [['hi', 'सरकारी', 'जाँच लें'], ['mr', 'सरकारी', 'तपासा']] as const) {
        const t = (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);
        const said = [...spaceFigures({ ...controlled, normSource }, t).map((figure) => figure.words), spaceWords({ ...controlled, normSource }, t).warning].join(' ');
        expect(said).not.toContain(official);
        expect(said).toContain(verify);
      }
    }
  });

  it('gives the same words for the page beside the canvas', async () => {
    await draw(<BirdSpaceFloor {...floor} sqftPerBird={0.5} birds={2109} />);
    const t = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
    const { warning, lines } = spaceWords({ ...floor, sqftPerBird: 0.5, birds: 2109 }, t);
    for (const said of [warning!, ...lines]) expect(holder).toHaveTextContent(said);
  });

  it('frees its shapes and its material', async () => {
    const scene = await draw(<BirdSpaceFloor {...floor} sqftPerBird={0.5} birds={2109} />);
    const freed = new Set<unknown>();
    const note = (event: { target: unknown }) => freed.add(event.target);
    const things = [mesh(scene, 'bird-space-now').geometry, mesh(scene, 'bird-space-usual').geometry, mesh(scene, 'bird-space-now').material as THREE.Material];
    for (const thing of things) (thing as THREE.BufferGeometry).addEventListener('dispose', note);
    await draw(null);
    expect(freed.size).toBe(3);
  });

  it('never marks the floor for hens in cages, and says what the figure is', async () => {
    const scene = await draw(<BirdSpaceFloor {...floor} cages sqftPerBird={0.85} normSqftPerBird={0.85} />);
    expect(scene.getObjectByName('bird-space-floor')).toBeUndefined();
    expect(holder).toHaveTextContent('It is not her space in the cage.');
  });

  it('holds up with no birds, no official figure and no known space', async () => {
    const scene = await draw(<BirdSpaceFloor {...floor} birds={0} normSqftPerBird={null} />);
    expect(scene.getObjectByName('bird-space-floor')).toBeUndefined();
    expect(scene.getObjectByName('bird-space-usual')).toBeUndefined();
    expect(holder).toHaveTextContent('There are no birds to mark yet.');
    expect((await draw(<BirdSpaceFloor {...floor} sqftPerBird={0} normSqftPerBird={null} />)).getObjectByName('bird-space')).toBeUndefined();
  });
});
