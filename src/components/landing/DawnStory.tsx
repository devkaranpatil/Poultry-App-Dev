import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown } from 'lucide-react';
import { Reveal } from '@/components/motion/Reveal';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { Photo } from '@/components/media/Photo';
import { dawnCapable } from './dawn/dawnCapable';

const DawnScene = lazy(() => import('./dawn/DawnScene'));

/** If the 3D scene cannot run, the still picture behind it simply stays. */
class SceneGuard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The still of the scene: the page's largest paint, preloaded by index.html with the same sources. */
function Still({ alt }: { alt: string }) {
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet="/images/dawn-shed-tall-480.webp 480w, /images/dawn-shed-tall-900.webp 900w" sizes="100vw" />
      <img
        src="/images/dawn-shed-1024.webp"
        srcSet="/images/dawn-shed-1024.webp 1024w, /images/dawn-shed-1920.webp 1920w"
        sizes="100vw"
        width={1920}
        height={1080}
        alt={alt}
        {...{ fetchpriority: 'high' }}
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover object-[68%_50%] max-md:object-top"
      />
    </picture>
  );
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Fades in over a..b and out over c..d. */
const window4 = (p: number, a: number, b: number, c: number, d: number) => Math.min(clamp((p - a) / (b - a)), 1 - clamp((p - c) / (d - c)));

/** When each part of the words is on screen, along the scroll. The camera's own path is in DawnScene.tsx. */
const PARTS: Array<[number, number, number, number]> = [
  [-1, -0.5, 0.09, 0.17],
  [0.2, 0.27, 0.42, 0.48],
  [0.6, 0.67, 0.76, 0.81],
  [0.85, 0.91, 2, 3],
];

interface Step {
  title: string;
  desc: string;
}

/**
 * The top of the home page: a poultry shed at dawn. On a capable screen it is live 3D, and scrolling opens the roof and
 * takes the camera in among the flock while the three steps of "how it works" pass. Everywhere else it is a still
 * picture, with the steps as a plain section below it.
 */
