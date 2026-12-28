import limits from '../../shared/poultry-limits.json';
import type { FarmConfig, ShedGroup } from '@/types/farm';

/**
 * Clear ground between sheds of different birds, in metres: 100 feet in DAHD's General Guidelines for Biosecurity
 * (August 2015), farm location and design, point 16. Source `dahd-biosecurity-general-2015` in shared/poultry-norms.json.
 * Between sheds of one bird, the planner's usual gap (shared/poultry-limits.json).
 */
export const OTHER_BIRDS_GAP_M = 30.5;

export interface PlacedShed {
  shed: ShedGroup;
  /** Where its middle stands across the farm; the open shed stands at 0. */
  x: number;
}

/** The farm's other houses beside the open one, by turns on its left and right, and the ground they all take. */
export function farmYard({ birdType, length, width, others = [] }: Pick<FarmConfig, 'birdType' | 'length' | 'width' | 'others'>): { placed: PlacedShed[]; length: number; width: number } {
  const edge = { left: { x: width / 2, birdType }, right: { x: width / 2, birdType } };
  const placed = others.map((shed, index) => {
    const side = index % 2 === 0 ? 'left' : 'right';
    // Two houses of one bird stand as near as two of its sheds: the official distance is between different birds.
    const gap = edge[side].birdType === shed.birdType ? limits.plannerShedGap : OTHER_BIRDS_GAP_M;
    const x = edge[side].x + gap + shed.width / 2;
    edge[side] = { x: x + shed.width / 2, birdType: shed.birdType };
    return { shed, x: side === 'left' ? -x : x };
  });
  return { placed, length: Math.max(length, ...others.map((shed) => shed.length)), width: 2 * Math.max(edge.left.x, edge.right.x) };
}
