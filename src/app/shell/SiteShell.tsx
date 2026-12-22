import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { APP_NAME } from '@/config/app';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { markPageComplete } from '../intro/intro';
import { RiseText } from '../motion/Reveal';
import { useNewLook } from '../theme/useNewLook';
import { Button } from '../ui/Button';
import { MainMenu } from './MainMenu';

export interface SiteLink {
  href: string;
  label: string;
}

/** The head of the public pages. On a phone the sections are reached by scrolling and signing in from the menu. */
export function SiteHeader({ links = [] }: { links?: SiteLink[] }) {
  const { t } = useI18n();
  const { isAuthenticated } = useAuth();
  return (
    <header className="on-field sticky top-0 z-40">
      <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-8">
        <Link to="/" aria-label={t('app.goHome', { app: APP_NAME })} className="inline-flex min-h-12 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
        </Link>
        {links.length > 0 ? (
          <nav aria-label={t('site.primaryNav')} className="hidden items-center gap-1 md:flex">
            {links.map((link) => (
              <a key={link.href} href={link.href} className="inline-flex min-h-12 items-center rounded-xl px-4 text-copy-16 font-semibold text-muted-foreground hover:bg-accent hover:text-accent-foreground">
                {link.label}
              </a>
            ))}
          </nav>
        ) : null}
        <div className="flex items-center gap-1 sm:gap-2">
          {isAuthenticated ? (
            <Button asChild kind="plain" className="hidden sm:inline-flex">
              <Link to="/farm">{t('home.openWorkspace')}</Link>
            </Button>
          ) : (
            <>
              <Button asChild kind="quiet" className="hidden sm:inline-flex">
                <Link to="/login">{t('landing.login')}</Link>
              </Button>
              <Button asChild kind="plain" className="hidden sm:inline-flex">
                <Link to="/signup">{t('landing.signup')}</Link>
              </Button>
            </>
          )}
          <MainMenu />
        </div>
      </div>
    </header>
  );
}

const footLink =
  'inline-flex min-h-12 items-center text-copy-16 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-foreground';

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="on-field">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-5 max-w-sm font-display text-3xl font-bold leading-tight">{t('site.tagline')}</p>
        </div>
        <nav aria-label={t('site.footPlan')}>
          <h2 className="font-display text-lg font-bold">{t('site.footPlan')}</h2>
          <ul className="mt-1">
            <li><NavLink to="/start" className={footLink}>{t('home3.start')}</NavLink></li>
            <li><NavLink to="/demo" className={footLink}>{t('landing.tryDemo')}</NavLink></li>
            {/* Static pages built by scripts/statePages.mjs, outside the app: a full page load, not a router link. */}
            <li><a href="/poultry-farm-cost/" className={footLink}>{t('site.costByState')}</a></li>
          </ul>
        </nav>
        <nav aria-label={t('site.footHelp')}>
          <h2 className="font-display text-lg font-bold">{t('site.footHelp')}</h2>
          <ul className="mt-1">
            <li><NavLink to="/privacy" className={footLink}>{t('landing.privacy')}</NavLink></li>
            <li><NavLink to="/terms" className={footLink}>{t('landing.terms')}</NavLink></li>
            <li><NavLink to="/cookies" className={footLink}>{t('cookies.title')}</NavLink></li>
            <li><NavLink to="/support" className={footLink}>{t('landing.contact')}</NavLink></li>
          </ul>
        </nav>
      </div>
      <p className="mx-auto max-w-7xl px-4 pb-8 text-copy-14 text-muted-foreground sm:px-8">{t('landing.copyright', { year: new Date().getFullYear() })}</p>
    </footer>
  );
}

export interface PageSection {
  id: string;
  title: string;
}

/** The headings of a long page. Beside the text on a laptop, with the one being read marked; a list to jump from on a phone. */
function PageIndex({ sections }: { sections: PageSection[] }) {
  const { t } = useI18n();
  const [reading, setReading] = useState(sections[0]?.id);
  const ids = sections.map((section) => section.id).join(' ');
  useEffect(() => {
    const onScroll = () => {
      const all = ids.split(' ');
      const passed = all.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 160);
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setReading(atEnd ? all[all.length - 1] : (passed[passed.length - 1] ?? all[0]));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [ids]);
  return (
    <nav aria-label={t('site.onThisPage')} className="mb-10 rounded-2xl bg-secondary p-3 lg:sticky lg:top-24 lg:mb-0 lg:self-start">
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={reading === section.id ? 'location' : undefined}
              className="flex min-h-12 items-center rounded-xl px-3 text-copy-16 leading-snug text-muted-foreground hover:text-foreground lg:min-h-11 lg:aria-[current=location]:bg-card lg:aria-[current=location]:font-semibold lg:aria-[current=location]:text-primary"
            >
              {section.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The policies and help, so each is one tap from the others. */
function PolicyTabs() {
  const { t } = useI18n();
  const pages = [
    ['/privacy', 'landing.privacy'],
    ['/terms', 'landing.terms'],
    ['/cookies', 'cookies.title'],
    ['/support', 'support.title'],
  ];
  return (
    <nav aria-label={t('site.footHelp')} className="flex flex-wrap gap-2">
      {pages.map(([to, label]) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-12 items-center rounded-xl border px-4 text-copy-16 font-semibold',
              isActive ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-accent'
            )
          }
        >
          {t(label)}
        </NavLink>
      ))}
    </nav>
  );
}

/** A page to read: a policy, or help. Long ones pass their `sections` for an index. */
export function ReadingPage({ title, intro, sections, children }: { title: string; intro: string; sections?: PageSection[]; children: ReactNode }) {
  useNewLook();
  useEffect(markPageComplete, []);
  return (
    <div className="flex min-h-dvh flex-col bg-background text-copy-17 text-foreground">
      <SiteHeader />
      <main className="flex-1">
        <div className="on-field">
          <div className="mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-8 sm:pb-14 sm:pt-14">
            <RiseText key={title} as="h1" text={title} className="display-text font-display text-5xl sm:text-7xl" />
            <p className="mb-8 mt-4 max-w-[62ch] text-lg leading-relaxed text-muted-foreground">{intro}</p>
            <PolicyTabs />
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-8">
        {sections ? (
          <div className="mt-10 lg:mt-14 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-14">
            <PageIndex sections={sections} />
            <div className="max-w-[66ch] space-y-10 leading-relaxed [&_h2]:scroll-mt-24 [&_h2]:font-display [&_h2]:text-3xl [&_h2]:font-bold [&_h2]:leading-tight [&_p]:mt-2">{children}</div>
          </div>
        ) : (
          <div className="mt-12">{children}</div>
        )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export function StartButton({ to, label }: { to: string; label: string }) {
  return (
    <Button asChild className="min-h-14 text-lg">
      <Link to={to}>
        {label}
        <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}
