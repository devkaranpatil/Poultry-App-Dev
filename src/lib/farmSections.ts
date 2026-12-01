import type { DesignTab } from '@/components/farm/designTabs';
import type { EditablePart } from '@/lib/sceneEdit';
import type { ViewName } from '@/lib/viewportKeys';
import type { SectionId } from '@/types/plan';

/** The designer's control groups each section shows on the Farm tab (spec section 5). */
export const SECTION_TABS: Record<SectionId, DesignTab[]> = {
  sheds: ['size', 'housing', 'roof', 'frame', 'roofSheet', 'sideWalls', 'entry'],
  chickens: ['birds'],
  feed: ['feeding'],
  water: [],
  climate: ['location'],
  manure: [],
  money: [],
};

/** Where the 3D camera goes when a section opens; only views the 3D panel already has. */
export const SECTION_VIEW: Record<SectionId, ViewName> = {
  sheds: 'auto',
  chickens: 'inside',
  feed: 'focus-feeding',
  water: 'inside',
  climate: 'focus-fans',
  manure: 'inside',
  money: 'auto',
};

/** The section that holds a designer tab. */
export function sectionOfTab(tab: DesignTab): SectionId {
  const found = (Object.keys(SECTION_TABS) as SectionId[]).find((id) => SECTION_TABS[id].includes(tab));
  return found ?? 'sheds';
}

/** The section to open when the farmer clicks a part of the 3D model (a part's name is its designer tab). */
export function sectionOfPart(part: EditablePart): SectionId {
  return sectionOfTab(part);
}
