import { APP_NAME } from '@/config/app';
import { cn } from '@/lib/utils';

/**
 * Brand mark for Kukkut (कुक्कुट, poultry): a hen carrying an egg, on yolk yellow. Few, plain shapes, so it still
 * reads as a hen at favicon size. The colours are fixed: the mark is the same on every page, by day and by night.
 * public/favicon.svg and public/icons are the same drawing (scripts/render-art/icons.mjs writes them).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-9 w-9', className)} aria-hidden="true">
      <rect width="64" height="64" rx="17" fill="#FFC21F" />
      <g transform="translate(2.6 1.2) scale(.92)">
        <g fill="#E0301E">
          <circle cx="38.6" cy="13.6" r="3.7" />
          <circle cx="44.2" cy="10.4" r="4.2" />
          <circle cx="49.8" cy="13.4" r="3.5" />
          <ellipse cx="53.2" cy="33.2" rx="2.9" ry="4.2" />
        </g>
        <path d="M53 21.2 61 25.6 53 29.6Z" fill="#F07A13" />
        <path d="M27 52v7.2M37.5 52v7.2" stroke="#F07A13" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M8 22C7 42 16 55 32.5 55 46.5 55 54 45.5 54 33V24.5C54 17.6 49.6 13.5 44 13.5 38 13.5 34.300 17.5 33.6 23 32.800 29 28.5 32 22 29.5 17 27.5 13.5 23 8 22Z" fill="#0B3B26" />
        <path d="M19.5 41.6C19.5 37 23.800 33.800 29 33.800 35.6 33.800 41.800 37.6 41.800 41.6 41.800 45.6 35.6 49.200 29 49.200 23.800 49.200 19.5 46.200 19.5 41.6Z" fill="#FFF8E7" />
        <circle cx="46.6" cy="22.6" r="2.5" fill="#FFF8E7" />
      </g>
    </svg>
  );
}

/** The mark and the product name (APP_NAME from shared/app.json) in the heading face. */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('group/logo inline-flex items-center gap-2.5', className)}>
      <LogoMark className={cn('origin-bottom transition-transform duration-300 group-hover/logo:-rotate-6 motion-reduce:transform-none', compact ? 'h-8 w-8' : 'h-10 w-10')} />
      <span className={cn('whitespace-nowrap pt-1 font-display font-extrabold leading-none tracking-tight text-foreground', compact ? 'text-xl' : 'text-2xl')}>
        {APP_NAME}
      </span>
    </span>
  );
}
