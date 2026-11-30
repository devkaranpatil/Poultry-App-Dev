import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, Share, SquarePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/context/I18nContext';
import {
  canPromptInstall,
  installSnoozed,
  isIosSafari,
  isPhoneOrTablet,
  isStandalone,
  promptInstall,
  snoozeInstall,
  subscribeInstallPrompt,
} from '@/lib/installPrompt';

/** Waits a little so the popup never covers the first look at the page or slows its first paint. */
export const INSTALL_PROMPT_DELAY_MS = 8000;
// The 3D workspace has its own bottom controls, and sign-in or admin screens are the wrong moment.
const HIDDEN_ON = ['/visualizer', '/farm/design', '/farm/money', '/farm/sheds/site', '/demo', '/login', '/signup', '/forgot-password', '/reset-password', '/oauth', '/admin'];

/** On a phone or tablet, offers to install Kukkut to the home screen (Android: one tap; iPhone: the Share steps). */
export function InstallAppPrompt() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const promptable = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall, () => false);
  const [ready, setReady] = useState(false);
  const [closed, setClosed] = useState(false);
  const [eligible] = useState(() => isPhoneOrTablet() && !isStandalone() && !installSnoozed());
  const [ios] = useState(() => isIosSafari());

  useEffect(() => {
    if (!eligible) return;
    const timer = window.setTimeout(() => setReady(true), INSTALL_PROMPT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [eligible]);

  const hiddenHere = HIDDEN_ON.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (!eligible || !ready || closed || hiddenHere || (!promptable && !ios)) return null;

  const dismiss = () => {
    snoozeInstall();
    setClosed(true);
  };
  const install = async () => {
    const accepted = await promptInstall();
    if (!accepted) snoozeInstall();
    setClosed(true);
  };

  return (
    <div
      role="dialog"
      aria-labelledby="install-app-title"
      aria-describedby="install-app-body"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-xl border bg-background p-4 shadow-lg animate-in slide-in-from-bottom-4 fade-in duration-300 motion-reduce:animate-none"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex items-start gap-3">
        <img src="/icons/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p id="install-app-title" className="font-semibold leading-tight">
            {t('install.title')}
          </p>
          <p id="install-app-body" className="mt-1 text-sm text-muted-foreground">
            {t('install.body')}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('install.close')}
          className="-m-2 rounded-md p-2 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {promptable ? (
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={dismiss}>
            {t('install.notNow')}
          </Button>
          <Button size="sm" onClick={install}>
            <Download className="mr-1.5 h-4 w-4" aria-hidden />
            {t('install.install')}
          </Button>
        </div>
      ) : (
        <ol className="mt-3 space-y-1.5 text-sm">
          <li className="flex items-center gap-2">
            <Share className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            {t('install.iosStep1')}
          </li>
          <li className="flex items-center gap-2">
            <SquarePlus className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            {t('install.iosStep2')}
          </li>
        </ol>
      )}
    </div>
  );
}
