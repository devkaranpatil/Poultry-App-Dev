import { useTheme } from 'next-themes';
import { LayoutGrid, LogIn, LogOut, Menu as MenuIcon, Search, UserPlus, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import type { Locale } from '@/i18n/messages';
import { Button } from '../ui/Button';
import { Menu, MenuChoice, MenuItem } from '../ui/Menu';

// Each language in its own script, so it can be found by someone who does not read the present one.
const LANGUAGES: Array<{ value: Locale; label: string; lang: string }> = [
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'hi', label: 'हिन्दी', lang: 'hi' },
  { value: 'mr', label: 'मराठी', lang: 'mr' },
];

/** The one menu: language, light or dark, and the account. */
export function MainMenu() {
  const { t, language, setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const { isAuthenticated, logout } = useAuth();
  return (
    <Menu
      trigger={
        <Button kind="quiet" shape="icon" className="text-foreground" aria-label={t('place.menu')}>
          <MenuIcon aria-hidden />
        </Button>
      }
    >
      <MenuChoice label={t('settings.language')} value={language} options={LANGUAGES} onChange={setLanguage} />
      <MenuChoice
        label={t('settings.theme')}
        value={(theme as 'light' | 'dark' | 'system' | undefined) ?? 'system'}
        options={[
          { value: 'light', label: t('settings.themeLight') },
          { value: 'dark', label: t('settings.themeDark') },
          { value: 'system', label: t('settings.themeSystem') },
        ]}
        onChange={setTheme}
      />
      <div className="pt-1.5">
        <MenuItem onSelect={() => window.dispatchEvent(new Event('open-command-palette'))}>
          <Search aria-hidden />
          {t('palette.open')}
        </MenuItem>
        {isAuthenticated ? (
          <>
            <MenuItem asChild>
              <Link to="/dashboard">
                <LayoutGrid aria-hidden />
                {t('nav.dashboard')}
              </Link>
            </MenuItem>
            <MenuItem asChild>
              <Link to="/account">
                <UserRound aria-hidden />
                {t('menu.account')}
              </Link>
            </MenuItem>
            <MenuItem onSelect={logout}>
              <LogOut aria-hidden />
              {t('auth.logout')}
            </MenuItem>
          </>
        ) : (
          <>
            <MenuItem asChild>
              <Link to="/login">
                <LogIn aria-hidden />
                {t('menu.login')}
              </Link>
            </MenuItem>
            <MenuItem asChild>
              <Link to="/signup">
                <UserPlus aria-hidden />
                {t('menu.signup')}
              </Link>
            </MenuItem>
          </>
        )}
      </div>
    </Menu>
  );
}