export function DawnStory({ title, steps, hero }: { title: string; steps: Step[]; hero: ReactNode }) {
  const { t } = useI18n();
  const [live] = useState(dawnCapable);
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [running, setRunning] = useState(true);
  const section = useRef<HTMLElement>(null);
  const parts = useRef<Array<HTMLDivElement | null>>([]);
  const progress = useRef(0);

  // The 3D code is fetched once the page itself has finished loading.
  useEffect(() => {
    if (!live) return undefined;
    let timer = 0;
    const start = () => {
      timer = window.setTimeout(() => setMounted(true), 150);
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('load', start);
    };
  }, [live]);

  useEffect(() => {
    const el = section.current;
    if (!live || !el) return undefined;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const p = clamp((64 - box.top) / Math.max(1, box.height - (window.innerHeight - 64)));
      progress.current = p;
      parts.current.forEach((part, i) => {
        if (!part) return;
        const shown = window4(p, ...PARTS[i]);
        part.style.opacity = String(shown);
        part.style.transform = `translateY(${(1 - shown) * (p < PARTS[i][1] ? 36 : -36)}px)`;
        // Out of sight is also out of the tab order.
        part.style.visibility = shown < 0.02 ? 'hidden' : 'visible';
      });
    };
    const request = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, [live]);

  // Nothing is drawn while the scene is off screen or the tab is hidden.
  useEffect(() => {
    const el = section.current;
    if (!live || !el || typeof IntersectionObserver === 'undefined') return undefined;
    let seen = true;
    const update = () => setRunning(seen && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      update();
    });
    observer.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [live]);

  const onReady = useCallback(() => setReady(true), []);
  const giveUp = useCallback(() => setFailed(true), []);
  const shade = (
    <>
      <div aria-hidden="true" className="absolute inset-0 hidden bg-gradient-to-r from-[hsl(165_45%_6%/0.86)] via-[hsl(165_45%_6%/0.42)] via-45% to-transparent to-75% md:block" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[hsl(165_45%_6%)] via-[hsl(165_45%_6%/0.88)] via-40% to-transparent to-75% md:from-[hsl(165_45%_6%/0.7)] md:via-transparent md:via-30%" />
    </>
  );

  if (!live) {
    return (
      <>
        <section className="relative isolate flex min-h-[calc(100svh-4rem)] flex-col justify-end overflow-hidden bg-[hsl(165_45%_6%)] text-white md:justify-center" data-testid="dawn-still">
          <Still alt={t('home.sceneAlt')} />
          {shade}
          <div className="relative mx-auto w-full max-w-7xl px-4 pb-12 pt-[46svh] sm:px-6 md:py-20 lg:px-8">{hero}</div>
        </section>
        <section id="how-it-works" className="scroll-mt-16">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
            <h2 className="max-w-2xl font-display text-3xl font-extrabold leading-tight sm:text-heading-40">{title}</h2>
            <div className="mt-10 grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
              <Photo name="shed-interior" alt={t('home.interiorAlt')} sizes="(min-width: 1024px) 55vw, 100vw" className="aspect-[16/10] w-full rounded-card lg:h-full" />
              <ol className="divide-y divide-border">
                {steps.map((step, index) => (
                  <Reveal as="li" key={step.title} className="flex gap-5 py-6 first:pt-0 last:pb-0">
                    <span aria-hidden="true" className="font-display text-4xl font-extrabold leading-none text-straw-ink">{index + 1}</span>
                    <div>
                      <h3 className="font-display text-2xl font-extrabold leading-tight">{step.title}</h3>
                      <p className="mt-2 text-copy-16 leading-relaxed text-muted-foreground">{step.desc}</p>
                    </div>
                  </Reveal>
                ))}
              </ol>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <section ref={section} className="relative h-[460svh] bg-[hsl(165_45%_6%)] text-white" data-testid="dawn-live" data-ready={ready && !failed ? 'true' : 'false'}>
      <span id="how-it-works" className="absolute top-[24%]" />
      <div className="sticky top-16 isolate h-[calc(100svh-4rem)] overflow-hidden">
        <Still alt={t('home.sceneAlt')} />
        {mounted && !failed ? (
          <div className={cn('absolute inset-0 transition-opacity duration-1000', ready ? 'opacity-100' : 'opacity-0')}>
            <SceneGuard onFail={giveUp}>
              <Suspense fallback={null}>
                <DawnScene running={running} progress={progress} onReady={onReady} onTooSlow={giveUp} />
              </Suspense>
            </SceneGuard>
          </div>
        ) : null}
        {shade}
        <div className="absolute inset-0 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div ref={(el) => { parts.current[0] = el; }} className="absolute inset-x-4 inset-y-0 flex flex-col justify-center sm:inset-x-6 lg:inset-x-8">
            {hero}
            <p className="absolute bottom-8 left-0 flex items-center gap-2 text-label-13 font-semibold text-white/85">
              <ArrowDown className="h-4 w-4 motion-safe:animate-bounce" aria-hidden="true" />
              {t('home.scrollCue')}
            </p>
          </div>
          <h2 className="sr-only">{title}</h2>
          {steps.map((step, index) => (
            <div
              key={step.title}
              ref={(el) => { parts.current[index + 1] = el; }}
              style={{ opacity: 0 }}
              className="absolute inset-x-4 inset-y-0 flex flex-col justify-end pb-24 sm:inset-x-6 lg:inset-x-8"
            >
              <span aria-hidden="true" className="font-display text-8xl font-extrabold leading-none text-straw">{index + 1}</span>
              <h3 className="mt-2 font-display text-heading-49 font-extrabold leading-tight">{step.title}</h3>
              <p className="mt-3 max-w-[30rem] text-lg leading-relaxed text-white/90">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
