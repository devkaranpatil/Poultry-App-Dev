/**
 * "Install the app" support. Chrome and Edge on Android fire `beforeinstallprompt`, often before React has mounted,
 * so the event is caught here at start-up and kept until the popup asks for it. Safari on iPhone and iPad has no such
 * event; there the popup shows the Share > Add to Home Screen steps instead.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const INSTALL_DISMISSED_KEY = 'kukkut-install-dismissed';
/** After "Not now" the popup stays away for two weeks. */
export const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function initInstallPrompt(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (event) => {
    // Keeps Chrome's own mini-infobar away; the app shows its popup at a better moment.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    notify();
  });
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const canPromptInstall = (): boolean => deferred !== null && !installed;

/** Shows the browser's install dialog; true when the person accepted. The event can be used only once. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  notify();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

/** Safari on iPhone or iPad (iPadOS reports itself as a Mac with touch). Other iOS browsers are left out. */
export function isIosSafari(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints ?? 0): boolean {
  const ios = /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1);
  return ios && /safari/i.test(userAgent) && !/crios|fxios|edgios|opios/i.test(userAgent);
}

export function isPhoneOrTablet(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches === true && window.innerWidth < 1024;
}

export function installSnoozed(now = Date.now()): boolean {
  try {
    const at = Number(window.localStorage.getItem(INSTALL_DISMISSED_KEY));
    return Number.isFinite(at) && at > 0 && now - at < INSTALL_SNOOZE_MS;
  } catch {
    return false;
  }
}

export function snoozeInstall(now = Date.now()): void {
  try {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(now));
  } catch {
    // Private mode: the popup may return on the next visit, which is harmless.
  }
}

/** For tests only. */
export function resetInstallPromptForTests(): void {
  deferred = null;
  installed = false;
  listeners.clear();
}
