/**
 * Every name over a farm of several houses, or on its land: parts, houses, metres and alerts, placed together so that
 * none covers another. A farm of one house without land keeps its own two sets (PartLabels, ShedAlertMarks).
 */
import { useThree } from '@react-three/fiber';
import { houseLabel } from '@/lib/farmLand';
import { useI18n } from '@/context/I18nContext';
import { pieceSpots, type LandPieces } from '@/lib/landPieces';
import type { PlacedShed } from '@/lib/farmYard';
import { optionKey, type BirdType, type FarmConfig } from '@/types/farm';
import type { LandFit } from '@/types/land';
import { mainRow, plotInScene } from './birdSpace';
import type { Insets } from './landView';
import { GroundWords } from './LandGround';
import { groundSpots } from './groundSpots';
import { SpreadLabels, type LandHouse, type SceneLabel } from './LandSheds';
import { houseSpots } from './houseSpots';
import { partSpots, type ModelPart } from './partSpots';
import { alertPlaces, alertSpots, type AlertedHouse, type SceneAlerts } from './alertSpots';
import { OtherShedName } from './OtherSheds';

/** A picture narrower than this (px) is a phone's. */
const NARROW = 500;

export type NamedHouse = LandHouse & { birdType: BirdType; shedCount: number; named: boolean };

interface SceneNamesProps {
  config: FarmConfig;
  /** Every house, in the order of their ids: a house's number is the same here, on the plan and in the list. */
  houses: NamedHouse[];
  /** Other houses beside the open shed, when the land is not known. */
  placed: PlacedShed[];
  fit: LandFit | null;
  /** Looking at all the land: every house is named and the ground has its metres; the parts of the shed have no names. */
  whole: boolean;
  onOpenPart?: (part: ModelPart) => void;
  openedPart: ModelPart | null;
  onOpenHouse?: (id: string) => void;
  alerts?: SceneAlerts;
  /** What covers the picture: names stay clear of it. */
  clear?: Insets;
  /** What the ground is used for and whose it is (piecesOf); named when all the land is looked at. */
  pieces?: LandPieces;
}

export function SceneNames({ config, houses, placed, fit, whole, onOpenPart, openedPart, onOpenHouse, alerts, clear, pieces }: SceneNamesProps) {
  const { t } = useI18n();
  // On a phone all the land has room for the houses' numbers and the uses' letters alone; its sides are said in the words.
  const narrow = useThree((state) => state.size.width < NARROW);
  const bare = whole && narrow;
  const labels: SceneLabel[] = [];
  if (onOpenPart && !whole) labels.push(...partSpots(config, openedPart, onOpenPart, t));
  let alerted: AlertedHouse[] = [];
  if (fit) {
    const place = plotInScene(fit, config.id);
    const moved = <T extends SceneLabel>(label: T): T => ({
      ...label,
      at: [label.at[0] + place.x, label.at[1], label.at[2] + place.z],
      pin: label.pin && { x0: label.pin.x0 + place.x, x1: label.pin.x1 + place.x, z0: label.pin.z0 + place.z, z1: label.pin.z1 + place.z },
    });
    // Over the open shed its parts have their names; its own would only stand among them.
    labels.push(...houseSpots(fit, houses, config.id, place, t, onOpenHouse, bare).filter((label) => whole || label.id !== config.id).map(moved));
    if (whole && !bare) {
      // The pieces' names first, the largest first, then the metres of the sides.
      const ground = [...(pieces ? pieceSpots(pieces, t) : []), ...groundSpots(fit, t, Boolean(pieces?.uses.length))];
      labels.push(...ground.map(({ id, at, words }) => moved({ id, at, node: <GroundWords>{words}</GroundWords> })));
    }
    // The letters of the drawn plan; the key beside the picture says which is which.
    if (bare) labels.push(...(pieces?.uses ?? []).map((use, i) => moved({ id: `land-${use.kind}-${use.index}`, at: [use.x, 0.2, use.z], node: <GroundWords>{String.fromCharCode(65 + i)}</GroundWords> })));
    alerted = houses.flatMap((house): AlertedHouse[] => {
      const row = mainRow(fit.placed.filter((shed) => shed.houseId === house.id));
      const at: [number, number, number] | null =
        // The open shed is drawn whether or not it has a place: its badge stands over it in both views.
        house.id === config.id ? [0, house.ridgeHeight + 2.2, 0] : row ? [(row.x0 + row.x1) / 2 + place.x, house.ridgeHeight + 4.2, (row.z0 + row.z1) / 2 + place.z] : null;
      return at ? [{ id: house.id, birdType: house.birdType, at }] : [];
    });
  } else {
    alerted = alertPlaces(config, placed);
    if (onOpenHouse) {
      for (const { shed, x } of placed) {
        const own = houses.find((house) => house.id === shed.id);
        const twice = houses.filter((house) => house.birdType === shed.birdType).length > 1;
        const sheds = shed.shedCount === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: shed.shedCount });
        // Unnamed, a house of its own bird is known by the bird, as ever; two of one bird need their numbers.
        const bird = t(optionKey('bird', shed.birdType));
        const name = own?.named ? own.name : twice ? `${houseLabel(config, shed.id, t)} · ${bird}` : bird;
        labels.push({
          id: shed.id,
          at: [x, shed.ridgeHeight + 1, 0],
          tappable: true,
          node: <OtherShedName house={shed.id} words={`${name} · ${sheds}`} onOpen={() => onOpenHouse(shed.id)} />,
        });
      }
    }
  }
  if (alerts) labels.push(...alertSpots(alerted, alerts, t));
  return <SpreadLabels labels={labels} zIndexRange={[16, 0]} clear={clear} />;
}
