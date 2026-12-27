import type { LandFit } from '@/types/land';
import { mainRow } from './birdSpace';
import { HouseName } from './HouseName';
import type { LandHouse, SceneLabel } from './LandSheds';

/** Pixels from a house's place up to its number: half the number's button and half a small shed. */
const LIFT = 36;
/** From this many houses, numbers on a narrow picture sit on the houses themselves. */
const PIN_FROM = 4;

/**
 * A name for each house with a place on the land, at the middle of its longest row, and for the open house wherever it
 * is. In metres from the plot's middle; `place` is where that middle lies in the scene.
 */
export function houseSpots(
  fit: LandFit,
  houses: LandHouse[],
  openHouseId: string,
  place: { x: number; z: number },
  t: (key: string, vars?: Record<string, string | number>) => string,
  onOpenHouse?: (id: string) => void,
  numbersOnly = false
): SceneLabel[] {
  // Many houses on a narrow picture: each number stays on its own, as there is no room for lines between them.
  const pinned = numbersOnly && houses.length >= PIN_FROM;
  return houses.flatMap((house, i): SceneLabel[] => {
    const open = house.id === openHouseId;
    const sheds = fit.placed.filter((shed) => shed.houseId === house.id);
    const row = mainRow(sheds);
    // By numbers alone the open house can be tapped too, to go back to its shed.
    const openHouse = !onOpenHouse || (open && !numbersOnly) ? undefined : () => onOpenHouse(house.id);
    if (!open && (!row || !openHouse)) return [];
    // An open house with no place on the land still stands in the middle of the scene.
    const [x, z] = row ? [(row.x0 + row.x1) / 2, (row.z0 + row.z1) / 2] : [-place.x, -place.z];
    const words = sheds.length === 0 ? null : sheds.length === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: sheds.length });
    return [
      {
        id: house.id,
        at: [x, house.ridgeHeight + (pinned ? 0 : 1.5), z],
        tappable: Boolean(openHouse),
        // A number is as large as a small shed on a phone: it stands above, so the shed is seen.
        lift: numbersOnly && !pinned ? LIFT : undefined,
        pin: pinned ? (row ?? { x0: x, x1: x, z0: z, z1: z }) : undefined,
        node: <HouseName house={house} number={i + 1} sheds={words} open={open} crowded={houses.length > 4} numbersOnly={numbersOnly} pinned={pinned} onOpen={openHouse} />,
      },
    ];
  });
}
