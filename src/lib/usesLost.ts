import { CROP_IDS } from '@/lib/houseRules';
import type { LandUse } from '@/types/land';

/** A use the kept ground no longer holds in full: what it was, and the square metres left of it. */
export interface LostUse {
  use: LandUse;
  left: number;
}

/** The uses a change cut or removed. Uses are cut from the last one, so each keeps its place in the list. */
export const usesLost = (before: readonly LandUse[], after: readonly LandUse[]): LostUse[] =>
  before.flatMap((use, i) => {
    const left = after[i]?.areaSqm ?? 0;
    return left < use.areaSqm - 0.001 ? [{ use, left }] : [];
  });

/** What a use is called: a crop by its name, anything else by its kind. */
export const nameOfUse = ({ kind, crop }: LandUse, t: (key: string) => string) => t(kind === 'crop' && CROP_IDS.has(crop) ? `land.crop.${crop}` : `land.uses.${kind}`);
