import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { useI18n } from '@/context/I18nContext';
import { LABEL_GAP, groundOf, lineUp, mainRow, planTurned, plotParts, type Ground } from '@/components/farm/scene/birdSpace';
import { formatNumber } from '@/lib/format';
import { clearOfUses, letterOf, pieceGround, pieceName, type LandPieces, type Piece } from '@/lib/landPieces';
import { cn } from '@/lib/utils';
import { optionKey, type BirdType } from '@/types/farm';
import type { LandFit } from '@/types/land';
import { Notice } from './States';

/** A piece of other ground on the picture, on the screen's axes. */
interface Drawn {
  id: string;
  /** Which pattern fills it. */
  look: Piece['kind'] | 'own';
  box: Box;
  /** For a leased or bought band: the part of it that carries the pattern; null when a use lies on all of it. */
  tinted?: Box | null;
  /** For a use: A, B and so on, on the picture and in the list. */
  letter?: string;
}

/**
 * The fill of each kind of ground, told apart by its pattern and not only its colour. `u` is the size of one tile in the
 * picture's units.
 */
function Patterns({ id, u }: { id: string; u: number }) {
  const tile = (look: string, size: number, children: ReactNode, turn?: number) => (
    <pattern id={`${id}-${look}`} width={size} height={size} patternUnits="userSpaceOnUse" patternTransform={turn ? `rotate(${turn})` : undefined}>
      {children}
    </pattern>
  );
  const wash = (className: string, size = u) => <rect width={size} height={size} className={className} />;
  return (
    <defs>
      {/* Crop: rows. */}
      {tile('crop', u, <>{wash('fill-success/20')}<rect width={u * 0.45} height={u} className="fill-success" /></>)}
      {/* Pond: waves. */}
      {tile('pond', u * 2, <>{wash('fill-info/30', u * 2)}<path d={`M0 ${u} q ${u / 2} ${-u * 0.7} ${u} 0 t ${u} 0`} fill="none" className="stroke-info" strokeWidth={u * 0.22} /></>)}
      {/* Road: bricks of gravel, level. */}
      {tile('road', u * 1.6, <>{wash('fill-muted-foreground/40', u * 1.6)}<rect y={u * 0.7} width={u} height={u * 0.22} className="fill-foreground" /></>)}
      {/* Home: little houses. */}
      {tile('home', u * 2, <>{wash('fill-straw/10', u * 2)}<path d={`M${u * 0.5} ${u * 1.6}v${-u * 0.7}l${u * 0.5} ${-u * 0.5}l${u * 0.5} ${u * 0.5}v${u * 0.7}z`} className="fill-straw-ink" /></>)}
      {/* Not decided: slanting stripes, as the kept ground has, but strong enough to tell beside the uses. */}
      {tile('undecided', u, <>{wash('fill-secondary')}<rect width={u * 0.4} height={u} className="fill-muted-foreground" /></>, 45)}
      {/* Your own ground: plain. */}
      {tile('own', u, wash('fill-secondary'))}
      {/* Leased: thin stripes the other way. Bought: dots. Both let what lies under them show. */}
      {tile('lease', u, <>{wash('fill-straw/20')}<rect width={u * 0.18} height={u} className="fill-straw-ink" /></>, -45)}
      {tile('buy', u, <>{wash('fill-info/15')}<circle cx={u / 2} cy={u / 2} r={u * 0.2} className="fill-foreground" /></>)}
    </defs>
  );
}

/** The sample of a pattern beside its words. */
function Swatch({ look }: { look: Drawn['look'] }) {
  const id = useId();
  return (
    <svg aria-hidden="true" viewBox="0 0 32 24" className="h-6 w-8 shrink-0 rounded border border-foreground bg-card">
      <Patterns id={id} u={7} />
      <rect width={32} height={24} fill={`url(#${id}-${look})`} />
    </svg>
  );
}

