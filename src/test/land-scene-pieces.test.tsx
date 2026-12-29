/** The live 3D view with the farm's own pieces: their names and letters, the key, and the drawn plan without 3D. */
import { useState, type ReactNode } from 'react';
import { act, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import { fireEvent, render, screen, within } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LandKey } from '@/app/screens/farm/LandKey';
import { groundSpots } from '@/components/farm/scene/groundSpots';
import { SceneNames, type NamedHouse } from '@/components/farm/scene/SceneNames';
import { I18nProvider } from '@/context/I18nContext';
import { farmYard } from '@/lib/farmYard';
import { fitOnLand } from '@/lib/landFit';
import { piecesOf } from '@/lib/landPieces';
import { houseFootprints } from '@/lib/shedGroups';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmLand } from '@/types/land';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
extend(THREE as never);
beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

const USES: FarmLand['uses'] = [
  { kind: 'crop', areaSqm: 900, crop: 'maize' },
  { kind: 'crop', areaSqm: 700, crop: 'groundnut' },
  { kind: 'pond', areaSqm: 300 },
  { kind: 'road', areaSqm: 100 },
  { kind: 'home', areaSqm: 200 },
  { kind: 'crop', areaSqm: 80, crop: 'sesame' },
];
const PARTS: FarmLand['parts'] = [{ kind: 'lease', areaSqm: 700 }, { kind: 'buy', areaSqm: 600 }, { kind: 'lease', areaSqm: 90 }];
const farm = (land: Partial<FarmLand> = {}) =>
  normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune', birdType: 'broiler', length: 20, width: 7.6, land: { areaSqm: 10000, reservedSqm: 3000, ...land } });
const fitOf = (config: FarmConfig) => fitOnLand(config.land!, houseFootprints(config));
const piecesFor = (config: FarmConfig) => piecesOf(fitOf(config), config.land!);
const named = (config: FarmConfig): NamedHouse[] => [{ ...config, name: 'House 1', named: false }];

