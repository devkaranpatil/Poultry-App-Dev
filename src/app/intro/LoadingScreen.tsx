import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { LogoMark } from '@/components/brand/Logo';
import { APP_NAME } from '@/config/app';
import { useI18n } from '@/context/I18nContext';
import { BirdPicture, type BirdKind } from '../art/Birds';
import { useNewLook } from '../theme/useNewLook';
import { introPlanned, isPageComplete } from './intro';
import './intro.css';

const COUNT_MS = 1900;
/** However slow the page is, the visitor is let in by now. */
const LONGEST_MS = 4500;
const CLOSE_MS = 950;

const CARDS: Array<{ kind: BirdKind; title: string; x: number; r: number }> = [
  { kind: 'layer', title: 'start.bird.eggs', x: -18, r: -9 },
  { kind: 'desi', title: 'start.bird.desi', x: 14, r: 6 },
  { kind: 'broiler', title: 'start.bird.meat', x: 0, r: -2 },
];

const easeOut = (t: number) => 1 - (1 - t) ** 3;

function Playing({ onDone }: { onDone: () => void }) {
  useNewLook();
  const { t } = useI18n();
  const count = useRef<HTMLParagraphElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);

  // The count is honest: it stops at 90 until the page behind can be shown.
  useEffect(() => {
    if (closing) {
      const timer = window.setTimeout(onDone, CLOSE_MS);
      return () => window.clearTimeout(timer);
    }
    const start = performance.now();
    let frame = 0;
    let timer = 0;
    const tick = (now: number) => {
      const passed = now - start;
      const ready = isPageComplete() || passed > LONGEST_MS;
      const value = Math.round(Math.min(easeOut(Math.min(1, passed / COUNT_MS)), ready ? 1 : 0.9) * 100);
      if (count.current) count.current.textContent = String(value).padStart(3, '0');
      if (bar.current) bar.current.style.transform = `scaleX(${value / 100})`;
      if (value < 100) frame = requestAnimationFrame(tick);
      else timer = window.setTimeout(() => setClosing(true), 250);
    };
    frame = requestAnimationFrame(tick);
    const skip = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setClosing(true);
    };
    window.addEventListener('keydown', skip);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener('keydown', skip);
    };
  }, [closing, onDone]);

  return (
    <div
      aria-hidden="true"
      data-testid="intro"
      data-closing={closing}
      onClick={() => setClosing(true)}
      className="intro fixed inset-0 z-[100] flex flex-col justify-between bg-daylight px-4 py-6 text-foreground sm:px-8 sm:py-8"
    >
      <span className="intro-line pointer-events-none absolute inset-x-0 top-1/2 h-0.5 bg-primary" />
      <p className="intro-part max-w-xs text-copy-16 font-semibold leading-snug">{t('site.tagline')}</p>

      <div className="intro-part flex flex-col items-center gap-10">
        <div className="relative h-52 w-60 sm:h-60 sm:w-72">
          {CARDS.map((card, i) => (
            <div
              key={card.kind}
              className="intro-card absolute inset-0 flex flex-col rounded-2xl border border-border bg-card p-3 shadow-elevated"
              style={{ '--x': `${card.x}px`, '--y': `${i * -6}px`, '--r': `${card.r}deg`, animationDelay: `${0.1 + i * 0.18}s` } as CSSProperties}
            >
              <span className="min-h-0 flex-1 overflow-hidden rounded-xl bg-daylight">
                <BirdPicture kind={card.kind} />
              </span>
              <span className="pt-2 font-display text-2xl font-bold leading-tight">{t(card.title)}</span>
            </div>
          ))}
          <span className="intro-stamp absolute -bottom-7 -right-9 block rounded-[1.9rem] border-4 border-card">
            <LogoMark className="h-24 w-24 sm:h-28 sm:w-28" />
          </span>
        </div>
        <p className="flex overflow-hidden font-display text-heading-45 font-bold leading-tight">
          {Array.from(APP_NAME).map((letter, i) => (
            <span key={i} className="intro-letter" style={{ animationDelay: `${1.05 + i * 0.05}s` }}>
              {letter}
            </span>
          ))}
        </p>
      </div>

      <div className="intro-part">
        <div className="flex items-end justify-between gap-4">
          <p className="text-copy-16 font-semibold">{t('intro.line')}</p>
          <p ref={count} className="font-display text-6xl font-bold leading-none tabular-nums sm:text-8xl">
            000
          </p>
        </div>
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-card">
          <div ref={bar} className="h-full origin-left bg-primary" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}

/** The loading screen over the first public page of a visit: three birds land on a pile, the mark is stamped on, the name builds, and the panel closes to a line. */
export function LoadingScreen() {
  const [playing, setPlaying] = useState(introPlanned);
  const [done] = useState(() => () => setPlaying(false));
  return playing ? <Playing onDone={done} /> : null;
}