const Letter = ({ children, ...at }: { children: string; className?: string; style?: CSSProperties; 'data-testid'?: string }) => (
  <span {...at} aria-hidden="true" className={cn('flex h-5 w-5 items-center justify-center rounded border border-foreground bg-card text-label-12 font-bold leading-none text-foreground', at.className)}>
    {children}
  </span>
);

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

/** A house's number on the picture, in a phone's pixels. */
interface Badge {
  house: House;
  x: number;
  y: number;
  /** For a number that stands beside the sheds: where its line bends, and where on its own shed the line ends. */
  line?: { bend: Spot; end: Spot };
  /** How wide the number and the name may be, when there is room for the name. */
  room?: number;
}
interface Spot {
  x: number;
  y: number;
}
interface Layout {
  view: Box;
  badges: Badge[];
}

const edges = ({ x, y, width, height }: Box) => ({ x0: x, y0: y, x1: x + width, y1: y + height });
const meet = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** The middle of each house's longest row of sheds, in metres; none for a house without a place on the land. */
const middles = (houses: House[]) => houses.flatMap((house) => (house.row ? [{ house, row: house.row, x: house.row.x + house.row.width / 2, y: house.row.y + house.row.height / 2 }] : []));

/** Every number over its own sheds, the view made larger where its edge would cut one; null when one lies on another or on another house's shed. */
function overSheds(from: Box, houses: House[]): Layout | null {
  const places = middles(houses);
  if (places.length === 0) return { view: from, badges: [] };
  let view = from;
  for (let i = 0; i < 40; i += 1) {
    const half = BADGE / 2 / onPhone(view).scale;
    const now = edges(view);
    const x0 = Math.min(now.x0, ...places.map((at) => at.x - half));
    const y0 = Math.min(now.y0, ...places.map((at) => at.y - half));
    view = { x: x0, y: y0, width: Math.max(now.x1, ...places.map((at) => at.x + half)) - x0, height: Math.max(now.y1, ...places.map((at) => at.y + half)) - y0 };
  }
  const { scale } = onPhone(view);
  const boxes = places.map(({ x, y }) => ({ x: x - BADGE / 2 / scale, y: y - BADGE / 2 / scale, width: BADGE / scale, height: BADGE / scale }));
  const clear = (box: Box, i: number) =>
    places.every(({ house }, k) => k === i || !meet(box, boxes[k])) && houses.every((house) => house === places[i].house || !house.sheds.some((shed) => meet(box, shed)));
  if (!boxes.every(clear)) return null;
  // The names that have room over their own sheds, one after the other, so that none lies on a name already there.
  const wide = [...boxes];
  return {
    view,
    badges: places.map(({ house, row, x, y }, i) => {
      const box = { ...boxes[i], x: x - row.width * 0.48, width: row.width * 0.96 };
      const named = box.width * scale > 70 && clear(box, i) && wide.every((other, k) => k === i || !meet(box, other));
      if (named) wide[i] = box;
      return { house, x: (x - view.x) * scale, y: (y - view.y) * scale, room: named ? box.width * scale : undefined };
    }),
  };
}

const side = (a: Spot, b: Spot, c: Spot) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
/** How often the lines cross each other or run over the end of another: the fewer, the easier to follow. */
function tangles(lines: Array<{ bend: Spot; end: Spot }>): number {
  let count = 0;
  lines.forEach((a, i) => {
    const long = Math.hypot(a.end.x - a.bend.x, a.end.y - a.bend.y);
    lines.forEach((b, k) => {
      if (k > i && side(a.bend, a.end, b.bend) * side(a.bend, a.end, b.end) < 0 && side(b.bend, b.end, a.bend) * side(b.bend, b.end, a.end) < 0) count += 1;
      const along = ((b.end.x - a.bend.x) * (a.end.x - a.bend.x) + (b.end.y - a.bend.y) * (a.end.y - a.bend.y)) / long;
      if (k !== i && along > 0 && along < long && Math.abs(side(a.bend, a.end, b.end)) / long < 5) count += 1;
    });
  });
  return count;
}

