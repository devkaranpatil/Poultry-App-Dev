import { useId, useState } from 'react';
import { useI18n } from '@/context/I18nContext';
import { groundOf, mainRow, plotParts, spreadLabels, type Ground } from '@/components/farm/scene/birdSpace';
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

/** The size of a picture on a small phone, in pixels, for keeping names apart; on a wider screen they only get further apart. */
const PHONE = { width: 280, height: 416 };
const BADGE = 26;
/** The ground beside the sheds that a line of numbers takes, its lines included. */
const ROOM = 64;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface House {
  id: string;
  name: string;
  number: number;
  open: boolean;
  sheds: Box[];
  /** Its longest row of sheds, where its number goes. */
  row: Box | null;
}

/** How large a view is on a small phone. */
function onPhone(view: Box) {
  const width = Math.min(PHONE.width, (PHONE.height * view.width) / view.height);
  return { width, height: (width * view.height) / view.width, scale: width / view.width };
}

/** The smallest piece of the picture with all the sheds in it. */
function built(houses: House[]): Box {
  const sheds = houses.flatMap((house) => house.sheds);
  const x = Math.min(...sheds.map((shed) => shed.x));
  const y = Math.min(...sheds.map((shed) => shed.y));
  return { x, y, width: Math.max(...sheds.map((shed) => shed.x + shed.width)) - x, height: Math.max(...sheds.map((shed) => shed.y + shed.height)) - y };
}

/** Where the houses' numbers and names go: numbers first, all apart; then the names that have room over their own sheds. */
function badges(view: Box, houses: House[]) {
  const phone = onPhone(view);
  const shown = houses.flatMap(({ row, ...house }) => (row ? [{ house, row, x: (row.x + row.width / 2 - view.x) * phone.scale, y: (row.y + row.height / 2 - view.y) * phone.scale, width: BADGE, height: BADGE }] : []));
  if (shown.length === 0) return [];
  // Numbers without room over their sheds stand clear of all sheds, on the side where the land is empty.
  const all = built(houses);
  const down = Math.max(...shown.map((a) => a.y)) - Math.min(...shown.map((a) => a.y)) > Math.max(...shown.map((a) => a.x)) - Math.min(...shown.map((a) => a.x));
  const beside = down ? (all.x + all.width - view.x) * phone.scale - Math.max(...shown.map((a) => a.x)) : (all.y + all.height - view.y) * phone.scale - Math.max(...shown.map((a) => a.y));
  const spots = spreadLabels(shown, phone, beside + ROOM - BADGE / 2);
  const sizes = shown.map((label, i) => ({ ...label, ...spots[i], moved: Math.hypot(spots[i].x - label.x, spots[i].y - label.y) > 1, place: { x: label.x, y: label.y } }));
  return sizes.map((label, i) => {
    const room = label.row.width * phone.scale * 0.96;
    const clear = sizes.every((other, k) => k === i || Math.abs(other.y - label.y) >= BADGE || Math.abs(other.x - label.x) >= (room + Math.max(BADGE, other.row.width * phone.scale)) / 2);
    return { ...label, named: !label.moved && room > 70 && clear, share: (room / phone.width) * 100, left: (label.x / phone.width) * 100, top: (label.y / phone.height) * 100, phone };
  });
}

const crowded = (view: Box, houses: House[]) => badges(view, houses).some((badge) => badge.moved);

/** The view, made larger to the right and below until numbers that need it have room beside the sheds. */
function withRoom(view: Box, houses: House[]): Box {
  if (!crowded(view, houses)) return view;
  const all = built(houses);
  const next = { ...view };
  for (let i = 0; i < 100; i += 1) {
    const { scale } = onPhone(next);
    const right = (next.x + next.width - all.x - all.width) * scale;
    const below = (next.y + next.height - all.y - all.height) * scale;
    if (all.height > all.width ? right >= ROOM : below >= ROOM) break;
    if (all.height > all.width) next.width *= 1.05;
    else next.height *= 1.05;
  }
  return next;
}

/** A line between two places given in a phone's pixels, in the picture's metres. */
const lineTo = (view: Box, from: { x: number; y: number }, to: { x: number; y: number }, scale: number) => ({
  x1: view.x + from.x / scale,
  y1: view.y + from.y / scale,
  x2: view.x + to.x / scale,
  y2: view.y + to.y / scale,
});

interface PictureProps {
  /** The ground to show, in metres on the screen's axes. */
  view: Box;
  land: Box;
  inner: Box | null;
  reserved: Box | null;
  houses: House[];
  /** The small picture of the whole plot: no numbers, and a box round the part shown larger. */
  mark?: Box;
  label: string;
  pointed: string | null;
  onPoint?: (id: string | null) => void;
  onOpenHouse?: (id: string) => void;
}

