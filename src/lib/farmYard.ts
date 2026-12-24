import type { FarmConfig, ShedGroup } from '@/types/farm';

/**
 * Clear ground between sheds of different birds, in metres: 100 feet in DAHD's General Guidelines for Biosecurity
 * (August 2015), farm location and design, point 16. Source `dahd-biosecurity-general-2015` in shared/poultry-norms.json.
 */
export const OTHER_BIRDS_GAP_M = 30.5;

export interface PlacedShed {
  shed: ShedGroup;
  /** Where its middle stands across the farm; the open shed stands at 0. */
  x: number;
}

/** The sheds of the farm's other birds beside the open one, by turns on its left and right, and the ground they all take. */
export function farmYard({ length, width, others = [] }: Pick<FarmConfig, 'length' | 'width' | 'others'>): { placed: PlacedShed[]; length: number; width: number } {
  const edge = { left: width / 2, right: width / 2 };
  const placed = others.map((shed, index) => {
    const side = index % 2 === 0 ? 'left' : 'right';
    const x = edge[side] + OTHER_BIRDS_GAP_M + shed.width / 2;
    edge[side] = x + shed.width / 2;
    return { shed, x: side === 'left' ? -x : x };
  });
  return { placed, length: Math.max(length, ...others.map((shed) => shed.length)), width: 2 * Math.max(edge.left, edge.right) };
}
