import type { FarmConfig } from '@/types/farm';

/**
 * The farm "Try demo" opens: a small open-sided broiler shed near Nagpur, the same project the AI evaluation
 * (datasets/eval/assistant-questions.json) is scored on, so its figures and the advisor's answers are tested ones.
 */
export const DEMO_FARM: FarmConfig = {
  id: 'h1',
  length: 14,
  width: 7,
  eavesHeight: 2.1,
  ridgeHeight: 3.5,
  housingSystem: 'open-sided',
  roofType: 'gable',
  frameMaterial: 'steel-truss',
  roofSheet: 'gi-sheet',
  sideWalls: 'mesh-curtain',
  entry: 'door-footbath',
  birdType: 'broiler',
  stockingDensity: null,
  cageTiers: 3,
  shedCount: 1,
  feedingSystem: 'manual',
  farmingModel: 'independent',
  beneficiaryCategory: 'general',
  state: 'Maharashtra',
  district: 'Nagpur',
};
