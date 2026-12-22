import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Bird, ChevronDown, ChevronRight, Droplets, IndianRupee, Recycle, ShieldCheck, SunMedium, Warehouse, Wheat, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { calculateFarm } from '@/services/calculation.service';
import { DEFAULT_CONFIG, optionKey, type CalculationResult } from '@/types/farm';
import type { SectionId } from '@/types/plan';
import { BirdPicture, type BirdKind } from '../../art/Birds';
import { PartPicture } from '../../art/PartPicture';
import { ShedScene } from '../../art/ShedScene';
import { StartButton } from '../../shell/SiteShell';
import { MoneyTable } from '../../ui/MoneyTable';
import { Loading } from '../../ui/States';

const H2 = 'font-display text-heading-32 font-bold leading-tight sm:text-heading-40';
const LEAD = 'mt-3 max-w-[56ch] text-lg leading-relaxed text-muted-foreground';
const textLink = 'group inline-flex min-h-12 items-center gap-1.5 font-semibold text-primary underline-offset-4 hover:underline';

function Band({ id, tinted = false, children }: { id: string; tinted?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={cn('scroll-mt-16', tinted && 'bg-secondary')}>
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8 lg:py-24">{children}</div>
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
    <div data-testid="example-estimate" aria-busy={state === 'loading'} className="rounded-2xl border border-border bg-card p-5 sm:p-6">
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
      <h2 className={H2}>{t('home.questionsTitle')}</h2>
      <p className={LEAD}>{t('home.questionsDesc')}</p>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-start lg:gap-16">
        <ul className="border-y border-border">
          {['cost', 'earnings', 'loan', 'risk'].map((step, i) => (
            <li key={step} className="border-t border-border first:border-t-0">
              <Link to={`/demo/money/${step}`} className="group flex items-center gap-4 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-2xl font-bold leading-snug group-hover:text-primary">{t(`home.q${i + 1}`)}</span>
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

/** The headings of the printed report (src/lib/export/printReport.ts), in its order. The bars are not figures. */
function ReportSheet() {
  const { t } = useI18n();
  return (
    <div data-testid="report-sheet" className="mx-auto w-full max-w-sm -rotate-1 rounded-lg border border-border bg-card p-6 shadow-elevated">
      <div className="border-b-2 border-primary pb-3">
        <Logo compact />
      </div>
      <ol className="mt-4 space-y-4">
        {['shed', 'capitalCost', 'returns', 'loan', 'siting', 'biosecurity'].map((key, i) => (
          <li key={key}>
            <p className="font-semibold leading-snug">{t(`report.print.${key}`)}</p>
            <span aria-hidden="true" className="mt-2 flex justify-between gap-6">
              <span className="h-2 rounded-full bg-muted" style={{ width: `${46 + ((i * 17) % 30)}%` }} />
              <span className="h-2 w-10 rounded-full bg-accent" />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function HowItWorks() {
  const { t } = useI18n();
  const pictures = [
    <BirdPicture key="1" kind="layer" />,
    <PartPicture key="2" part="housing" value="open-sided" />,
    <svg key="3" viewBox="0 0 160 120" className="block h-auto w-full" aria-hidden="true">
      <path d="M50 14h46l16 16v78H50z" fill="#fff" stroke="#A9BCC4" strokeWidth="2" />
      <path d="M96 14v16h16z" fill="#C4D2D7" />
      <path d="M60 42h34M60 54h42M60 66h28M60 88h42" stroke="#C4D2D7" strokeWidth="5" strokeLinecap="round" />
      <path d="M92 66h10" stroke="#2F8F4E" strokeWidth="5" strokeLinecap="round" />
      <circle cx="112" cy="94" r="14" fill="#2F8F4E" />
      <path d="M105 94l5 5 9-10" stroke="#fff" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>,
  ];
  return (
    <Band id="how-it-works" tinted>
      <h2 className={cn(H2, 'max-w-2xl')}>{t('home.flowTitle')}</h2>
      <ol className="mt-10 grid gap-8 md:grid-cols-3">
        {pictures.map((picture, i) => (
          <li key={i} className="flex gap-5 md:block">
            <span className="flex h-[5.25rem] w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-daylight md:aspect-[4/3] md:h-auto md:w-full">
              <span className={i === 0 ? 'w-full' : 'w-24 md:w-3/4'}>{picture}</span>
            </span>
            <span className="block md:mt-4">
              <h3 className="font-display text-2xl font-bold">
                {i + 1}. {t(`home.flow${i + 1}Title`)}
              </h3>
              <p className="mt-1 leading-relaxed text-muted-foreground">{t(`home.flow${i + 1}Desc`)}</p>
            </span>
          </li>
        ))}
      </ol>
    </Band>
  );
}

const PARTS: Array<[SectionId, LucideIcon]> = [
  ['sheds', Warehouse],
  ['chickens', Bird],
  ['feed', Wheat],
  ['water', Droplets],
  ['climate', SunMedium],
  ['manure', Recycle],
  ['money', IndianRupee],
];

function FarmParts() {
  const { t } = useI18n();
  return (
    <Band id="parts">
      <h2 className={H2}>{t('home.partsTitle')}</h2>
      <p className={LEAD}>{t('home.partsDesc')}</p>
      <ul className="mt-8 grid border-t border-border md:grid-cols-2 md:gap-x-12">
        {PARTS.map(([id, Icon]) => (
          <li key={id} className="border-b border-border">
            <Link to={`/demo/${id}`} className="group flex min-h-20 items-center gap-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Icon className="h-8 w-8 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-xl font-bold leading-snug group-hover:text-primary">{t(`farm.section.${id}`)}</span>
                <span className="block leading-snug text-muted-foreground">{t(`home.part.${id}`)}</span>
              </span>
              <ChevronRight className="h-6 w-6 shrink-0 text-primary" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Band>
  );
}

const BIRDS: Array<{ kind: BirdKind; option: string; text: string }> = [
  { kind: 'broiler', option: 'broiler', text: 'home.birdBroiler' },
  { kind: 'layer', option: 'layer-cage', text: 'home.birdLayer' },
  { kind: 'desi', option: 'desi', text: 'home.birdDesi' },
];

function Birds() {
  const { t } = useI18n();
  return (
    <Band id="birds" tinted>
      <h2 className={H2}>{t('home.birdsTitle')}</h2>
      <p className={LEAD}>{t('home.birdsDesc')}</p>
      <ul className="mt-10 grid gap-8 md:grid-cols-3">
        {BIRDS.map(({ kind, option, text }) => (
          <li key={kind}>
            <span className="block overflow-hidden rounded-2xl bg-daylight">
              <BirdPicture kind={kind} />
            </span>
            <h3 className="mt-4 font-display text-2xl font-bold">{t(optionKey('bird', option))}</h3>
            <p className="mt-1 leading-relaxed text-muted-foreground">{t(text)}</p>
          </li>
        ))}
      </ul>
      <p className="mt-12 font-display text-heading-32 font-bold leading-tight text-primary sm:text-heading-45">{t('landing.trust1')}</p>
      <p className="mt-2 max-w-[56ch] leading-relaxed text-muted-foreground">{t('home.coverageDesc')}</p>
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
    <Band id="bank">
      <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <h2 className={H2}>{t('home.bankTitle')}</h2>
          <p className={LEAD}>{t('home.bankDesc')}</p>
          <dl className="mt-8 border-y border-border">
            {items.map(([title, text]) => (
              <div key={title} className="border-t border-border py-4 first:border-t-0">
                <dt className="font-display text-xl font-bold leading-snug">{t(title)}</dt>
                <dd className="mt-1 leading-relaxed text-muted-foreground">{t(text)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <ReportSheet />
      </div>
    </Band>
  );
}

/** Three things to ask the assistant; a tap shows what it does with the question. Then, plainly, where the question goes. */
function AskTheAdvisor() {
  const { t } = useI18n();
  const [asked, setAsked] = useState(1);
  return (
    <Band id="ai" tinted>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <h2 className={H2}>{t('landing.aiTitle')}</h2>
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
    <Band id="faq">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.5fr] lg:gap-16">
        <h2 className={H2}>{t('landing.commonQuestions')}</h2>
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
    <section className="grid bg-daylight lg:grid-cols-2">
      <div className="flex flex-col items-start justify-center px-4 py-14 sm:px-8 lg:py-24 lg:pl-[max(2rem,calc((100vw-72rem)/2+2rem))]">
        <h2 className={cn(H2, 'max-w-[20ch]')}>{t('home.ctaTitle')}</h2>
        <p className="mb-7 mt-3 text-lg">{t('home.ctaDesc')}</p>
        <StartButton to={startPath} label={t('home3.start')} />
      </div>
      <div className="relative h-64 lg:h-auto">
        <ShedScene label={t('home3.drawing')} className="absolute inset-0 h-full w-full" />
      </div>
    </section>
  );
}

/** Everything under the home page's first screen. */
export function HomeSections({ startPath }: { startPath: string }) {
  return (
    <>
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