/**
 * All numbers in one line clear of every shed, to the right of them or below, each joined to its own house. The view is
 * made larger until that line has room. Every line leaves its number straight towards the sheds and bends only when it is
 * past all of them, so it never runs under another number.
 */
function besideSheds(from: Box, houses: House[], down: boolean): Layout {
  const places = middles(houses);
  const all = edges(built(houses));
  const need = places.length * BADGE;
  const view = { ...from };
  for (let i = 0; i < 40; i += 1) {
    const { scale } = onPhone(view);
    view.width = Math.max(view.width, down ? all.x1 - view.x + ROOM / scale : need / scale);
    view.height = Math.max(view.height, down ? need / scale : all.y1 - view.y + ROOM / scale);
  }
  const { width, height, scale } = onPhone(view);
  // On the shed nearest the middle: between two sheds, the end of a line would not say whose they are.
  const ends = places.map(({ house, x, y }) => {
    const [near] = house.sheds.map((shed) => ({ x: shed.x + shed.width / 2, y: shed.y + shed.height / 2 })).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    return { house, end: { x: (near.x - view.x) * scale, y: (near.y - view.y) * scale } };
  });
  const [along, across] = down ? (['y', 'x'] as const) : (['x', 'y'] as const);
  ends.sort((a, b) => a.end[along] - b.end[along] || b.end[across] - a.end[across]);
  const line = (down ? all.x1 - view.x : all.y1 - view.y) * scale + ROOM - BADGE / 2;
  const spots = lineUp(ends.map(({ end }) => end[along]), ends.map(() => BADGE - LABEL_GAP), down ? height : width);
  const spot = (at: number, to: number): Spot => (down ? { x: to, y: at } : { x: at, y: to });
  return { view, badges: ends.map(({ house, end }, i) => ({ house, ...spot(spots[i], line), line: { bend: spot(spots[i], line - BADGE / 2 - 2), end } })) };
}

/** Where the numbers go: over their sheds when all have room there, or else all beside the sheds, on the side that is easier to read. */
function laidOut(view: Box, houses: House[]): Layout {
  const over = overSheds(view, houses);
  if (over) return over;
  const [best] = [false, true]
    .map((down) => besideSheds(view, houses, down))
    .map((layout) => ({ layout, worth: onPhone(layout.view).scale / (1 + tangles(layout.badges.flatMap(({ line }) => line ?? [])) / 4) }))
    .sort((a, b) => b.worth - a.worth);
  return best.layout;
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
  badges?: Badge[];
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
  uses: Drawn[];
  bands: Drawn[];
  /** The whole plot, drawn at full size although a part of it is marked. */
  large?: boolean;
  /** Which of two pictures carries the test ids of the pieces, so that each is given once. */
  named: boolean;
}

