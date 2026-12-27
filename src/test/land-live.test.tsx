import { createRef, type ReactNode } from 'react';
import { act, advance, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraController } from '@/components/farm/CameraController';
import { SpreadLabels } from '@/components/farm/scene/LandSheds';
import { DEFAULT_CONFIG } from '@/types/farm';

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
