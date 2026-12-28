import type { FarmConfig } from '@/types/farm';
import { PartName } from './PartName';

/** The parts of the shed with a named button on the model. */
export type ModelPart = 'birds' | 'roof' | 'feed' | 'water' | 'size';

/** Around the outside of the shed, far enough apart that the names never sit on each other. */
function placesFor({ length, width, eavesHeight, ridgeHeight }: FarmConfig): Record<ModelPart, [number, number, number]> {
  return {
    roof: [0, ridgeHeight, -length * 0.12],
    // Above the door, which is itself a part to tap.
    birds: [0, eavesHeight * 1.05, length / 2],
    feed: [width / 2, eavesHeight * 0.5, length * 0.24],
    water: [width / 2, eavesHeight * 0.5, -length * 0.1],
    size: [width / 2, 0, length / 2],
  };
}

/** The part names with their places, but for the one that is open. */
export function partSpots(config: FarmConfig, opened: ModelPart | null, onOpen: (part: ModelPart) => void, t: (key: string) => string) {
  const places = placesFor(config);
  return (Object.keys(places) as ModelPart[])
    .filter((part) => part !== opened)
    .map((part) => ({ id: `part-${part}`, part, at: places[part], tappable: true, node: <PartName part={part} words={t(`part.${part}`)} onOpen={onOpen} /> }));
}
