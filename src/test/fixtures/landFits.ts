import type { LandHouse } from '@/components/farm/scene/LandSheds';
import type { BirdType } from '@/types/farm';
import type { LandFit, PlacedOnLand } from '@/types/land';
import sweep from './landSweep.json';
import real from './realLandFits.json';

/** Hand-made answers of the placing rule, for the pictures of the land. Not the rule itself (src/lib/landFit.ts). */
export function sheds(houseId: string, places: Array<[x: number, z: number]>, lengthM: number, widthM: number): PlacedOnLand[] {
  return places.map(([x, z], index) => ({ houseId, index, x, z, lengthM, widthM }));
}

export function landFit(over: Partial<LandFit> & Pick<LandFit, 'placed'>): LandFit {
  const shedSqm = over.placed.reduce((sum, shed) => sum + shed.lengthM * shed.widthM, 0);
  return { fits: true, plot: { lengthM: 63.6, widthM: 63.6, assumedSquare: true }, reserved: null, edgeM: 5, unplaced: 0, shedSqm, shortSqm: 0, ...over };
}

export const house = (id: string, name: string, birdType: BirdType = 'broiler', over: Partial<LandHouse> = {}): LandHouse & { birdType: BirdType } => ({
  id, name, birdType, eavesHeight: 2.1, ridgeHeight: 3.5, roofType: 'gable', roofSheet: 'gi-sheet', housingSystem: 'open-sided', ...over,
});

export const LONG_NAME = 'Grandfather’s shed by the old well';

/** One acre, only its area known: two sheds of the open house and one of another. */
export const ACRE = {
  fit: landFit({ placed: [...sheds('h1', [[-20, 0], [-2.4, 0]], 45, 7.6), ...sheds('h2', [[18, -8]], 30, 7.6)] }),
  houses: [house('h1', 'Big shed'), house('h2', LONG_NAME, 'broiler', { roofType: 'monitor', roofSheet: 'galvalume' })],
};

/** 200 m by 15 m, its far end kept for crops. */
export const STRIP_OF_LAND = {
  fit: landFit({ plot: { lengthM: 200, widthM: 15, assumedSquare: false }, reserved: { side: 'z', depthM: 40 }, edgeM: 5, placed: [...sheds('h1', [[0, -70]], 45, 5), ...sheds('h2', [[0, -9.5]], 45, 5)], unplaced: 1, fits: false }),
  houses: [house('h1', 'Road shed'), house('h2', 'Far shed')],
};

/** Ten houses of two sheds on about 12 acres. */
export const TEN_HOUSES = (() => {
  const birds: BirdType[] = ['broiler', 'layer-cage', 'layer-floor', 'desi'];
  const ids = Array.from({ length: 10 }, (_, i) => `h${i + 1}`);
  return {
    fit: landFit({
      plot: { lengthM: 180, widthM: 270, assumedSquare: false },
      edgeM: 10,
      reserved: { side: 'x', depthM: 40 },
      placed: ids.flatMap((id, i) => sheds(id, [[-120 + (i % 5) * 42, i < 5 ? -40 : 40], [-102.4 + (i % 5) * 42, i < 5 ? -40 : 40]], 60, 7.6)),
    }),
    houses: ids.map((id, i) => house(id, i === 3 ? LONG_NAME : `House ${i + 1}`, birds[i % 4], i % 3 === 1 ? { housingSystem: 'environment-controlled', roofSheet: 'puf-panel' } : {})),
  };
})();

/** What fitOnLand (src/lib/landFit.ts) really answers for these farms, written down on 2026-12-27; each holds its land and houses too. */
export const REAL = Object.fromEntries(
  Object.entries(real).map(([name, farm]) => [name, { fit: farm.fit as LandFit, houses: farm.houses.map((each, i) => house(each.id, i === 1 ? LONG_NAME : `House ${i + 1}`, each.birdType as BirdType)) }])
) as Record<keyof typeof real, { fit: LandFit; houses: ReturnType<typeof house>[] }>;

/** What fitOnLand answers for regular farms: 1 to 500 acres, sides 1:1 to 8:1, 1 to 10 houses. A shed is its house, x, z, length and width. */
export const SWEEP = sweep.map(({ name, houses, edge, plot, sheds: placed }) => ({
  name,
  fit: landFit({
    plot: { lengthM: plot[0], widthM: plot[1], assumedSquare: false },
    edgeM: edge,
    placed: placed.map(([of, x, z, lengthM, widthM], index) => ({ houseId: `h${of}`, index, x, z, lengthM, widthM })),
  }),
  houses: Array.from({ length: houses }, (_, i) => house(`h${i + 1}`, `House ${i + 1}`)),
}));
