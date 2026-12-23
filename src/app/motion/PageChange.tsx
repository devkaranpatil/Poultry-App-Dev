import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, type Location } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import { Art, type ArtName } from '../art/Art';
import { coverPage, uncoverPage } from '../intro/intro';
import { destinationOf, pageGroup, pageMotionWelcome } from './pageChanges';
import './pageChange.css';

const COVER_MS = 520;
/** Long enough to read the name of the page. */
const HOLD_MS = 320;
const OPEN_MS = 620;
/** A page that is still loading after this shows its own "Loading". */
const LONGEST_HOLD_MS = 5000;
const FIRST_PICTURES: ArtName[] = ['hen-layer', 'shed', 'eggs'];

type Phase = 'idle' | 'covering' | 'covered' | 'opening';

/**
 * Moving to another page: a coloured panel drops over the old one with the new page's picture and name, the page is
 * changed under it, and the panel falls away. The old page stays until it is covered, so `children` is given the
 * location to show, which trails the address bar by that long. Tabs of one farm, and steps of one form, change at once.
 */
export function PageChange({ children }: { children: (shown: Location) => ReactNode }) {
  const { t } = useI18n();
  const location = useLocation();
  const [shown, setShown] = useState(location);
  const [phase, setPhase] = useState<Phase>('idle');
  const [heading, setHeading] = useState(location.pathname);

  const leaving = pageGroup(location.pathname) !== pageGroup(shown.pathname) && pageMotionWelcome();
  // Under the panel, and between tabs of one place, the page simply follows the address.
  if (shown !== location && (!leaving || phase === 'covered')) setShown(location);
  if (leaving && (phase === 'idle' || phase === 'opening')) {
    setHeading(location.pathname);
    setPhase('covering');
  }

  useEffect(() => {
    if (phase === 'idle') return undefined;
    if (phase === 'covering') {
      coverPage();
      const timer = window.setTimeout(() => setPhase('covered'), COVER_MS);
      return () => window.clearTimeout(timer);
    }
    if (phase === 'covered') {
      const start = performance.now();
      const timer = window.setInterval(() => {
        const waited = performance.now() - start;
        const loading = document.querySelector('[data-page-loading]') !== null;
        if (waited >= HOLD_MS && (!loading || waited >= LONGEST_HOLD_MS)) setPhase('opening');
      }, 40);
      return () => window.clearInterval(timer);
    }
    // The new headline rises once the panel has passed it.
    const headline = window.setTimeout(uncoverPage, OPEN_MS * 0.4);
    const timer = window.setTimeout(() => setPhase('idle'), OPEN_MS);
    return () => {
      window.clearTimeout(headline);
      window.clearTimeout(timer);
      uncoverPage();
    };
  }, [phase]);

  // The likeliest pictures are fetched ahead, so that the panel never drops empty.
  useEffect(() => {
    if (!pageMotionWelcome()) return undefined;
    const timer = window.setTimeout(() => {
      for (const name of FIRST_PICTURES) new Image().src = `/images/art/${name}-320.webp`;
    }, 2500);
    return () => window.clearTimeout(timer);
  }, []);

  const to = destinationOf(heading);
  return (
    <>
      {children(shown)}
      {phase === 'idle' ? null : (
        <div className={`page-change ${to.band}`} data-phase={phase} data-testid="page-change" aria-hidden="true">
          <div className="page-change-picture">
            <Art name={to.art} sizes="220px" eager />
          </div>
          <p className="page-change-name">
            <span>{t(to.label)}</span>
          </p>
        </div>
      )}
    </>
  );
}
