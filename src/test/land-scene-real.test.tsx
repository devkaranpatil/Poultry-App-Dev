/** What the live view hands to the ground, and what stands in its place where 3D cannot start. */
import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { act, createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Farm3D from '@/app/screens/farm/Farm3D';
import { Scene } from '@/components/farm/scene/ShedScene';
import { I18nProvider } from '@/context/I18nContext';
import { fitOnLand } from '@/lib/landFit';
import { piecesOf } from '@/lib/landPieces';
import { houseFootprints } from '@/lib/shedGroups';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const seen = vi.hoisted(() => ({ ground: [] as unknown[], names: [] as unknown[], act: vi.fn(), can: false, config: null as unknown }));
vi.mock('@/components/farm/scene/LandGround', () => ({ LandGround: (props: { pieces?: unknown }) => (seen.ground.push(props.pieces), null) }));
vi.mock('@/components/farm/scene/SceneNames', () => ({ SceneNames: (props: { pieces?: unknown }) => (seen.names.push(props.pieces), null) }));
vi.mock('@/components/farm/scene/LandSheds', () => ({ LandSheds: () => null }));
vi.mock('@/components/farm/scene/SceneEnvironment', () => ({ SceneEnvironment: () => null }));
vi.mock('@/components/farm/scene/BirdSpaceFloor', () => ({ BirdSpaceFloor: () => null }));
vi.mock('@/components/farm/FarmModel', () => ({ FarmModel: () => null }));
vi.mock('@/components/farm/CameraController', () => ({ CameraController: () => null }));
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null, PerspectiveCamera: () => null, Html: () => null }));
vi.mock('@/lib/renderCapability', () => ({ canDraw3D: () => seen.can, hasSoftwareWebGL: () => false }));
vi.mock('@/context/FarmWorkspaceContext', () => ({ useFarm: () => ({ modelConfig: seen.config, act: seen.act }), useFarmBase: () => '/farm' }));

extend(THREE as never);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, birdType: 'broiler', length: 20, width: 7.6, land: { areaSqm: 10000, reservedSqm: 3000, uses: [{ kind: 'crop', areaSqm: 900, crop: 'maize' }] } });
beforeEach(() => {
  window.localStorage.setItem('farm.locale', 'en');
  seen.ground = [];
  seen.names = [];
  seen.config = config;
});

describe('the pieces in the live view', () => {
  it.each([
    ['land', true],
    ['shed', false],
  ] as const)('looking at the %s', async (scope, given) => {
    const canvas = document.createElement('canvas');
    const gl = { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
    const root = createRoot(canvas).configure({ gl: gl as unknown as THREE.WebGLRenderer, frameloop: 'never', size: { width: 1280, height: 640, top: 0, left: 0 } });
    const fit = fitOnLand(config.land!, houseFootprints(config));
    const props = { config, scope, fit, pieces: piecesOf(fit, config.land!), houses: [], cameraRequest: null, quality: 'high', guides: [] } as unknown as Parameters<typeof Scene>[0];
    await act(async () => {
      root.render(<Scene {...props} />);
    });
    for (const list of [seen.ground, seen.names]) {
      const last = list[list.length - 1] as { uses: unknown[] } | undefined;
      expect(last?.uses.length).toBe(given ? 1 : undefined);
    }
    await act(async () => root.unmount());
  });
});

describe('where 3D cannot start', () => {
  const wrap = (node: ReactNode) => render(<I18nProvider>{node}</I18nProvider>);

  it('draws the plan of the land with its pieces, with the buttons it was given', () => {
    seen.can = false;
    wrap(<Farm3D part={null} onOpen={() => {}} tools={<button type="button">Undo</button>} />);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /your land from above/i })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Ground beside the sheds' })).toHaveTextContent('Maize');
  });

  it('opens a house from the plan', () => {
    seen.can = false;
    wrap(<Farm3D part={null} onOpen={() => {}} tools={null} />);
    fireEvent.click(screen.getByRole('button', { name: /House 1/ }));
    expect(seen.act).toHaveBeenCalledWith([{ action: 'openHouse', to: config.id }]);
  });
});
