// Cost line items from backend/services/poultry/sections.js → the existing cost wording. Screens and reports both
// label section costs through this file, so a line reads the same everywhere.
export const SECTION_COST_KEYS: Record<string, string> = {
  civil: 'cost.civil',
  roofSheet: 'cost.roofSheet',
  sideWalls: 'cost.sideWalls',
  entry: 'cost.entry',
  equipment: 'cost.equipment',
  fencing: 'cost.fencing',
  waterSupply: 'cost.water',
  feedStore: 'cost.feedStore',
  feedFirstBatch: 'cost.feed',
  chicks: 'cost.chicks',
  vaccines: 'cost.vaccines',
  insurance: 'cost.insurance',
  electrical: 'cost.electrical',
  labourFirstBatch: 'cost.labour',
};

export type CostTranslate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * One section cost line in words. `chicks` fills the count in "Chicks (1,130)" and is already formatted, because the
 * screens format with formatNumber and the report with toLocaleString('en-IN').
 */
export function sectionCostLabel(item: string, tr: CostTranslate, chicks: string): string {
  return tr(SECTION_COST_KEYS[item] ?? item, { chicks });
}
