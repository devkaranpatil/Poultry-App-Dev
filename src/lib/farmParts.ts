import { sectionOfPart } from '@/lib/farmSections';
import { PART_ORDER, partLabelKey, type EditablePart } from '@/lib/sceneEdit';
import type { SectionId } from '@/types/plan';

/** What can be opened on the farm screen: the parts of the shed, and those that have no shape of their own in 3D. */
export type FarmPart = EditablePart | 'land' | 'space' | 'water' | 'manure' | 'climate';

export const FARM_PARTS: FarmPart[] = [...PART_ORDER, 'land', 'space', 'water', 'manure', 'climate'];

const LABEL: Partial<Record<FarmPart, string>> = { land: 'land.screen.part.land', space: 'land.screen.part.space', water: 'farm.section.water', manure: 'farm.section.manure', climate: 'farm3d.climate' };

export const isScenePart = (part: FarmPart | null): part is EditablePart => part !== null && !LABEL[part];

export const farmPartLabelKey = (part: FarmPart) => LABEL[part] ?? partLabelKey(part as EditablePart);

/** The section whose needs, costs, tips and sources belong to a part. Its name is also the part's address. */
export const sectionForPart = (part: FarmPart): SectionId =>
  part === 'land' || part === 'space' ? 'sheds' : isScenePart(part) ? sectionOfPart(part) : (part as SectionId);

/** The part an address opens. Several parts share the address of the shed; the first of them stands for it. */
export function partForSection(section: SectionId): FarmPart | null {
  return FARM_PARTS.find((part) => sectionForPart(part) === section) ?? null;
}