function Picture({ view, land, inner, reserved, houses, mark, label, pointed, onPoint, onOpenHouse }: PictureProps) {
  const { t } = useI18n();
  const hatch = useId();
  const bar = roundLength(mark ? view.width / 1.8 : view.width / 3);
  const names = mark ? [] : badges(view, houses);
  const stripe = view.width / (mark ? 20 : 45);
  return (
    // Never taller than a phone's screen leaves room for: a plot deeper than it is wide gets a narrower picture.
    <div className={mark ? undefined : 'mx-auto'} style={{ width: `min(100%, ${(((mark ? 7 : 26) * view.width) / view.height).toFixed(2)}rem)` }}>
      <div className="relative" style={{ aspectRatio: `${view.width} / ${view.height}` }}>
        <svg role="img" aria-label={label} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} className="absolute inset-0 h-full w-full">
          <defs>
            <pattern id={hatch} width={stripe} height={stripe} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={stripe} height={stripe} className="fill-secondary" />
              <rect width={stripe * 0.4} height={stripe} className="fill-muted-foreground/50" />
            </pattern>
          </defs>
          <rect {...land} className="fill-secondary" />
          {reserved ? <rect {...reserved} fill={`url(#${hatch})`} data-testid={mark ? undefined : 'plan-reserved'} /> : null}
          {inner ? (
            <rect
              {...inner}
              data-testid={mark ? undefined : 'plan-inner'}
              className={cn('fill-card', !mark && 'stroke-muted-foreground')}
              strokeWidth={1.5}
              strokeDasharray="5 4"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          <rect {...land} fill="none" className="stroke-foreground" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          {houses.map(({ id, sheds, open }) => (
            <g
              key={id}
              data-testid={mark ? undefined : `plan-house-${id}`}
              className={cn('stroke-foreground', open ? 'fill-primary' : 'fill-accent', onOpenHouse && 'cursor-pointer')}
              strokeWidth={mark ? 0.5 : pointed === id ? 4 : 1.5}
              onClick={onOpenHouse ? () => onOpenHouse(id) : undefined}
              onPointerEnter={() => onPoint?.(id)}
              onPointerLeave={() => onPoint?.(null)}
            >
              {sheds.map((shed, i) => (
                <rect key={i} {...shed} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          ))}
          {mark ? <rect {...mark} data-testid="plan-mark" fill="none" className="stroke-primary" strokeWidth={3} vectorEffect="non-scaling-stroke" /> : null}
          {names.map(({ house, moved, x, y, place, phone }) =>
            moved ? (
              <g key={house.id} data-testid={`plan-line-${house.id}`} className="pointer-events-none" strokeLinecap="round">
                <line {...lineTo(view, { x, y }, place, phone.scale)} className="stroke-foreground" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                {/* A dot on the house the number is about, light round dark so that it shows on every shed. */}
                <line {...lineTo(view, place, place, phone.scale)} className="stroke-card" strokeWidth={9} vectorEffect="non-scaling-stroke" />
                <line {...lineTo(view, place, place, phone.scale)} className="stroke-foreground" strokeWidth={5} vectorEffect="non-scaling-stroke" />
              </g>
            ) : null
          )}
        </svg>
        {/* Outside the SVG, so the letters keep their size however large the land is. */}
        {names.map(({ house, named, left, top, share }) => (
          <span
            key={house.id}
            aria-hidden="true"
            data-testid={`plan-badge-${house.id}`}
            className={cn(
              'pointer-events-none absolute flex h-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-1 rounded-full border border-foreground bg-card text-label-13 font-bold leading-none text-foreground',
              named ? 'px-2' : 'w-6'
            )}
            style={{ left: `${left}%`, top: `${top}%`, maxWidth: named ? `${share}%` : undefined }}
          >
            {house.number}
            {named ? <span className="truncate font-semibold leading-tight">{house.name}</span> : null}
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="mt-2" data-testid={mark ? 'plan-scale-whole' : 'plan-scale'}>
        <div className="h-2 border-2 border-t-0 border-foreground" style={{ width: `${(bar / view.width) * 100}%` }} />
        <span className="text-label-13 text-muted-foreground">{t('land.view.metres', { n: formatNumber(bar) })}</span>
      </div>
    </div>
  );
}

/** The part of the plot with the sheds, when drawing only that makes them clearly larger and they need it; null otherwise. */
function closer(view: Box, houses: House[], margin: number): Box | null {
  const sheds = houses.flatMap((house) => house.sheds);
  if (sheds.length === 0) return null;
  const all = built(houses);
  const x = Math.max(view.x, all.x - margin);
  const y = Math.max(view.y, all.y - margin);
  const near = withRoom(
    { x, y, width: Math.min(view.x + view.width, all.x + all.width + margin) - x, height: Math.min(view.y + view.height, all.y + all.height + margin) - y },
    houses
  );
  const { scale } = onPhone(view);
  const gain = onPhone(near).scale / scale;
  const thinnest = Math.min(...sheds.map((shed) => Math.min(shed.width, shed.height))) * scale;
  return (gain >= 1.8 && thinnest < 12) || (gain >= 1.25 && crowded(view, houses)) ? near : null;
}

/**
 * The land from above, to scale: its edge, the strip kept free, the ground kept for other uses and every shed. Houses are
 * told apart by number and name. On land far larger than its sheds, the part with the sheds is drawn larger under a small
 * picture of the whole. Then the same in words; there each house is a button, so a shed that is only a few pixels wide on
 * a phone still has a full-sized place to tap, and the keyboard and screen readers have one way in.
 */
export function LandPlan({
  fit,
  houses,
  openHouseId,
  onOpenHouse,
  className,
}: {
  fit: LandFit;
  /** In the order of LandSheds': the number of a house is the same in both. */
  houses: Array<{ id: string; name: string; birdType: BirdType }>;
  openHouseId: string;
  onOpenHouse?: (id: string) => void;
  className?: string;
}) {
  const { t } = useI18n();
  const [pointed, setPointed] = useState<string | null>(null);
  const parts = plotParts(fit);
  if (!parts) return <Notice>{t('land.view.noLand')}</Notice>;

  const { plot, inner, reserved, takenBy } = parts;
  // Sheds lie across the screen where the plot allows it: their names then have the most room.
  const turned = fit.plot.lengthM * 1.3 >= fit.plot.widthM;
  const box = (g: Ground): Box =>
    turned
      ? { x: g.z0, y: -g.x1, width: g.z1 - g.z0, height: g.x1 - g.x0 }
      : { x: g.x0, y: g.z0, width: g.x1 - g.x0, height: g.z1 - g.z0 };
  const land = box(plot);
  const pad = Math.max(land.width, land.height) * 0.015;
  const view = { x: land.x - pad, y: land.y - pad, width: land.width + pad * 2, height: land.height + pad * 2 };

  const rows = houses.map((house, i) => {
    const placed = fit.placed.filter((shed) => shed.houseId === house.id);
    const row = mainRow(placed);
    return { ...house, number: i + 1, open: house.id === openHouseId, placed, sheds: placed.map((shed) => box(groundOf([shed]))), row: row && box(row) };
  });
  const shedWords = (count: number) => (count === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: formatNumber(count) }));
  // The farmer's own words for a plot: its long side is its length, whichever way the sheds run.
  const length = formatNumber(Math.max(fit.plot.lengthM, fit.plot.widthM));
  const width = formatNumber(Math.min(fit.plot.lengthM, fit.plot.widthM));
  const near = closer(view, rows, fit.edgeM * 1.3);
  const picture = {
    land,
    inner: inner && box(inner),
    reserved: reserved && box(reserved),
    houses: rows,
    pointed,
    label: t('land.view.planName', { length, width, sheds: shedWords(fit.placed.length) }),
  };
  const edge = { n: formatNumber(fit.edgeM) };

  return (
    <figure data-testid="land-plan" className={cn('space-y-3', className)}>
      {near ? (
        <>
          <div className="flex items-center gap-4">
            <div className="w-28 shrink-0">
              <Picture {...picture} view={view} mark={near} />
            </div>
            <p className="text-copy-14 leading-relaxed text-muted-foreground">{t('land.view.whole')}</p>
          </div>
          <Picture {...picture} label={t('land.view.part')} view={near} onPoint={setPointed} onOpenHouse={onOpenHouse} />
        </>
      ) : (
        <Picture {...picture} view={withRoom(view, rows)} onPoint={setPointed} onOpenHouse={onOpenHouse} />
      )}

      <figcaption className="space-y-1 text-copy-14 leading-relaxed text-muted-foreground">
        <p>{t('land.view.size', { length, width })}</p>
        {fit.plot.assumedSquare ? <p>{t('land.view.square')}</p> : null}
        {takenBy ? <p>{t(takenBy === 'reserved' ? 'land.view.reservedAll' : 'land.view.edgeAll', edge)}</p> : fit.edgeM > 0 ? <p>{t(reserved ? 'land.view.edgeLineBoth' : 'land.view.edgeLine', edge)}</p> : null}
        {reserved ? <p>{t('land.view.reservedLine', { area: formatNumber(Math.round((reserved.x1 - reserved.x0) * (reserved.z1 - reserved.z0))) })}</p> : null}
        {fit.unplaced > 0 ? (
          <p className="font-semibold text-warning">{fit.unplaced === 1 ? t('land.view.unplacedOne') : t('land.view.unplaced', { count: formatNumber(fit.unplaced) })}</p>
        ) : null}
      </figcaption>

      <ul aria-label={t('land.view.houses')} className="space-y-2">
        {rows.map(({ placed: sheds, number, open, ...house }) => {
          const facts = [t(optionKey('bird', house.birdType)), ...(sheds.length > 0 ? [shedWords(sheds.length), t('land.view.shedSize', { length: formatNumber(sheds[0].lengthM), width: formatNumber(sheds[0].widthM) })] : [t('land.view.notPlaced')])];
          const words = (
            <>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-foreground bg-card text-label-13 font-bold leading-none text-foreground">{number}</span>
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
