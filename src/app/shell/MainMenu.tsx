import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTheme } from 'next-themes';
import * as Dialog from '@radix-ui/react-dialog';
import * as RadioGroup from '@radix-ui/react-radio-group';
import { ArrowRight, LogOut, Monitor, Moon, Search, Sun, X } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import type { Locale } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import { Button } from '../ui/Button';
import { useMyFarms } from '@/hooks/useMyFarms';
import { Initial, SignInButtons } from './AccountButtons';
import './menu.css';

// Each language in its own script, so it can be found by someone who does not read the present one.
const LANGUAGES: Array<{ value: Locale; label: string; lang: string }> = [
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'hi', label: 'हिन्दी', lang: 'hi' },
  { value: 'mr', label: 'मराठी', lang: 'mr' },
];

const order = (i: number) => ({ '--i': i }) as CSSProperties;
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** One of three, side by side. */
function Switch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string; lang?: string; icon?: ReactNode }>; onChange: (value: T) => void }) {
  return (
    <div>
      <p className="mb-2 text-copy-15 font-semibold text-muted-foreground">{label}</p>
      <RadioGroup.Root aria-label={label} value={value} onValueChange={(next) => onChange(next as T)} className="grid grid-cols-3 gap-1 rounded-full bg-card p-1">
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            lang={option.lang}
            className={cn(
              'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-1 text-copy-15 font-semibold leading-tight transition-colors hover:bg-accent data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0',
              focus
            )}
          >
            {option.icon}
            {option.label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}

/** The one menu: where to go, the account, language, and light or dark. Fills a phone; a panel at the side of a laptop. */
export function MainMenu() {
  const { t, language, setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const { isAuthenticated, user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const farms = useMyFarms({ enabled: open });

  const places = [
    { to: '/', label: t('nav.home') },
    { to: '/start', label: t(farms ? 'home3.planNew' : 'home3.start') },
    ...(isAuthenticated
      ? [
          { to: '/dashboard', label: t('menu.myFarms') },
          { to: '/account', label: t('menu.account') },
        ]
      : [{ to: '/demo', label: t('landing.tryDemo') }]),
    { to: '/support', label: t('menu.support') },
  ];
  const small = [
    { to: '/privacy', label: t('landing.privacy') },
    { to: '/terms', label: t('landing.terms') },
    { to: '/cookies', label: t('cookies.title') },
  ];

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button kind="quiet" shape="icon" className="group rounded-full text-foreground" aria-label={t('place.menu')}>
          <span className="bars" aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="menu-shade fixed inset-0 z-50 bg-black/55" />
        <Dialog.Content aria-describedby={undefined} className="menu-panel on-field fixed inset-y-0 right-0 z-50 flex w-full flex-col overflow-y-auto overflow-x-hidden overscroll-contain text-copy-17 focus:outline-none sm:w-[27rem] sm:rounded-l-[2rem]">
          <div className="flex min-h-16 items-center justify-between pl-6 pr-4 pt-2 sm:pr-6">
            <Dialog.Title className="font-display text-xl font-bold">{t('place.menu')}</Dialog.Title>
            <Dialog.Close asChild>
              <Button kind="quiet" shape="icon" className="rounded-full text-foreground" aria-label={t('farm3d.close')}>
                <X aria-hidden className="menu-close-icon" />
              </Button>
            </Dialog.Close>
          </div>

          <div className="flex flex-1 flex-col gap-6 px-6 pb-8 pt-2">
            {isAuthenticated ? (
              <div className="menu-row flex items-center gap-3" style={order(0)}>
                <Initial className="h-12 w-12 text-2xl" />
                <div className="min-w-0">
                  <p className="truncate font-display text-xl font-bold leading-tight">{user?.name}</p>
                  <p className="truncate text-copy-15 text-muted-foreground">{user?.email}</p>
                </div>
              </div>
            ) : (
              <div className="menu-row flex gap-3" style={order(0)}>
                <SignInButtons wide onGo={close} />
              </div>
            )}

            <nav aria-label={t('place.menu')}>
              <ul>
                {places.map(({ to, label }, i) => (
                  <li key={to} className="menu-row" style={order(i + 1)}>
                    <NavLink
                      to={to}
                      end
                      onClick={close}
                      className={cn('group flex min-h-14 items-center justify-between gap-3 border-b border-border py-1.5 font-display text-3xl font-extrabold leading-tight aria-[current=page]:text-primary', focus)}
                    >
                      <span className="transition-transform duration-300 group-hover:translate-x-2 motion-reduce:transform-none">{label}</span>
                      <ArrowRight aria-hidden className="h-6 w-6 shrink-0 -translate-x-3 text-primary opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100" />
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="menu-row flex flex-col gap-5" style={order(places.length + 1)}>
              <Switch label={t('settings.language')} value={language} options={LANGUAGES} onChange={setLanguage} />
              <Switch
                label={t('settings.theme')}
                value={(theme as 'light' | 'dark' | 'system' | undefined) ?? 'system'}
                options={[
                  { value: 'light', label: t('settings.themeLight'), icon: <Sun aria-hidden /> },
                  { value: 'dark', label: t('settings.themeDark'), icon: <Moon aria-hidden /> },
                  { value: 'system', label: t('settings.themeSystem'), icon: <Monitor aria-hidden /> },
                ]}
                onChange={setTheme}
              />
            </div>

            <div className="menu-row mt-auto flex flex-col gap-2" style={order(places.length + 2)}>
              <Button
                kind="plain"
                className="justify-start rounded-full"
                onClick={() => {
                  close();
                  // After the panel has given the keyboard back, or the search box would lose it again.
                  window.setTimeout(() => window.dispatchEvent(new Event('open-command-palette')), 320);
                }}
              >
                <Search aria-hidden />
                {t('palette.open')}
              </Button>
              {isAuthenticated ? (
                <Button
                  kind="plain"
                  className="justify-start rounded-full"
                  onClick={() => {
                    close();
                    logout();
                  }}
                >
                  <LogOut aria-hidden />
                  {t('auth.logout')}
                </Button>
              ) : null}
              <ul className="mt-2 flex flex-wrap gap-x-5">
                {small.map(({ to, label }) => (
                  <li key={to}>
                    <Link to={to} onClick={close} className={cn('inline-flex min-h-11 items-center text-copy-15 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline', focus)}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
