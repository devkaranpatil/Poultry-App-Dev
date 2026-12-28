import type { ReactNode } from 'react';
import { act, createRoot, extend, type ReconcilerRoot } from '@react-three/fiber';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LandGround } from '@/components/farm/scene/LandGround';
import { LandUses } from '@/components/farm/scene/LandUses';
import { I18nProvider } from '@/context/I18nContext';
import { piecesOf } from '@/lib/landPieces';
import type { FarmLand, LandUse } from '@/types/land';
import { landFit } from './fixtures/landFits';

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
  let scene!: THREE.Scene;
  await act(async () => {
    scene = root.render(<I18nProvider>{node}</I18nProvider>).getState().scene;
  });
  scene.updateMatrixWorld(true);
  return scene;
}
const meshes = (scene: THREE.Scene) => {
  const found: THREE.InstancedMesh[] = [];
  scene.traverse((each) => (each as THREE.InstancedMesh).isInstancedMesh && found.push(each as THREE.InstancedMesh));
  return found;
};
const count = (scene: THREE.Scene, name: string) => (scene.getObjectByName(name) as THREE.InstancedMesh | undefined)?.count ?? 0;
const all = (scene: THREE.Scene) => meshes(scene).reduce((sum, mesh) => sum + mesh.count, 0);

const fitOf = (side: number, keptShare: number) => landFit({ placed: [], plot: { lengthM: side, widthM: side, assumedSquare: false }, reserved: { side: 'z', depthM: side * keptShare } });
const fit = fitOf(100, 0.5);
const piecesFor = (uses: LandUse[], of = fit, parts?: FarmLand['parts']) => piecesOf(of, { areaSqm: of.plot.lengthM * of.plot.widthM, uses, parts });
const crop = (areaSqm: number, id?: string, irrigation?: LandUse['irrigation']): LandUse => ({ kind: 'crop', areaSqm, crop: id, irrigation });

