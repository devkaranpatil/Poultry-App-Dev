/**
 * What the colours and patterns of the ground in 3D are: on a phone its pieces carry only letters, and a screen reader has
 * no names from the picture at all. Closed at first, so that it does not cover the land.
 */
import { useId, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { GROUND } from '@/components/farm/scene/groundSpots';
import { useI18n } from '@/context/I18nContext';
import { areaWords } from '@/lib/farmLand';
import { pieceName, type LandPieces, type Piece } from '@/lib/landPieces';
import { cn } from '@/lib/utils';
import { Button } from '../../ui/Button';

const rows = (color: string, apart: number, high: number) => ({ background: `repeating-linear-gradient(0deg, ${color} 0 ${high}px, ${GROUND.soil} ${high}px ${apart}px)` });
const TALL = ['sugarcane', 'maize', 'sorghum', 'sunflower'];

/** A small square that looks as the ground does in the picture. */
function look({ kind, crop }: Piece) {
  if (kind === 'lease') return { background: `repeating-linear-gradient(45deg, ${GROUND.lease.tint} 0 5px, ${GROUND.lease.mark} 5px 8px)` };
  if (kind === 'buy') return { backgroundColor: GROUND.buy.tint, backgroundImage: `radial-gradient(${GROUND.buy.mark} 2px, transparent 2.5px)`, backgroundSize: '8px 8px' };
  if (kind === 'undecided') return { background: `repeating-linear-gradient(45deg, ${GROUND.bare} 0 5px, ${GROUND.hatch} 5px 8px)` };
  if (kind === 'pond') return { background: GROUND.water, border: `4px solid ${GROUND.bank}` };
  if (kind === 'road') return { background: `linear-gradient(90deg, ${GROUND.road} 0 25%, ${GROUND.rut} 25% 38%, ${GROUND.road} 38% 62%, ${GROUND.rut} 62% 75%, ${GROUND.road} 75%)` };
  // A roof over a wall, on the yard.
  if (kind === 'home') return { background: `linear-gradient(${GROUND.yard} 0 15%, ${GROUND.roof} 15% 55%, ${GROUND.wall} 55% 85%, ${GROUND.yard} 85%)` };
  if (crop === 'rice') return rows(GROUND.rice, 5, 3);
  if (crop === 'cotton') return rows(GROUND.middle, 8, 4);
  return crop && TALL.includes(crop) ? rows(GROUND.tall, 10, 7) : rows(GROUND.low, 7, 3);
}

export function LandKey({ pieces, phone }: { pieces: LandPieces; phone: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useId();
  // With no use given, the kept ground is drawn as one and needs no key.
  const all = [...pieces.uses, ...(pieces.uses.length > 0 && pieces.undecided ? [pieces.undecided] : []), ...pieces.parts];
  if (all.length === 0) return null;
  return (
    <div
      // On a phone above the sheds' chip, and over the whole picture when open, which may be short. On a wider screen under
      // the View button. The button is first, so the keyboard goes from it into the list.
      className={cn(
        'pointer-events-none absolute flex gap-2',
        !phone ? 'right-3 top-[5.25rem] z-20 max-h-[calc(100%-11rem)] flex-col items-end' : open ? 'inset-3 z-50 flex-col-reverse items-start' : 'bottom-14 left-3 z-20 flex-col-reverse items-start'
      )}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <Button ref={button} kind="plain" className="pointer-events-auto bg-card px-3.5 text-copy-15 text-foreground shadow-soft" aria-expanded={open} aria-controls={open ? list : undefined} onClick={() => setOpen(!open)}>
        {t('land.view.key')}
        {open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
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
                  <span className="w-4 shrink-0 text-copy-15 font-bold">{letter < 0 ? null : String.fromCharCode(65 + letter)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-copy-15 font-semibold" title={name}>
                      {name}
                    </span>
                    <span className="block text-copy-14 text-muted-foreground">{areaWords(piece.areaSqm, t)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {pieces.parts.length > 0 ? <p className="text-copy-14 text-muted-foreground">{t('land.uses.where')}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
