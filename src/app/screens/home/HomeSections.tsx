import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { calculateFarm } from '@/services/calculation.service';
import { DEFAULT_CONFIG, optionKey, type CalculationResult } from '@/types/farm';
import type { SectionId } from '@/types/plan';
import { Art, type ArtName } from '../../art/Art';
import { CountText, InkText, Rise, RiseText } from '../../motion/Reveal';
import { StartButton } from '../../shell/SiteShell';
import { MoneyTable } from '../../ui/MoneyTable';
import { Loading } from '../../ui/States';

const H2 = 'display-text font-display text-4xl text-balance sm:text-6xl';
const LEAD = 'mt-5 max-w-[56ch] text-lg leading-relaxed text-muted-foreground';
const textLink = 'group inline-flex min-h-12 items-center gap-1.5 font-semibold text-primary underline-offset-4 hover:underline';

/** A section of the page, on white or on one of the theme's coloured bands. */
function Band({ id, on, children }: { id: string; on?: 'on-field' | 'on-yolk' | 'on-sky'; children: ReactNode }) {
  return (
    <section id={id} className={cn('scroll-mt-16 overflow-x-clip', on)}>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-8 lg:py-28">{children}</div>
    </section>
  );
}

const EXAMPLE = { ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' };

/**
 * One farm worked out by the same calculator the app uses, at the planner's default prices. A loss is shown as a
 * loss: the example is never tuned to look good.
 */
function Example({ startPath }: { startPath: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<CalculationResult | 'loading' | 'failed'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    calculateFarm(EXAMPLE, {}, controller.signal)
      .then(setState)
      .catch((error: Error) => {
        if (error.name !== 'AbortError') setState('failed');
      });
    return () => controller.abort();
  }, []);

  let body: ReactNode;
  if (state === 'loading') body = <Loading label={t('home.exampleLoading')} />;
  else if (state === 'failed') body = <p>{t('landing.exampleUnavailable')}</p>;
  else {
    const { returns, cost, flock, assumptions } = state;
    const loses = returns.annualProfit < 0;
    const prices = assumptions as unknown as Record<string, number>;
    body = (
      <>
        <p className="mb-4 leading-snug text-muted-foreground">
          {EXAMPLE.district}, {t('landing.exampleSub', { birds: formatNumber(flock.birds) })}.{' '}
          <strong className="text-foreground">{formatINRCompact(cost.projectCost)}</strong> {t('farm3d.toBuild')}.
        </p>
        <MoneyTable
          caption={t('landing.previewLabel')}
          lines={[
            { key: 'sales', label: t('pay.sales'), amount: returns.annualRevenue },
            { key: 'running', label: t('pay.running'), amount: -returns.annualOperatingCost },
          ]}
          total={{ key: 'left', label: t(loses ? 'pay.lost' : 'pay.left'), amount: returns.annualProfit, tone: loses ? 'bad' : 'good' }}
        />
        <p className="font-semibold">
          {t('right.kpiPayback')}: {returns.paybackYears === null ? t('estimate.paybackNever') : t('estimate.years', { years: formatNumber(returns.paybackYears) })}
        </p>
        <p className="mt-2 text-copy-14 leading-relaxed text-muted-foreground">
          {t('landing.exampleAssumptions', { sale: formatNumber(prices.saleInrPerKg), feed: formatNumber(prices.feedInrPerKg), chick: formatNumber(prices.chickInr) })}
        </p>
      </>
    );
  }
  return (
    <div data-testid="example-estimate" aria-busy={state === 'loading'} className="on-sky rounded-3xl p-5 sm:p-8">
      {body}
      <Link to={startPath} className={cn(textLink, 'mt-2')}>
        {t('landing.exampleTry').replace(/\s*→$/, '')}
        <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
      </Link>
    </div>
  );
}