describe('names on the whole land', () => {
  let root: ReconcilerRoot<HTMLCanvasElement>;
  let holder: HTMLDivElement;
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    holder = document.createElement('div');
    document.body.append(holder);
    holder.append(document.createElement('canvas'));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    holder.remove();
    vi.unstubAllGlobals();
  });

  async function show(config: FarmConfig, width: number, whole = true, more: Partial<Parameters<typeof SceneNames>[0]> = {}) {
    const canvas = holder.querySelector('canvas')!;
    const gl = { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
    root = createRoot(canvas).configure({ gl: gl as unknown as THREE.WebGLRenderer, frameloop: 'never', size: { width, height: 640, top: 0, left: 0 } });
    await act(async () => {
      root.render(
        <I18nProvider>
          <SceneNames config={config} houses={named(config)} placed={farmYard(config).placed} fit={fitOf(config)} pieces={whole ? piecesFor(config) : undefined} whole={whole} openedPart={null} onOpenHouse={() => {}} {...more} />
        </I18nProvider>
      );
    });
    await act(async () => new Promise((done) => setTimeout(done, 0)));
  }
  const label = (id: string) => holder.querySelector<HTMLElement>(`[data-label="${id}"]`);

  it('names every use and part on a wide picture, and drops the one name for all the kept ground', async () => {
    await show(farm({ uses: USES, parts: PARTS }), 1280);
    for (const id of ['land-crop-0', 'land-crop-1', 'land-pond-2', 'land-road-3', 'land-home-4', 'land-crop-5', 'land-lease-0', 'land-buy-1', 'land-lease-2', 'land-undecided--1']) {
      expect(label(id), id).not.toBeNull();
    }
    expect(label('land-crop-0')!.textContent).toBe('Maize: 900 sq m');
    expect(label('land-reserved')).toBeNull();
    expect(label('land-width')).not.toBeNull();
  });

  it('keeps the name of the kept ground while nothing says what it is for', async () => {
    await show(farm(), 1280);
    expect(label('land-reserved')).not.toBeNull();
    expect(label('land-undecided--1')).toBeNull();
  });

  it('puts only a letter on each use on a phone, the letters of the drawn plan', async () => {
    await show(farm({ uses: USES, parts: PARTS }), 360);
    expect(['land-crop-0', 'land-crop-1', 'land-pond-2', 'land-road-3', 'land-home-4', 'land-crop-5'].map((id) => label(id)?.textContent)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(label('land-lease-0')).toBeNull();
    expect(label('land-width')).toBeNull();
  });

  // What covers a laptop's picture: the words at the left and the key, closed or open.
  const covers = (open: boolean) => ({ keyOpen: open, clear: { top: 72, bottom: 84, left: 300, corner: open ? { width: 280, height: 2000 } : { width: 200, height: 140 } } });
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const uses = () => ['land-crop-0', 'land-crop-1', 'land-pond-2', 'land-road-3', 'land-home-4', 'land-crop-5'].map((id) => label(id)?.textContent);

  it('uses the letters of the key on a laptop where the names would pile up', async () => {
    await show(farm({ uses: USES, parts: PARTS }), 912, true, covers(false));
    expect(uses()).toEqual(LETTERS);
    expect(label('land-undecided--1')).toBeNull();
    expect(label('land-lease-0')).not.toBeNull();
    expect(label('land-width')).not.toBeNull();
  });

  it('leaves what the open key says to the key', async () => {
    await show(farm({ uses: USES.slice(0, 2), parts: PARTS }), 912, true, covers(true));
    expect(uses().slice(0, 2)).toEqual(['A', 'B']);
    for (const id of ['land-lease-0', 'land-buy-1', 'land-undecided--1', 'land-edge']) expect(label(id), id).toBeNull();
  });

  it('keeps the names of one or two uses while the key is closed', async () => {
    await show(farm({ uses: USES.slice(0, 2) }), 912, true, covers(false));
    expect(label('land-crop-0')!.textContent).toBe('Maize: 900 sq m');
  });

  it('names no ground while the shed is looked at', async () => {
    await show(farm({ uses: USES, parts: PARTS }), 1280, false);
    expect(label('land-crop-0')).toBeNull();
  });

  it('says in one place which ground names there are', () => {
    const fit = fitOf(farm({ uses: USES }));
    const t = (key: string) => key;
    expect(groundSpots(fit, t).map((spot) => spot.id)).toContain('land-reserved');
    expect(groundSpots(fit, t, true).map((spot) => spot.id)).not.toContain('land-reserved');
  });
});

describe('the key to the colours and patterns', () => {
  const wrap = (node: ReactNode) => render(<I18nProvider>{node}</I18nProvider>);
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'What is what' }));
  function Key({ pieces, phone }: { pieces: ReturnType<typeof piecesFor>; phone: boolean }) {
    const [shown, setShown] = useState(false);
    return <LandKey pieces={pieces} phone={phone} open={shown} onOpen={setShown} />;
  }

  it('is closed at first and lists every piece with its letter and area in acres', () => {
    wrap(<Key pieces={piecesFor(farm({ uses: USES, parts: PARTS }))} phone />);
    const button = screen.getByRole('button', { name: 'What is what' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list')).toBeNull();
    open();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const rows = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveTextContent('AMaize');
    expect(rows[0]).toHaveTextContent('8.9 guntha · 900 sq m');
    expect(screen.getByRole('list')).toHaveTextContent('Leased ground');
    expect(screen.getByRole('list')).toHaveTextContent('Not decided yet');
    expect(screen.getByText('Where the leased and bought ground lies is only an example.')).toBeInTheDocument();
  });

  it('closes on Escape and gives the keyboard back to its button', () => {
    wrap(<Key pieces={piecesFor(farm({ uses: USES }))} phone={false} />);
    open();
    fireEvent.keyDown(screen.getByRole('list'), { key: 'Escape' });
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('button', { name: 'What is what' })).toHaveFocus();
  });

  it('is not there when there is nothing to tell apart', () => {
    wrap(<Key pieces={piecesFor(farm())} phone />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
