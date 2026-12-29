import { formatNumber } from '@/lib/format';
import type { LandFit } from '@/types/land';
import { plotParts, type Ground } from './birdSpace';

/** The colours of the ground in 3D, here so that the key beside the picture shows the same ones. */
export const GROUND = {
  lease: { tint: '#e3a82b', mark: '#8a5a00' },
  buy: { tint: '#3f7fc4', mark: '#12477f' },
  /** Ground kept but not decided: bare and hatched. */
  bare: '#c9c4b6',
  hatch: '#6c6e68',
  low: '#3f8f34',
  middle: '#5d8f57',
  tall: '#86a23c',
  rice: '#a6d04f',
  soil: '#8a6a45',
  paddy: '#6f6247',
  water: '#3d86a8',
  bank: '#a2906c',
  road: '#8f877a',
  rut: '#5f584d',
  yard: '#b9a57e',
  wall: '#e4ddcf',
  roof: '#a4503a',
};

export type CropLook = 'low' | 'middle' | 'tall' | 'rice';
/** The look of a crop by its id (shared/crop-norms.json); a crop not named here is a low one. */
const LOOKS = new Map<string, CropLook>([['sugarcane', 'tall'], ['maize', 'tall'], ['sorghum', 'tall'], ['sunflower', 'tall'], ['cotton', 'middle'], ['rice', 'rice']]);
export const cropLook = (crop = ''): CropLook => LOOKS.get(crop) ?? 'low';

/**
 * The metre labels and names of the ground, each at its place from the plot's middle. `used`: what the kept ground is for
 * is given, so its pieces are named and it has no one name of its own.
 */
export function groundSpots(fit: LandFit, t: (key: string, vars?: Record<string, string | number>) => string, used = false): Array<{ id: string; at: [number, number, number]; words: string }> {
  const parts = plotParts(fit);
  if (!parts) return [];
  const { plot, inner, reserved } = parts;
  const metres = (value: number) => t(fit.plot.assumedSquare ? 'land.view.aboutMetres' : 'land.view.metres', { n: formatNumber(value) });
  const middle = (g: Ground): [number, number] => [(g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2];
  const spots: Array<{ id: string; at: [number, number, number]; words: string }> = [
    { id: 'land-width', at: [middle(plot)[0], 0.2, plot.z1], words: metres(fit.plot.widthM) },
    { id: 'land-length', at: [plot.x1, 0.2, middle(plot)[1]], words: metres(fit.plot.lengthM) },
  ];
  if (inner && fit.edgeM > 0) spots.push({ id: 'land-edge', at: [plot.x0 + fit.edgeM / 2, 0.2, inner.z0 + (inner.z1 - inner.z0) * 0.8], words: t('land.view.keptFree', { n: formatNumber(fit.edgeM) }) });
  if (reserved && !used) spots.push({ id: 'land-reserved', at: [middle(reserved)[0], 0.2, reserved.z0 + (reserved.z1 - reserved.z0) * 0.25], words: t('land.view.reserved') });
  return spots;
}
