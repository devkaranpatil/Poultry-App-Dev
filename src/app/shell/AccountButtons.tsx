import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { RollLabel } from '../ui/RollLabel';

const pill =
  'group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold leading-tight transition-[background-color,border-color,transform] duration-200 active:scale-95 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const outline = 'border border-input text-foreground hover:border-foreground hover:bg-accent';
// The page's own text colour, turned round: strong, without competing with the yolk button that starts a plan.
const solid = 'bg-foreground text-background hover:bg-foreground/90';

/** The first letter of the name, for the signed-in farmer. */
export function Initial({ className }: { className?: string }) {
  const { user } = useAuth();
  const letter = Array.from((user?.name || user?.email || '').trim())[0]?.toUpperCase() ?? '';
  return (
    <span aria-hidden="true" className={cn('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-display text-lg font-extrabold leading-none text-primary-foreground', className)}>
      {letter}
    </span>
  );
}

/** Log in and sign up. `wide` fills the menu; in the header a phone has room for sign-up only, and the menu has both. */
export function SignInButtons({ wide = false, onGo }: { wide?: boolean; onGo?: () => void }) {
  const { t } = useI18n();
  const size = wide ? 'min-h-14 flex-1 px-5 text-lg' : 'min-h-11 px-5 text-copy-16';
  return (
    <>
      <Link to="/login" onClick={onGo} className={cn(pill, outline, size, !wide && 'max-sm:hidden')}>
        <RollLabel>{t('landing.login')}</RollLabel>
      </Link>
      <Link to="/signup" onClick={onGo} className={cn(pill, solid, size, !wide && 'max-sm:px-4')}>
        <RollLabel>{t('landing.signup')}</RollLabel>
        <ArrowRight aria-hidden className={cn('h-4 w-4 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none', !wide && 'max-sm:hidden')} />
      </Link>
    </>
  );
}

/** The header's right side: log in and sign up, or the way to the farmer's farms. */
export function AccountButtons() {
  const { t } = useI18n();
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return <SignInButtons />;
  return (
    <Link to="/dashboard" className={cn(pill, outline, 'min-h-11 py-1 pl-1.5 pr-4 text-copy-16')}>
      <Initial />
      <RollLabel>{t('nav.goDashboard')}</RollLabel>
    </Link>
  );
}