/** The four questions a bank asks, each opening the sample farm's own answer. */
function BankQuestions({ startPath }: { startPath: string }) {
  const { t } = useI18n();
  return (
    <Band id="questions">
      <RiseText text={t('home.questionsTitle')} className={H2} />
      <p className={LEAD}>{t('home.questionsDesc')}</p>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-start lg:gap-16">
        <ul className="border-y border-border">
          {['cost', 'earnings', 'loan', 'risk'].map((step, i) => (
            <li key={step} className="border-t border-border first:border-t-0">
              <Link to={`/demo/money/${step}`} className="group flex items-center gap-4 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-3xl font-bold leading-tight group-hover:text-primary">{t(`home.q${i + 1}`)}</span>
                  <span className="mt-1 block leading-relaxed text-muted-foreground">{t(`home.a${i + 1}`)}</span>
                </span>
                <ChevronRight className="h-6 w-6 shrink-0 text-primary" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <Example startPath={startPath} />
      </div>
    </Band>
  );
}

function HowItWorks() {
  const { t } = useI18n();
  const pictures: ArtName[] = ['eggs', 'shed', 'report'];
  return (
    <Band id="how-it-works" on="on-yolk">
      <RiseText text={t('home.flowTitle')} className={cn(H2, 'max-w-4xl')} />
      <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
        {pictures.map((picture, i) => (
          <Rise as="li" key={picture} wait={i * 120} className="group flex items-center gap-5 md:block">
            <span className="block w-32 shrink-0 md:w-full md:max-w-xs">
              <Art name={picture} sizes="(min-width: 768px) 320px, 128px" className="lift-art" />
            </span>
            <span className="block">
              <h3 className="font-display text-3xl font-extrabold leading-tight">
                {i + 1}. {t(`home.flow${i + 1}Title`)}
              </h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{t(`home.flow${i + 1}Desc`)}</p>
            </span>
          </Rise>
        ))}
      </ol>
    </Band>
  );
}

// The shed has the double tile; its colour and the others' are chosen so that no picture sits on its own colour.
const PARTS: Array<{ id: SectionId; art: ArtName; tile: string }> = [
  { id: 'sheds', art: 'shed', tile: 'on-sky' },
  { id: 'chickens', art: 'hen-broiler', tile: 'on-yolk' },
  { id: 'feed', art: 'feed', tile: 'on-field' },
  { id: 'water', art: 'water', tile: 'on-yolk' },
  { id: 'climate', art: 'climate', tile: 'on-sky' },
  { id: 'manure', art: 'manure', tile: 'on-yolk' },
  { id: 'money', art: 'money', tile: 'on-field' },
];

function FarmParts() {
  const { t } = useI18n();
  return (
    <Band id="parts">
      <RiseText text={t('home.partsTitle')} className={H2} />
      <p className={LEAD}>{t('home.partsDesc')}</p>
      <ul className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {PARTS.map(({ id, art, tile }, i) => (
          <Rise as="li" key={id} wait={(i % 4) * 70} className={cn(i === 0 && 'col-span-2')}>
            <Link
              to={`/demo/${id}`}
              className={cn(
                tile,
                'group flex h-full overflow-hidden rounded-3xl p-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-white sm:p-6',
                i === 0 ? 'items-end justify-between gap-2' : 'flex-col justify-between'
              )}
            >
              <span className={cn('block shrink-0', i === 0 ? 'order-2 -my-2 -mr-2 w-1/2 sm:w-[56%]' : 'mx-auto w-full max-w-[13rem]')}>
                <Art name={art} sizes="(min-width: 1024px) 320px, 45vw" className="lift-art" />
              </span>
              <span className="mt-3 block min-w-0">
                <span className={cn('block font-display font-extrabold leading-tight', i === 0 ? 'text-3xl sm:text-4xl' : 'text-2xl')}>{t(`farm.section.${id}`)}</span>
                <span className="mt-1 block text-copy-16 leading-snug text-muted-foreground">{t(`home.part.${id}`)}</span>
              </span>
            </Link>
          </Rise>
        ))}
      </ul>
    </Band>
  );
}

const BIRDS: Array<{ art: ArtName; option: string; text: string }> = [
  { art: 'hen-broiler', option: 'broiler', text: 'home.birdBroiler' },
  { art: 'hen-layer', option: 'layer-cage', text: 'home.birdLayer' },
  { art: 'hen-desi', option: 'desi', text: 'home.birdDesi' },
];

function Birds() {
  const { t } = useI18n();
  return (
    <Band id="birds" on="on-sky">
      <RiseText text={t('home.birdsTitle')} className={H2} />
      <p className={LEAD}>{t('home.birdsDesc')}</p>
      <ul className="mt-10 grid gap-10 md:grid-cols-3 md:gap-6">
        {BIRDS.map(({ art, option, text }, i) => (
          <Rise as="li" key={art} wait={i * 120} className="group">
            <Art name={art} sizes="(min-width: 768px) 400px, 90vw" className="lift-art max-md:mx-auto max-md:max-w-xs" />
            <h3 className="mt-3 font-display text-3xl font-extrabold leading-tight">{t(optionKey('bird', option))}</h3>
            <p className="mt-2 leading-relaxed text-muted-foreground">{t(text)}</p>
          </Rise>
        ))}
      </ul>
      <CountText text={t('landing.trust1')} className="display-text mt-20 font-display text-5xl sm:text-7xl lg:text-8xl" />
      <p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-muted-foreground">{t('home.coverageDesc')}</p>
    </Band>
  );
}

function ForTheBank() {
  const { t } = useI18n();
  const items = [
    ['landing.exportPdfTitle', 'landing.exportPdfDesc'],
    ['landing.exportXlsxTitle', 'landing.exportXlsxDesc'],
    ['home.bankNabardTitle', 'home.bankNabardDesc'],
  ];
  return (
    <Band id="bank" on="on-field">
      <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <RiseText text={t('home.bankTitle')} className={H2} />
          <p className={LEAD}>{t('home.bankDesc')}</p>
          <dl className="mt-10 border-y border-border">
            {items.map(([title, text]) => (
              <div key={title} className="border-t border-border py-5 first:border-t-0">
                <dt className="font-display text-2xl font-bold leading-snug">{t(title)}</dt>
                <dd className="mt-1 leading-relaxed text-muted-foreground">{t(text)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Rise className="group">
          <Art name="report" sizes="(min-width: 1024px) 560px, 80vw" className="lift-art mx-auto max-w-xs lg:max-w-none" />
        </Rise>
      </div>
    </Band>
  );
}

/** Three things to ask the assistant; a tap shows what it does with the question. Then, plainly, where the question goes. */
function AskTheAdvisor() {
  const { t } = useI18n();
  const [asked, setAsked] = useState(1);
  return (
    <Band id="ai">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <RiseText text={t('landing.aiTitle')} className={H2} />
          <p className={LEAD}>{t('landing.aiDesc')}</p>
          <div className="mt-8 flex gap-4">
            <ShieldCheck className="mt-1 h-7 w-7 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
            <div>
              <h3 className="font-display text-xl font-bold leading-snug">{t('landing.faq4Q')}</h3>
              <p className="mt-1 leading-relaxed text-muted-foreground">{t('landing.faq4A')}</p>
            </div>
          </div>
        </div>
        <div>
          <div role="group" aria-label={t('landing.aiTitle')} className="flex flex-col items-end gap-3">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={asked === n}
                onClick={() => setAsked(n)}
                className={cn(
                  'min-h-14 max-w-full rounded-2xl rounded-br-sm border-2 px-5 py-3 text-left text-lg font-semibold leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                  asked === n ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-primary'
                )}
              >
                {t(`home.ask${n}`)}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="mt-5 max-w-md rounded-2xl rounded-bl-sm border border-border bg-card p-5">
            <div key={asked} className="panel-in">
              <h3 className="font-display text-xl font-bold">{t(`landing.aiPoint${asked}Title`)}</h3>
              <p className="mt-1 leading-relaxed text-muted-foreground">{t(`landing.aiPoint${asked}Desc`)}</p>
            </div>
          </div>
        </div>
      </div>
    </Band>
  );
}

function CommonQuestions() {
  const { t } = useI18n();
  return (
    <Band id="faq" on="on-sky">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.5fr] lg:gap-16">
        <RiseText text={t('landing.commonQuestions')} className={H2} />
        <div className="border-y border-border">
          {[1, 2, 3].map((n) => (
            <details key={n} className="group border-t border-border first:border-t-0">
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-xl font-bold leading-snug hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                {t(`landing.faq${n}Q`)}
                <ChevronDown className="h-6 w-6 shrink-0 text-primary transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="max-w-[60ch] pb-5 leading-relaxed text-muted-foreground">{t(`landing.faq${n}A`)}</p>
            </details>
          ))}
        </div>
      </div>
    </Band>
  );
}

function LastCall({ startPath }: { startPath: string }) {
  const { t } = useI18n();
  return (
    <section className="on-yolk overflow-hidden">
      <div className="mx-auto grid max-w-7xl items-center px-4 pt-16 sm:px-8 lg:grid-cols-2 lg:pt-10">
        <div className="lg:pb-10">
          <RiseText text={t('home.ctaTitle')} className={H2} />
          <p className="mb-8 mt-5 text-xl">{t('home.ctaDesc')}</p>
          <StartButton to={startPath} label={t('home3.start')} />
        </div>
        <Rise className="relative mx-auto w-full max-w-md lg:max-w-none">
          <Art name="shed" sizes="(min-width: 1024px) 600px, 90vw" />
          <Art name="hen-broiler" sizes="220px" className="absolute bottom-0 left-0 w-[32%]" />
        </Rise>
      </div>
    </section>
  );
}

/** What Kukkut does, in one sentence that fills in as it is read. */
function InOneLine() {
  const { t } = useI18n();
  return (
    <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-8 lg:pt-32">
      <InkText text={t('home.heroDesc')} className="display-text max-w-[22ch] font-display text-4xl text-pretty sm:text-6xl lg:text-7xl" />
    </section>
  );
}

/** Everything under the home page's first screen. */
export function HomeSections({ startPath }: { startPath: string }) {
  return (
    <>
      <InOneLine />
      <BankQuestions startPath={startPath} />
      <HowItWorks />
      <FarmParts />
      <Birds />
      <ForTheBank />
      <AskTheAdvisor />
      <CommonQuestions />
      <LastCall startPath={startPath} />
    </>
  );
}
