import { formatNumber } from '@/lib/format';
import type { LandFit } from '@/types/land';
import { plotParts, type Ground } from './birdSpace';

/** The metre labels and names of the ground, each at its place from the plot's middle. */
export function groundSpots(fit: LandFit, t: (key: string, vars?: Record<string, string | number>) => string): Array<{ id: string; at: [number, number, number]; words: string }> {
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
  if (reserved) spots.push({ id: 'land-reserved', at: [middle(reserved)[0], 0.2, reserved.z0 + (reserved.z1 - reserved.z0) * 0.25], words: t('land.view.reserved') });
  return spots;
}
