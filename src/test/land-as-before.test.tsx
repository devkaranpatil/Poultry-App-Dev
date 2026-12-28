import { act, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import { render } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandPlan } from '@/app/ui/LandPlan';
import { LandGround } from '@/components/farm/scene/LandGround';
import { I18nProvider } from '@/context/I18nContext';
import { ACRE, REAL, STRIP_OF_LAND } from './fixtures/landFits';

/**
 * The drawings of a farm without parts and uses, pinned. The snapshot was written by the code of commit be9daed, before
 * the other ground could be drawn: do not update it for a change that is meant to leave these farms as they were.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
extend(THREE);
afterEach(() => vi.restoreAllMocks());

const FARMS = { acre: ACRE, keptStrip: STRIP_OF_LAND, hundredAcres: REAL.acres100 };
const rounded = (n: number) => Math.round(n * 100) / 100;

describe('farms without parts and uses look as they did', () => {
  it.each(Object.entries(FARMS))('the plan of %s', (_name, farm) => {
    const { container } = render(
      <I18nProvider>
        <LandPlan fit={farm.fit} houses={farm.houses} openHouseId="h1" onOpenHouse={() => {}} />
      </I18nProvider>
    );
    // Every element of the drawings with its attributes, and all the words.
    const drawn = [...container.querySelectorAll('svg, svg *')].map((each) =>
      [each.tagName, ...[...each.attributes].map((a) => `${a.name}=${a.value.replace(/:r\w+:/g, 'id').replace(/-?\d+\.\d+/g, (n) => String(rounded(Number(n))))}`)].join(' ')
    );
    expect({ drawn, words: container.textContent }).toMatchSnapshot();
  });

  it.each(Object.entries(FARMS))('the ground of %s in 3D', async (_name, farm) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const holder = document.createElement('div');
    const canvas = document.createElement('canvas');
    holder.append(canvas);
    document.body.append(holder);
    const gl = { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
    const root: ReconcilerRoot<HTMLCanvasElement> = createRoot(canvas).configure({ gl: gl as unknown as THREE.WebGLRenderer, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 } });
    let scene!: THREE.Scene;
    await act(async () => {
      scene = root
        .render(
          <I18nProvider>
            <LandGround fit={farm.fit} openHouseId="h1" quality="high" />
          </I18nProvider>
        )
        .getState().scene;
    });
    const meshes: unknown[] = [];
    scene.traverse((each) => {
      const mesh = each as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      const sum = (values: ArrayLike<number>) => rounded(Array.from(values).reduce((all, value) => all + value, 0));
      meshes.push({ name: mesh.name, count: mesh.count, places: sum(mesh.instanceMatrix.array), colours: sum(mesh.instanceColor!.array) });
    });
    expect({ meshes, words: holder.textContent }).toMatchSnapshot();
    await act(async () => root.unmount());
    holder.remove();
  });
});
