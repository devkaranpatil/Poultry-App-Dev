import type { SectionId } from '@/types/plan';
import type { ArtName } from './Art';

/** The 3D picture of each part of a farm. */
export const SECTION_ART: Record<SectionId, ArtName> = {
  sheds: 'shed',
  water: 'water',
  feed: 'feed',
  chickens: 'hen-broiler',
  manure: 'manure',
  climate: 'climate',
  money: 'money',
};

/** The 3D picture of each kind of bird. */
export const BIRD_ART: Record<string, ArtName> = {
  broiler: 'hen-broiler',
  'layer-cage': 'hen-layer',
  'layer-floor': 'hen-layer',
  desi: 'hen-desi',
};