describe('the ground beside the sheds in 3D', () => {
  it('draws rows of low, tall and rice crops in their own looks, rice in water', async () => {
    const scene = await draw(<LandUses pieces={piecesFor([crop(1500, 'groundnut'), crop(1500, 'sugarcane'), crop(1500, 'rice')])} quality="high" />);
    for (const name of ['land-crop-low', 'land-crop-tall', 'land-crop-rice']) expect(count(scene, name), name).toBeGreaterThan(20);
    expect(count(scene, 'land-use-water')).toBe(1);
    expect(count(scene, 'land-use-lines')).toBe(0);
    for (const name of ['maize', 'sorghum']) expect(count(await draw(<LandUses pieces={piecesFor([crop(900, name)])} quality="high" />), 'land-crop-tall')).toBeGreaterThan(0);
  });

  it('adds drip lines or sprinklers only when chosen', async () => {
    const drip = await draw(<LandUses pieces={piecesFor([crop(2000, 'groundnut', 'drip')])} quality="high" />);
    expect(count(drip, 'land-use-lines')).toBeGreaterThan(5);
    expect(count(drip, 'land-use-spray')).toBe(0);
    const spray = await draw(<LandUses pieces={piecesFor([crop(2000, 'groundnut', 'sprinkler')])} quality="high" />);
    expect(count(spray, 'land-use-spray')).toBeGreaterThan(0);
    expect(count(spray, 'land-use-lines')).toBe(count(spray, 'land-use-spray'));
  });

  it('draws a pond, a road and a home', async () => {
    const scene = await draw(<LandUses pieces={piecesFor([{ kind: 'pond', areaSqm: 1000 }, { kind: 'road', areaSqm: 800 }, { kind: 'home', areaSqm: 600 }])} quality="high" />);
    expect(count(scene, 'land-use-water')).toBe(1);
    expect(count(scene, 'land-use-roof')).toBe(1);
    expect(count(scene, 'land-use-lines')).toBeGreaterThanOrEqual(8);
  });

  it.each(['high', 'balanced', 'lite'] as const)('stays within 4,000 instances on 500 acres at %s', async (quality) => {
    const big = fitOf(1422.4, 0.9);
    const uses = [crop(300000, 'maize', 'drip'), crop(300000, 'groundnut', 'sprinkler'), crop(300000, 'rice', 'drip'), crop(300000, 'sugarcane', 'sprinkler'), crop(300000, 'onion', 'drip'), crop(200000, 'cotton', 'sprinkler')];
    const scene = await draw(<LandUses pieces={piecesFor(uses, big)} quality={quality} />);
    expect(all(scene)).toBeLessThanOrEqual(4000);
    expect(all(scene)).toBeGreaterThan(500);
  });

  it('keeps the rows inside their piece, on a strip eight times as long as deep', async () => {
    const thin = landFit({ placed: [], plot: { lengthM: 100, widthM: 400, assumedSquare: false }, reserved: { side: 'x', depthM: 12.5 } });
    const pieces = piecesFor([crop(1250, 'maize')], thin);
    const scene = await draw(<LandUses pieces={pieces} quality="high" />);
    const box = new THREE.Box3().setFromObject(scene.getObjectByName('land-crop-tall')!);
    const [piece] = pieces.uses;
    expect(box.min.x).toBeGreaterThanOrEqual(piece.x - piece.widthM / 2 - 1e-6);
    expect(box.max.x).toBeLessThanOrEqual(piece.x + piece.widthM / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(piece.z - piece.lengthM / 2 - 1e-6);
    expect(box.max.z).toBeLessThanOrEqual(piece.z + piece.lengthM / 2 + 1e-6);
  });

  it('frees its shapes and materials', async () => {
    const scene = await draw(<LandUses pieces={piecesFor([crop(2000, 'maize')])} quality="high" />);
    const mesh = scene.getObjectByName('land-crop-tall') as THREE.InstancedMesh;
    const freed = vi.fn();
    mesh.geometry.addEventListener('dispose', freed);
    (mesh.material as THREE.Material).addEventListener('dispose', freed);
    await draw(null);
    expect(freed).toHaveBeenCalledTimes(2);
  });

  it('is drawn by the ground, with leased and bought bands and their names', async () => {
    const pieces = piecesFor([crop(1000, 'maize')], fit, [{ kind: 'lease', areaSqm: 2000 }, { kind: 'buy', areaSqm: 1000 }]);
    const scene = await draw(<LandGround fit={fit} openHouseId="h1" quality="high" pieces={pieces} />);
    expect(count(scene, 'land-crop-tall')).toBeGreaterThan(0);
    expect(count(scene, 'land-part-fill')).toBe(2);
    expect(count(scene, 'land-part-marks')).toBeGreaterThan(20);
    expect(holder).toHaveTextContent('Leased ground: 2,000 sq m');
    expect(holder).toHaveTextContent('Bought ground: 1,000 sq m');
    expect(holder).toHaveTextContent('Maize: 1,000 sq m');
    expect(holder).toHaveTextContent('Not decided yet: 4,000 sq m');
    expect(holder).not.toHaveTextContent('Kept for other uses');
  });

  it('draws undecided ground bare and hatched, not green as a crop, with every stripe inside it', async () => {
    const pieces = piecesFor([crop(1000, 'maize')]);
    const scene = await draw(<LandGround fit={fit} openHouseId="h1" quality="high" pieces={pieces} />);
    const hatch = scene.getObjectByName('land-undecided') as THREE.InstancedMesh;
    expect(hatch.count).toBeGreaterThan(3);
    const green = new THREE.Color('#7d9a5b');
    const colour = new THREE.Color();
    for (const name of ['land-fill', 'land-marks', 'land-undecided']) {
      const mesh = scene.getObjectByName(name) as THREE.InstancedMesh;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getColorAt(i, colour);
        expect(Math.abs(colour.r - green.r) + Math.abs(colour.g - green.g) + Math.abs(colour.b - green.b)).toBeGreaterThan(0.05);
      }
    }
    const piece = pieces.undecided!;
    const origin = hatch.getWorldPosition(new THREE.Vector3());
    const box = new THREE.Box3().setFromObject(hatch).translate(origin.negate().add(hatch.position));
    expect(box.min.x).toBeGreaterThanOrEqual(piece.x - piece.widthM / 2 - 0.01);
    expect(box.max.x).toBeLessThanOrEqual(piece.x + piece.widthM / 2 + 0.01);
    expect(box.min.z).toBeGreaterThanOrEqual(piece.z - piece.lengthM / 2 - 0.01);
    expect(box.max.z).toBeLessThanOrEqual(piece.z + piece.lengthM / 2 + 0.01);
  });

  it('keeps the names of pieces apart with the scene’s own rule, the largest placed first', async () => {
    const pieces = piecesFor([{ kind: 'pond', areaSqm: 300 }, crop(3000, 'maize'), { kind: 'road', areaSqm: 200 }]);
    await draw(<LandGround fit={fit} openHouseId="h1" quality="high" pieces={pieces} />);
    const names = [...holder.querySelectorAll('[data-label]')].map((label) => label.textContent);
    expect(names.slice(0, 4)).toEqual(['Maize: 3,000 sq m', 'Not decided yet: 1,500 sq m', 'Pond: 300 sq m', 'Road: 200 sq m']);
    // As on a phone's own names: the metres of the sides are left to the words.
    expect(names).toHaveLength(4);
  });

  it('runs the drip lines between the rows, where they are seen', async () => {
    const pieces = piecesFor([crop(2000, 'maize', 'drip')]);
    const scene = await draw(<LandUses pieces={pieces} quality="high" />);
    // Across the rows: they run along the piece's long side.
    const axis = pieces.uses[0].widthM >= pieces.uses[0].lengthM ? 'z' : 'x';
    const spans = (name: string) => {
      const mesh = scene.getObjectByName(name) as THREE.InstancedMesh;
      const matrix = new THREE.Matrix4();
      return Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, matrix);
        const box = new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5)).applyMatrix4(matrix);
        return [box.min[axis], box.max[axis]];
      });
    };
    const rows = spans('land-crop-tall');
    const lines = spans('land-use-lines');
    expect(lines.length).toBeGreaterThan(3);
    for (const [from, to] of lines) expect(rows.some(([a, b]) => from < b - 1e-6 && to > a + 1e-6)).toBe(false);
  });

  it('draws each of the eleven crops in its look: tall, middling, in water or low', async () => {
    const look = async (id: string) => {
      const scene = await draw(<LandUses pieces={piecesFor([crop(900, id)])} quality="high" />);
      const set = ['land-crop-tall', 'land-crop-rice', 'land-crop-low'].find((name) => count(scene, name) > 0)!;
      const matrix = new THREE.Matrix4();
      (scene.getObjectByName(set) as THREE.InstancedMesh).getMatrixAt(0, matrix);
      return [set, Math.round(new THREE.Vector3().setFromMatrixScale(matrix).y * 10) / 10];
    };
    for (const id of ['sugarcane', 'maize', 'sorghum', 'sunflower']) expect(await look(id), id).toEqual(['land-crop-tall', 2.2]);
    expect(await look('cotton')).toEqual(['land-crop-low', 1.2]);
    expect(await look('rice')).toEqual(['land-crop-rice', 0.5]);
    for (const id of ['groundnut', 'ragi', 'blackgram', 'soybean', 'sesame', 'ricebean', 'constructor']) expect(await look(id), id).toEqual(['land-crop-low', 0.6]);
  });

  const boxes = (scene: THREE.Scene, name: string) => {
    const mesh = scene.getObjectByName(name) as THREE.InstancedMesh | undefined;
    const matrix = new THREE.Matrix4();
    return Array.from({ length: mesh?.count ?? 0 }, (_, i) => {
      mesh!.getMatrixAt(i, matrix);
      return new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(matrix);
    });
  };
  const uses: LandUse[] = [crop(1200, 'maize', 'drip'), crop(1000, 'groundnut'), { kind: 'pond', areaSqm: 500 }, { kind: 'road', areaSqm: 300 }, { kind: 'home', areaSqm: 400 }];

  // The kept ground is the far half: z from 0 to 50.
  it.each([['all the land leased', 10000], ['a band that ends inside the kept ground', 7000]])('puts no tint or strokes on used or undecided ground: %s', async (_name, areaSqm) => {
    const scene = await draw(<LandGround fit={fit} openHouseId="h1" quality="high" pieces={piecesFor(uses, fit, [{ kind: 'lease', areaSqm }])} />);
    const drawn = [...boxes(scene, 'land-part-fill'), ...boxes(scene, 'land-part-marks')];
    expect(drawn.length).toBeGreaterThan(10);
    for (const box of drawn) expect(box.max.z).toBeLessThanOrEqual(1e-6);
    const outline = boxes(scene, 'land-part-lines').reduce((all, box) => all.union(box), new THREE.Box3());
    expect(outline.min.z).toBeCloseTo(-50, 1);
    expect(outline.max.z).toBeCloseTo(-50 + areaSqm / 100, 1);
  });

  it('lets a band cover the kept ground as before when no use is given', async () => {
    const scene = await draw(<LandGround fit={fit} openHouseId="h1" quality="high" pieces={piecesFor([], fit, [{ kind: 'lease', areaSqm: 10000 }])} />);
    expect(boxes(scene, 'land-part-fill')[0].max.z).toBeCloseTo(50, 3);
  });

  it('draws nothing of a band that lies wholly on used ground but its outline', async () => {
    const all = landFit({ placed: [], plot: { lengthM: 100, widthM: 100, assumedSquare: false }, reserved: { side: 'z', depthM: 100 } });
    const scene = await draw(<LandGround fit={all} openHouseId="h1" quality="high" pieces={piecesFor([crop(4000, 'maize')], all, [{ kind: 'buy', areaSqm: 10000 }])} />);
    expect(count(scene, 'land-part-fill')).toBe(0);
    expect(count(scene, 'land-part-marks')).toBe(0);
    expect(count(scene, 'land-part-lines')).toBe(4);
  });
});