function Picture({ view, badges = [], land, inner, reserved, houses, mark, label, pointed, onPoint, onOpenHouse, uses, bands, large, named }: PictureProps) {
  const { t } = useI18n();
  const hatch = useId();
  const small = Boolean(mark) && !large;
  const bar = roundLength(small ? view.width / 1.8 : view.width / 3);
  const phone = onPhone(view);
  const stripe = view.width / (small ? 20 : 45);
  // A letter where its piece has room for it on a phone and no house's number lies there. A strip thinner than the
  // letter (a home, a road) still carries it, a little along from its middle where that is taken.
  const letters: Array<{ letter: string; x: number; y: number }> = [];
  for (const { letter, box } of small ? [] : uses) {
    const a = edges(box);
    const b = edges(view);
    const [x0, x1] = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)];
    const [y0, y1] = [Math.max(a.y0, b.y0), Math.min(a.y1, b.y1)];
    const [wide, high] = [(x1 - x0) * phone.scale, (y1 - y0) * phone.scale];
    if (!letter || Math.max(wide, high) < 18) continue;
    const thin = Math.min(wide, high) < 18;
    for (const shift of thin ? [0, -0.3, 0.3] : [0]) {
      const x = ((x0 + x1) / 2 - view.x) * phone.scale + (wide >= high ? shift * wide : 0);
      const y = ((y0 + y1) / 2 - view.y) * phone.scale + (wide >= high ? 0 : shift * high);
      if (badges.some((badge) => Math.abs(badge.x - x) < 24 && Math.abs(badge.y - y) < 24)) continue;
      if (letters.some((other) => Math.abs(other.x - x) < 20 && Math.abs(other.y - y) < 20)) continue;
      letters.push({ letter, x, y });
      break;
    }
  }
  return (
    // Never taller than a phone's screen leaves room for: a plot deeper than it is wide gets a narrower picture.
    <div className={small ? undefined : 'mx-auto'} style={{ width: `min(100%, ${(((small ? 7 : 26) * view.width) / view.height).toFixed(2)}rem)` }}>
      <div className="relative" style={{ aspectRatio: `${view.width} / ${view.height}` }}>
        <svg role="img" aria-label={label} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} className="absolute inset-0 h-full w-full">
          <defs>
            <pattern id={hatch} width={stripe} height={stripe} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={stripe} height={stripe} className="fill-secondary" />
              <rect width={stripe * 0.4} height={stripe} className="fill-muted-foreground/50" />
            </pattern>
          </defs>
          {uses.length > 0 || bands.length > 0 ? <Patterns id={hatch} u={stripe} /> : null}
          <rect {...land} className="fill-secondary" />
          {/* With uses given, the rest of the kept ground has the stronger stripes of the list's swatch. */}
          {reserved ? <rect {...reserved} fill={uses.length > 0 ? `url(#${hatch}-undecided)` : `url(#${hatch})`} data-testid={mark ? undefined : 'plan-reserved'} /> : null}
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
          {uses.map((use) => (
            <g key={use.id} className="stroke-foreground" strokeWidth={1}>
              <rect {...use.box} data-testid={named ? use.id : undefined} fill={`url(#${hatch}-${use.look})`} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {bands.map((band) => (
            <g key={band.id}>
              {band.tinted ? <rect {...band.tinted} data-testid={named ? band.id : undefined} fill={`url(#${hatch}-${band.look})`} /> : null}
              {/* A whole line: the one dashed line of the plan is the ground kept free, as the words under it say. */}
              <rect {...band.box} data-testid={named ? `${band.id}-line` : undefined} fill="none" className="stroke-foreground" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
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
          {badges.map(({ house, line, ...at }) =>
            line ? (
              <g key={house.id} data-testid={`plan-line-${house.id}`} className="pointer-events-none" strokeLinecap="round">
                <line {...lineTo(view, at, line.bend, phone.scale)} className="stroke-foreground" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                <line {...lineTo(view, line.bend, line.end, phone.scale)} className="stroke-foreground" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                {/* A dot on the house the number is about, light round dark so that it shows on every shed. */}
                <line {...lineTo(view, line.end, line.end, phone.scale)} className="stroke-card" strokeWidth={9} vectorEffect="non-scaling-stroke" />
                <line {...lineTo(view, line.end, line.end, phone.scale)} className="stroke-foreground" strokeWidth={5} vectorEffect="non-scaling-stroke" />
              </g>
            ) : null
          )}
        </svg>
        {letters.map(({ letter, x, y }) => (
          <Letter key={letter} data-testid={named ? `plan-letter-${letter}` : undefined} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(x / phone.width) * 100}%`, top: `${(y / phone.height) * 100}%` }}>
            {letter}
          </Letter>
        ))}
        {/* Outside the SVG, so the letters keep their size however large the land is. */}
        {badges.map(({ house, x, y, room }) => (
          <span
            key={house.id}
            aria-hidden="true"
            data-testid={`plan-badge-${house.id}`}
            className={cn(
              'pointer-events-none absolute flex h-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-1 rounded-full border border-foreground bg-card text-label-13 font-bold leading-none text-foreground',
              room ? 'px-2' : 'w-6'
            )}
            style={{ left: `${(x / phone.width) * 100}%`, top: `${(y / phone.height) * 100}%`, maxWidth: room ? `${(room / phone.width) * 100}%` : undefined }}
          >
            {house.number}
            {room ? <span className="truncate font-semibold leading-tight">{house.name}</span> : null}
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
function closer(view: Box, whole: Layout, houses: House[], margin: number): Layout | null {
  const sheds = houses.flatMap((house) => house.sheds);
  if (sheds.length === 0) return null;
  const all = built(houses);
  const x = Math.max(view.x, all.x - margin);
  const y = Math.max(view.y, all.y - margin);
  const near = laidOut({ x, y, width: Math.min(view.x + view.width, all.x + all.width + margin) - x, height: Math.min(view.y + view.height, all.y + all.height + margin) - y }, houses);
  const { scale } = onPhone(whole.view);
  const gain = onPhone(near.view).scale / scale;
  const thinnest = Math.min(...sheds.map((shed) => Math.min(shed.width, shed.height))) * scale;
  return (gain >= 1.8 && thinnest < 12) || (gain >= 1.25 && whole.badges.some((badge) => badge.line)) ? near : null;
}

/** The part of a view that is the farmer's land. */
function onLand(view: Box, land: Box): Box {
  const a = edges(view);
  const b = edges(land);
  const x = Math.max(a.x0, b.x0);
  const y = Math.max(a.y0, b.y0);
  return { x, y, width: Math.min(a.x1, b.x1) - x, height: Math.min(a.y1, b.y1) - y };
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
  pieces,
}: {
  fit: LandFit;
  /** In the order of LandSheds': the number of a house is the same in both. */
  houses: Array<{ id: string; name: string; birdType: BirdType }>;
  openHouseId: string;
  onOpenHouse?: (id: string) => void;
  className?: string;
  /** What the kept ground is for and which ground is leased or bought (piecesOf). */
  pieces?: LandPieces;
}) {
  const { t } = useI18n();
  const [pointed, setPointed] = useState<string | null>(null);
  const parts = plotParts(fit);
  if (!parts) return <Notice>{t('land.view.noLand')}</Notice>;

  const { plot, inner, reserved, takenBy } = parts;
  // Turned, the sheds lie across the screen and their names have the most room.
  const turned = planTurned(fit.plot);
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
  const listed = pieces && pieces.uses.length > 0 ? pieces.uses : [];
  // The kept ground with no use given keeps its stripes; with no use at all it is all drawn as it always was.
  const undecided = listed.length > 0 ? pieces!.undecided : null;
  const uses: Drawn[] = listed.map((piece, i) => ({ id: `plan-use-${piece.index}`, look: piece.kind, box: box(pieceGround(piece)), letter: letterOf(i) }));
  const bands: Drawn[] = (pieces?.parts ?? []).map((piece) => {
    const tinted = clearOfUses(piece, pieces!);
    return { id: `plan-part-${piece.index}`, look: piece.kind, box: box(pieceGround(piece)), tinted: tinted && box(tinted) };
  });
  const stripes = listed.length === 0 ? reserved : undecided && pieceGround(undecided);
  const whole = laidOut(view, rows);
  const near = closer(view, whole, rows, fit.edgeM * 1.3);
  const picture = {
    land,
    inner: inner && box(inner),
    reserved: stripes && box(stripes),
    uses,
    bands,
    houses: rows,
    pointed,
    label: t('land.view.planName', { length, width, sheds: shedWords(fit.placed.length) }),
  };
  const edge = { n: formatNumber(fit.edgeM) };
  const otherGround = uses.length > 0 || bands.length > 0;
  const area = (sqm: number) => t('land.uses.area', { area: formatNumber(Math.round(sqm)) });
  const nameOf = (piece: Piece) => pieceName(piece, t);
  const row = (key: string, look: Drawn['look'], name: string, facts: string, letter?: string) => (
    <li key={key} className="flex min-h-8 items-center gap-3 leading-tight">
      <Swatch look={look} />
      {letter ? <Letter>{letter}</Letter> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-copy-16 font-semibold" title={name}>
          {name}
        </span>
        <span className="block text-copy-14 text-muted-foreground">{facts}</span>
      </span>
    </li>
  );
  const banded = pieces?.parts ?? [];
  const own = fit.plot.lengthM * fit.plot.widthM - banded.reduce((sum, piece) => sum + piece.areaSqm, 0);

  return (
    <figure data-testid="land-plan" className={cn('space-y-3', className)}>
      {near ? (
        <>
          {/* With other ground to see, the whole plot is drawn large: a thumbnail would hide what it is for. */}
          <div className={otherGround ? 'space-y-2' : 'flex items-center gap-4'}>
            <div className={otherGround ? undefined : 'w-28 shrink-0'}>
              <Picture {...picture} view={view} mark={onLand(near.view, land)} large={otherGround} named={otherGround} />
            </div>
            <p className="text-copy-14 leading-relaxed text-muted-foreground">{t('land.view.whole')}</p>
          </div>
          <Picture {...picture} label={t('land.view.part')} {...near} onPoint={setPointed} onOpenHouse={onOpenHouse} named={!otherGround} />
        </>
      ) : (
        <Picture {...picture} {...whole} onPoint={setPointed} onOpenHouse={onOpenHouse} named />
      )}

      <figcaption className="space-y-1 text-copy-14 leading-relaxed text-muted-foreground">
        <p>{t('land.view.size', { length, width })}</p>
        {fit.plot.assumedSquare ? <p>{t('land.view.square')}</p> : null}
        {takenBy ? <p>{t(takenBy === 'reserved' ? 'land.view.reservedAll' : 'land.view.edgeAll', edge)}</p> : fit.edgeM > 0 ? <p>{t(reserved ? (uses.length > 0 ? 'land.uses.edgeLine' : 'land.view.edgeLineBoth') : 'land.view.edgeLine', edge)}</p> : null}
        {reserved && uses.length === 0 ? <p>{t('land.view.reservedLine', { area: formatNumber(Math.round((reserved.x1 - reserved.x0) * (reserved.z1 - reserved.z0))) })}</p> : null}
        {fit.unplaced > 0 ? (
          <p className="font-semibold text-warning">{fit.unplaced === 1 ? t('land.view.unplacedOne') : t('land.view.unplaced', { count: formatNumber(fit.unplaced) })}</p>
        ) : null}
      </figcaption>

      {listed.length > 0 ? (
        <ul aria-label={t('land.uses.list')} className="space-y-2">
          {listed.map((piece, i) =>
            row(`use-${piece.index}`, piece.kind, nameOf(piece), [area(piece.areaSqm), ...(piece.kind === 'crop' && piece.irrigation ? [t(`land.uses.${piece.irrigation}`)] : [])].join(' · '), uses[i].letter)
          )}
          {undecided ? row('undecided', 'undecided', nameOf(undecided), area(undecided.areaSqm)) : null}
        </ul>
      ) : null}

      {banded.length > 0 ? (
        <div className="space-y-2">
          <ul aria-label={t('land.uses.tenure')} className="space-y-2">
            {own >= 1 ? row('own', 'own', t('land.uses.own'), area(own)) : null}
            {banded.map((piece) => row(`part-${piece.index}`, piece.kind, nameOf(piece), area(piece.areaSqm)))}
          </ul>
          <p className="text-copy-14 leading-relaxed text-muted-foreground">{t('land.uses.where')}</p>
        </div>
      ) : null}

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
