import type { SectionId } from '@/types/plan';
import type { PhotoName } from './Photo';

/** One photo for each part of a farm, on the home page and at the top of that part's own panel. In the farm's order. */
export const SECTION_PHOTO: Record<SectionId, PhotoName> = {
  sheds: 'land-above',
  water: 'water-line',
  feed: 'feed-grain',
  chickens: 'chicks-brooder',
  manure: 'manure-compost',
  climate: 'shed-monsoon',
  money: 'project-papers',
};

export const PHOTO_SECTIONS = Object.keys(SECTION_PHOTO) as SectionId[];

/** One photo for each kind of farm. */
export const BIRD_PHOTO: Record<string, PhotoName> = {
  broiler: 'broilers-close',
  'layer-cage': 'layer-cages',
  'layer-floor': 'layers-litter',
  desi: 'desi-yard',
};
