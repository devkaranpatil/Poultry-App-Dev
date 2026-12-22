import { APP_NAME } from '@/config/app';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/brand/Logo';
import { TopRightMenu } from '@/components/TopRightMenu';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';

export interface SiteNavLink {
  href: string;
  label: string;
}

/** Sticky header for public pages (landing, support, legal). */
export function SiteHeader({
  links = [],
  onSignup,
}: {
  links?: SiteNavLink[];
  /** Opens sign-up in place (e.g. a modal); falls back to the /signup page. */
  onSignup?: () => void;
}) {
  const { t } = useI18n();
  const { isAuthenticated } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const primaryAction = isAuthenticated ? (
    <Button asChild size="sm">
      <Link to="/farm">
        {t('home.openWorkspace')}
        <ArrowRight className="ml-1.5 h-4 w-4" />
      </Link>
    </Button>
  ) : onSignup ? (
    <Button size="sm" onClick={onSignup}>
      {t('landing.signup')}
    </Button>
  ) : (
    <Button asChild size="sm">
      <Link to="/signup">{t('landing.signup')}</Link>
    </Button>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" aria-label={t('app.goHome', { app: APP_NAME })} className="coarse:inline-flex coarse:min-h-11 coarse:items-center">
          <Logo />
        </Link>

        {links.length > 0 ? (
          <nav aria-label={t('site.primaryNav')} className="hidden items-center gap-8 text-copy-15 font-medium text-muted-foreground md:flex">
            {links.map((link) => (
              <a key={link.href} href={link.href} className="transition-colors hover:text-foreground">
                {link.label}
              </a>
            ))}
          </nav>
        ) : null}

        <div className="flex items-center gap-2">
          {!isAuthenticated ? (
            <Button asChild size="sm" variant="ghost" className="hidden sm:inline-flex">
              <Link to="/login">{t('landing.login')}</Link>
            </Button>
          ) : null}
          <span className="hidden sm:inline-flex">{primaryAction}</span>
          <TopRightMenu />
          {links.length > 0 ? (
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-expanded={mobileOpen}
              aria-label={t('site.toggleMenu')}
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          ) : null}
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-border bg-background px-4 pb-4 pt-2 md:hidden">
          <nav aria-label={t('site.primaryNav')} className="flex flex-col">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="border-b border-border px-1 py-4 font-display text-xl font-extrabold text-foreground last:border-0 hover:text-primary"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 flex gap-2">
            {!isAuthenticated ? (
              <Button asChild variant="outline" className="flex-1">
                <Link to="/login">{t('landing.login')}</Link>
              </Button>
            ) : null}
            <span className="flex flex-1 [&>*]:w-full">{primaryAction}</span>
          </div>
        </div>
      ) : null}
    </header>
  );
}

const footerLink = 'inline-flex min-h-9 items-center hover:text-foreground hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-foreground coarse:min-h-11';

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_1fr] lg:px-8">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-md font-display text-2xl font-extrabold leading-snug">{t('site.tagline')}</p>
        </div>
        {/* Planning on the left, help and rules on the right. */}
        <nav aria-label={t('site.footerNav')} className="grid grid-cols-2 gap-6 text-copy-15 text-muted-foreground">
          <div className="flex flex-col items-start gap-1">
            <NavLink to="/start" className={footerLink}>{t('landing.tryEstimate')}</NavLink>
            <NavLink to="/demo" className={footerLink}>{t('landing.tryDemo')}</NavLink>
            {/* Static pages built by scripts/statePages.mjs, outside the app: a full page load, not a router link. */}
            <a href="/poultry-farm-cost/" className={footerLink}>{t('site.costByState')}</a>
          </div>
          <div className="flex flex-col items-start gap-1">
            <NavLink to="/support" className={footerLink}>{t('landing.contact')}</NavLink>
            <NavLink to="/privacy" className={footerLink}>{t('landing.privacy')}</NavLink>
            <NavLink to="/terms" className={footerLink}>{t('landing.terms')}</NavLink>
            <NavLink to="/cookies" className={footerLink}>{t('landing.cookies')}</NavLink>
          </div>
        </nav>
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-7xl px-4 py-4 text-label-13 text-muted-foreground sm:px-6 lg:px-8">
          {t('landing.copyright', { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
}

export interface PageSection {
  id: string;
  title: string;
}

/** The headings of a long page, beside it on wide screens; the one being read is marked. */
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
    <nav aria-label={t('site.onThisPage')} className="hidden lg:block">
      <ul className="sticky top-28 border-l border-border">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={reading === section.id ? 'location' : undefined}
              className="-ml-px block border-l-2 border-transparent py-2 pl-4 text-copy-15 text-muted-foreground transition-colors hover:text-foreground aria-[current=location]:border-primary aria-[current=location]:font-semibold aria-[current=location]:text-foreground"
            >
              {section.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Page shell for support and legal pages; long ones pass their `sections` for an index. */
export function ContentPage({ title, intro, sections, children }: { title: string; intro?: string; sections?: PageSection[]; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className={cn('mx-auto w-full flex-1 px-4 py-12 sm:px-6 sm:py-20 lg:px-8', sections ? 'max-w-3xl lg:max-w-6xl' : 'max-w-6xl')}>
        <h1 className="font-display text-heading-35 font-extrabold leading-tight text-foreground sm:text-heading-49">{title}</h1>
        {intro ? <p className="mt-4 max-w-[62ch] text-copy-17 leading-relaxed text-muted-foreground">{intro}</p> : null}
        <div className={cn('mt-12', sections && 'lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-16')}>
          {sections ? <PageIndex sections={sections} /> : null}
          <div className={cn('text-copy-16 leading-relaxed text-foreground', sections && 'max-w-[68ch] space-y-10 [&_h2]:scroll-mt-28 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-extrabold')}>{children}</div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
