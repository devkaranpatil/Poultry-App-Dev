/**
 * What the colours and patterns of the ground in 3D are: on a phone its pieces carry only letters, and a screen reader has
 * no names from the picture at all. Closed at first, so that it does not cover the land.
 */
import { useEffect, useId, useRef } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { GROUND, cropLook, type CropLook } from '@/components/farm/scene/groundSpots';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { letterOf, pieceName, type LandPieces, type Piece } from '@/lib/landPieces';
import { SQM_PER_ACRE } from '@/lib/startAnswers';
import { cn } from '@/lib/utils';
import { Button } from '../../ui/Button';

const rows = (color: string, apart: number, high: number) => ({ background: `repeating-linear-gradient(0deg, ${color} 0 ${high}px, ${GROUND.soil} ${high}px ${apart}px)` });
/** How far apart and how thick the rows of each look are drawn in its square, in pixels. */
const ROWS: Record<CropLook, [number, number]> = { low: [7, 3], middle: [8, 4], tall: [10, 7], rice: [5, 3] };

/** A small square that looks as the ground does in the picture. */
function look({ kind, crop }: Piece) {
  if (kind === 'lease') return { background: `repeating-linear-gradient(45deg, ${GROUND.lease.tint} 0 5px, ${GROUND.lease.mark} 5px 8px)` };
  if (kind === 'buy') return { backgroundColor: GROUND.buy.tint, backgroundImage: `radial-gradient(${GROUND.buy.mark} 2px, transparent 2.5px)`, backgroundSize: '8px 8px' };
  if (kind === 'undecided') return { background: `repeating-linear-gradient(45deg, ${GROUND.bare} 0 5px, ${GROUND.hatch} 5px 8px)` };
  if (kind === 'pond') return { background: GROUND.water, border: `4px solid ${GROUND.bank}` };
  if (kind === 'road') return { background: `linear-gradient(90deg, ${GROUND.road} 0 25%, ${GROUND.rut} 25% 38%, ${GROUND.road} 38% 62%, ${GROUND.rut} 62% 75%, ${GROUND.road} 75%)` };
  // A roof over a wall, on the yard.
  if (kind === 'home') return { background: `linear-gradient(${GROUND.yard} 0 15%, ${GROUND.roof} 15% 55%, ${GROUND.wall} 55% 85%, ${GROUND.yard} 85%)` };
  const rowed = cropLook(crop);
  return rows(GROUND[rowed], ...ROWS[rowed]);
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Acres, or guntha under an acre, and the same square metres as on the picture. */
function areaOf(sqm: number, t: Translate) {
  const acres = sqm / SQM_PER_ACRE;
  const [n, one, many] = acres >= 1 ? [acres, 'land.area.acre', 'land.area.acres'] : [acres * 40, 'land.area.gunthaOne', 'land.area.guntha'];
  const rounded = Math.round(n * 100) / 100;
  return `${rounded === 1 ? t(one) : t(many, { n: rounded })} · ${t('land.uses.area', { area: formatNumber(Math.round(sqm)) })}`;
}

interface LandKeyProps {
  pieces: LandPieces;
  phone: boolean;
  /** The sheds' chip is at the bottom of the picture: on a phone the button stands above it. */
  chip?: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
}

export function LandKey({ pieces, phone, chip = false, open, onOpen }: LandKeyProps) {
  const { t } = useI18n();
  // Gone with the view it belongs to, it is closed when that comes back.
  useEffect(() => () => onOpen(false), [onOpen]);
  const button = useRef<HTMLButtonElement>(null);
  const list = useId();
  // With no use given, the kept ground is drawn as one and needs no key.
  const all = [...pieces.uses, ...(pieces.uses.length > 0 && pieces.undecided ? [pieces.undecided] : []), ...pieces.parts];
  if (all.length === 0) return null;
  // The arrow points the way the list opens: up on a phone, down on a wider screen.
  const Arrow = phone === open ? ChevronDown : ChevronUp;
  return (
    // Its own size container, so that a short picture can be told.
    <div className={cn('pointer-events-none absolute inset-0 [container-type:size]', open ? 'z-50' : 'z-20')}>
    <div
      // On a phone at the bottom, above the sheds' chip when there is one, and over the whole picture when open, which may be short. On a wider screen under
      // the View button; on a short one (a zoomed laptop) beside the buttons at the top, so that the list has some height.
      // The button is first, so the keyboard goes from it into the list.
      className={cn(
        'absolute flex gap-2',
        !phone
          ? 'right-3 top-[5.25rem] max-h-[calc(100%-10.25rem)] flex-col items-end [@container(max-height:340px)]:right-[15.5rem] [@container(max-height:340px)]:top-3 [@container(max-height:340px)]:max-h-[calc(100%-1.5rem)]'
          : open
            ? 'inset-3 flex-col-reverse items-start'
            : cn('left-3 flex-col-reverse items-start', chip ? 'bottom-14' : 'bottom-3')
      )}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        onOpen(false);
        button.current?.focus();
      }}
    >
      <Button ref={button} data-testid="land-key" kind="plain" className="pointer-events-auto bg-card px-3.5 text-copy-15 text-foreground shadow-soft" aria-expanded={open} aria-controls={open ? list : undefined} onClick={() => onOpen(!open)}>
        {/* A short phone picture (a part open) has room for the arrow alone beside the land. */}
        <span className={phone ? '[@container(max-height:340px)]:sr-only' : undefined}>{t('land.view.key')}</span>
        <Arrow aria-hidden />
      </Button>
      {open ? (
        <div id={list} className="pointer-events-auto min-h-0 w-64 max-w-[calc(100vw-1.5rem)] space-y-2 overflow-y-auto rounded-2xl border border-border bg-card p-3 text-foreground shadow-elevated">
          {/* Takes the keyboard when it is too long to show whole, so that it can be scrolled. */}
          <ul tabIndex={0} aria-label={t('land.view.key')} className="space-y-2">
            {all.map((piece) => {
              const letter = pieces.uses.indexOf(piece);
              const name = pieceName(piece, t);
              return (
                <li key={`${piece.kind}-${piece.index}`} className="flex items-start gap-2 leading-tight">
                  <span aria-hidden="true" className="h-7 w-7 shrink-0 rounded-md border border-foreground" style={look(piece)} />
                  <span className="w-4 shrink-0 text-copy-15 font-bold">{letter < 0 ? null : letterOf(letter)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-copy-15 font-semibold" title={name}>
                      {name}
                    </span>
                    <span className="block text-copy-14 text-muted-foreground">{areaOf(piece.areaSqm, t)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {pieces.parts.length > 0 ? <p className="text-copy-14 text-muted-foreground">{t('land.uses.where')}</p> : null}
        </div>
      ) : null}
    </div>
    </div>
  );
}
