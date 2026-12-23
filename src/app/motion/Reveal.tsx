import { Fragment, useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode, type RefObject } from 'react';
import { cn } from '@/lib/utils';
import { useUncovered } from '../intro/intro';
import './motion.css';

/** Motion only where the browser can tell when something comes into view and the visitor has not asked for less of it. */
const motionWelcome = () =>
  typeof IntersectionObserver !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** False until the element has been scrolled to and nothing (the loading screen) covers it; then true for good. */
function useShown(ref: RefObject<HTMLElement>): boolean {
  const uncovered = useUncovered();
  const [seen, setSeen] = useState(() => !motionWelcome());
  useEffect(() => {
    if (seen || !uncovered || !ref.current) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setSeen(true);
      },
      { rootMargin: '0px 0px -8% 0px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen, uncovered, ref]);
  return seen;
}

/** Whole words, never letters: a Devanagari letter and its marks must stay together. */
const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

/** A heading whose words rise into place one after another. A screen reader reads it as plain text. */
export function RiseText({ as: Tag = 'h2', text, className, id }: { as?: ElementType; text: string; className?: string; id?: string }) {
  const ref = useRef<HTMLElement>(null);
  const shown = useShown(ref);
  return (
    <Tag ref={ref} id={id} data-shown={shown} className={className}>
      {wordsOf(text).map((word, i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : null}
          <span className="rise-word">
            <span style={{ '--i': i } as CSSProperties}>{word}</span>
          </span>
        </Fragment>
      ))}
    </Tag>
  );
}

/** Anything else that rises into place; `wait` staggers neighbours. */
export function Rise({ as: Tag = 'div', wait = 0, className, children }: { as?: ElementType; wait?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const shown = useShown(ref);
  return (
    <Tag ref={ref} data-shown={shown} className={cn('rise', className)} style={{ '--wait': `${wait}ms` } as CSSProperties}>
      {children}
    </Tag>
  );
}

/** A statement whose words go from faint to full as the page is scrolled through it. */
export function InkText({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const words = wordsOf(text);
  const [inked, setInked] = useState(() => (motionWelcome() ? 0 : words.length));
  const count = words.length;
  useEffect(() => {
    if (!motionWelcome()) return undefined;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = ref.current?.getBoundingClientRect();
      if (!box) return;
      // Starts as the text enters the lower part of the screen, done by the time it reaches the middle.
      const start = window.innerHeight * 0.92;
      const end = window.innerHeight * 0.5;
      const middle = box.top + box.height / 2;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      const part = atEnd ? 1 : Math.min(1, Math.max(0, (start - middle) / (start - end)));
      // Never back to faint: what has been read stays readable.
      setInked((now) => Math.max(now, Math.round(part * count)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [count]);
  return (
    <p ref={ref} className={className}>
      {words.map((word, i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : null}
          <span className="ink-word" style={{ opacity: i < inked ? 1 : 0.28 }}>
            {word}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

const COUNT_MS = 1100;

/** Text whose numbers count up once when it is reached. Only for facts about coverage, never for rupee figures. */
export function CountText({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const shown = useShown(ref);
  const [part, setPart] = useState(() => (motionWelcome() ? 0 : 1));
  useEffect(() => {
    if (!shown || !motionWelcome()) return undefined;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / COUNT_MS);
      setPart(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  return (
    <p ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="tabular-nums">
        {text.replace(/\d+/g, (n) => String(Math.round(Number(n) * part)))}
      </span>
    </p>
  );
}
