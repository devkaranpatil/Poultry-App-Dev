import { useId, useState } from 'react';
import { useI18n } from '@/context/I18nContext';
import { plotParts, type Ground } from '@/components/farm/scene/birdSpace';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { optionKey, type BirdType } from '@/types/farm';
import type { LandFit } from '@/types/land';
import { Notice } from './States';

/** A round length for the scale bar: the largest of 1, 2 or 5 and their tens that is at most `most` metres. */
function roundLength(most: number): number {
  const ten = 10 ** Math.floor(Math.log10(most));
  return (most >= 5 * ten ? 5 : most >= 2 * ten ? 2 : 1) * ten;
}

const Pointer = ({ children }: { children: number }) => (
  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-foreground bg-card text-label-13 font-bold leading-none text-foreground">{children}</span>
);

/**
 * The land from above, to scale: its edge, the strip kept free, the ground kept for other uses and every shed. Houses are
 * told apart by number and name. Under it, the same in words; there each house is a button, so a shed that is only a few
 * pixels wide on a phone still has a full-sized place to tap, and the keyboard and screen readers have one way in.
 */
export function LandPlan({
  fit,
  houses,
  openHouseId,
  onOpenHouse,
  className,
}: {
  fit: LandFit;
  houses: Array<{ id: string; name: string; birdType: BirdType }>;
  openHouseId: string;
  onOpenHouse?: (id: string) => void;
  className?: string;
}) {
  const { t } = useI18n();
  const hatch = useId();
  const [pointed, setPointed] = useState<string | null>(null);
  const parts = plotParts(fit);
  if (!parts) return <Notice>{t('land.view.noLand')}</Notice>;

  const { plot, inner, reserved } = parts;
  // Sheds lie across the screen where the plot allows it: their names then have the most room.
  const turned = fit.plot.lengthM * 1.3 >= fit.plot.widthM;
  const box = (g: Ground) =>
    turned
      ? { x: g.z0, y: -g.x1, width: g.z1 - g.z0, height: g.x1 - g.x0 }
      : { x: g.x0, y: g.z0, width: g.x1 - g.x0, height: g.z1 - g.z0 };
  const land = box(plot);
  const pad = Math.max(land.width, land.height) * 0.015;
  const view = { x: land.x - pad, y: land.y - pad, width: land.width + pad * 2, height: land.height + pad * 2 };
  const bar = roundLength(view.width / 3);

  const rows = houses.map((house, i) => {
    const sheds = fit.placed
      .filter((shed) => shed.houseId === house.id)
      .map((shed) => ({
        key: shed.index,
        lengthM: shed.lengthM,
        widthM: shed.widthM,
        ...box({ x0: shed.x - shed.widthM / 2, x1: shed.x + shed.widthM / 2, z0: shed.z - shed.lengthM / 2, z1: shed.z + shed.lengthM / 2 }),
      }));
    return { house, number: i + 1, sheds, open: house.id === openHouseId };
  });
  const shedWords = (count: number) => (count === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: formatNumber(count) }));

  return (
    <figure data-testid="land-plan" className={cn('space-y-3', className)}>
      {/* Never taller than a phone's screen leaves room for: a plot deeper than it is wide gets a narrower picture. */}
      <div className="mx-auto" style={{ width: `min(100%, ${((26 * view.width) / view.height).toFixed(2)}rem)` }}>
        <div className="relative" style={{ aspectRatio: `${view.width} / ${view.height}` }}>
          <svg
            role="img"
            aria-label={t('land.view.planName', { length: formatNumber(fit.plot.lengthM), width: formatNumber(fit.plot.widthM), sheds: shedWords(fit.placed.length) })}
            viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
            className="absolute inset-0 h-full w-full"
          >
            <defs>
              <pattern id={hatch} width={view.width / 45} height={view.width / 45} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={view.width / 45} height={view.width / 45} className="fill-secondary" />
                <rect width={view.width / 110} height={view.width / 45} className="fill-muted-foreground/50" />
              </pattern>
            </defs>
            <rect {...land} className="fill-secondary" />
            {reserved ? <rect {...box(reserved)} fill={`url(#${hatch})`} data-testid="plan-reserved" /> : null}
            {inner && fit.edgeM > 0 ? (
              <rect {...box(inner)} data-testid="plan-edge" className="fill-card stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
            ) : null}
            <rect {...land} fill="none" className="stroke-foreground" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            {rows.map(({ house, sheds, open }) => (
              <g
                key={house.id}
                data-testid={`plan-house-${house.id}`}
                className={cn('stroke-foreground', open ? 'fill-primary' : 'fill-accent', onOpenHouse && 'cursor-pointer')}
                strokeWidth={pointed === house.id ? 4 : 1.5}
                onClick={onOpenHouse ? () => onOpenHouse(house.id) : undefined}
                onPointerEnter={() => setPointed(house.id)}
                onPointerLeave={() => setPointed(null)}
              >
                {sheds.map(({ key, x, y, width, height }) => (
                  <rect key={key} x={x} y={y} width={width} height={height} vectorEffect="non-scaling-stroke" />
                ))}
              </g>
            ))}
          </svg>
          {/* Outside the SVG, so the letters keep their size however large the land is. */}
          {rows.map(({ house, number, sheds, open }) => {
            const shed = sheds[Math.floor((sheds.length - 1) / 2)];
            if (!shed) return null;
            const share = shed.width / view.width;
            return (
              <span
                key={house.id}
                aria-hidden="true"
                className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1"
                style={{ left: `${((shed.x + shed.width / 2 - view.x) / view.width) * 100}%`, top: `${((shed.y + shed.height / 2 - view.y) / view.height) * 100}%`, maxWidth: `${share * 96}%` }}
              >
                <Pointer>{number}</Pointer>
                {share > 0.25 ? <span className={cn('truncate text-label-13 font-semibold leading-tight', open && 'text-primary-foreground')}>{house.name}</span> : null}
              </span>
            );
          })}
        </div>
        <div aria-hidden="true" className="mt-2" data-testid="plan-scale">
          <div className="h-2 border-2 border-t-0 border-foreground" style={{ width: `${(bar / view.width) * 100}%` }} />
          <span className="text-label-13 text-muted-foreground">{t('land.view.metres', { n: formatNumber(bar) })}</span>
        </div>
      </div>

      <figcaption className="space-y-1 text-copy-14 leading-relaxed text-muted-foreground">
        <p>{t('land.view.size', { length: formatNumber(fit.plot.lengthM), width: formatNumber(fit.plot.widthM) })}</p>
        {fit.plot.assumedSquare ? <p>{t('land.view.square')}</p> : null}
        {fit.edgeM > 0 ? <p>{t(inner ? 'land.view.edgeLine' : 'land.view.edgeAll', { n: formatNumber(fit.edgeM) })}</p> : null}
        {reserved ? <p>{t('land.view.reservedLine', { area: formatNumber(Math.round((reserved.x1 - reserved.x0) * (reserved.z1 - reserved.z0))) })}</p> : null}
        {fit.unplaced > 0 ? (
          <p className="font-semibold text-warning">{fit.unplaced === 1 ? t('land.view.unplacedOne') : t('land.view.unplaced', { count: formatNumber(fit.unplaced) })}</p>
        ) : null}
      </figcaption>

      <ul aria-label={t('land.view.houses')} className="space-y-2">
        {rows.map(({ house, number, sheds, open }) => {
          const facts = [t(optionKey('bird', house.birdType)), ...(sheds.length > 0 ? [shedWords(sheds.length), t('land.view.shedSize', { length: formatNumber(sheds[0].lengthM), width: formatNumber(sheds[0].widthM) })] : [t('land.view.notPlaced')])];
          const words = (
            <>
              <Pointer>{number}</Pointer>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-copy-16 font-semibold" title={house.name}>
                  {house.name}
                </span>
                <span className="block text-copy-14 text-muted-foreground">{facts.join(' · ')}</span>
              </span>
              {open ? <span className="shrink-0 text-copy-14 font-semibold text-primary">{t('land.view.open')}</span> : null}
            </>
          );
          const look = cn('flex min-h-12 w-full items-center gap-3 rounded-xl border-2 px-3 py-1.5 text-left leading-tight', open ? 'border-primary bg-accent' : 'border-border bg-card');
          return (
            <li key={house.id}>
              {onOpenHouse ? (
                <button
                  type="button"
                  aria-pressed={open}
                  onClick={() => onOpenHouse(house.id)}
                  onFocus={() => setPointed(house.id)}
                  onBlur={() => setPointed(null)}
                  onPointerEnter={() => setPointed(house.id)}
                  onPointerLeave={() => setPointed(null)}
                  className={cn(look, 'hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
                >
                  {words}
                </button>
              ) : (
                <div className={look}>{words}</div>
              )}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
