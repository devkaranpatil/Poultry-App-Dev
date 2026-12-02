import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { INSTALL_PROMPT_DELAY_MS, InstallAppPrompt } from '@/components/InstallAppPrompt';
import {
  INSTALL_DISMISSED_KEY,
  INSTALL_SNOOZE_MS,
  initInstallPrompt,
  installSnoozed,
  isIosSafari,
  resetInstallPromptForTests,
} from '@/lib/installPrompt';

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';

const originalMatchMedia = window.matchMedia;
const originalWidth = window.innerWidth;

function device({ coarse = true, standalone = false, width = 390, userAgent = ANDROID_CHROME } = {}) {
  window.matchMedia = ((query: string) => ({
    matches: (query.includes('pointer: coarse') && coarse) || (query.includes('display-mode: standalone') && standalone),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

function fireInstallEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: ReturnType<typeof vi.fn>;
    userChoice: Promise<{ outcome: string }>;
  };
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

const renderAt = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <InstallAppPrompt />
      </I18nProvider>
    </MemoryRouter>,
  );

const waitForDelay = () =>
  act(() => {
    vi.advanceTimersByTime(INSTALL_PROMPT_DELAY_MS);
  });

let listening = false;

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  resetInstallPromptForTests();
  // The window listeners outlive a test; adding them once keeps one listener per event.
  if (!listening) {
    initInstallPrompt();
    listening = true;
  }
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.matchMedia = originalMatchMedia;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});

describe('InstallAppPrompt', () => {
  it('offers one-tap install on an Android phone after the delay, and calls the browser prompt', async () => {
    device();
    renderAt('/');
    const event = fireInstallEvent('accepted');
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();

    waitForDelay();
    expect(screen.getByRole('dialog', { name: 'Install the Kukkut app' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    });
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem(INSTALL_DISMISSED_KEY)).toBeNull();
  });

  it('"Not now" hides it and keeps it away for two weeks', () => {
    device();
    renderAt('/estimate');
    fireInstallEvent();
    waitForDelay();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    const at = Number(window.localStorage.getItem(INSTALL_DISMISSED_KEY));
    expect(installSnoozed(at + INSTALL_SNOOZE_MS - 1)).toBe(true);
    expect(installSnoozed(at + INSTALL_SNOOZE_MS + 1)).toBe(false);
  });

  it('shows the Share > Add to Home Screen steps in Safari on an iPhone', () => {
    device({ userAgent: IPHONE_SAFARI });
    renderAt('/');
    waitForDelay();
    expect(screen.getByRole('dialog')).toHaveTextContent('Add to Home Screen');
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it.each([
    ['a desktop', { coarse: false, width: 1440 }, '/'],
    ['the installed app', { standalone: true }, '/'],
    ['the demo designer', {}, '/demo/sheds'],
    ['the sign-in page', {}, '/login'],
    ['the farm screen', {}, '/farm'],
    ['a farm section', {}, '/farm/water'],
    ['a money screen', {}, '/farm/money/cost'],
    ['the guest farm', {}, '/start/farm/sheds'],
  ])('stays hidden on %s', (_label, options, path) => {
    device(options);
    renderAt(path);
    fireInstallEvent();
    waitForDelay();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays hidden on Android when the browser cannot install (no install event)', () => {
    device();
    renderAt('/');
    waitForDelay();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays hidden while snoozed', () => {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
    device();
    renderAt('/');
    fireInstallEvent();
    waitForDelay();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('isIosSafari', () => {
  it('is true only for Safari on iOS or iPadOS', () => {
    expect(isIosSafari(IPHONE_SAFARI, 5)).toBe(true);
    expect(isIosSafari(IPHONE_CHROME, 5)).toBe(false);
    expect(isIosSafari(ANDROID_CHROME, 5)).toBe(false);
    const ipadAsMac =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
    expect(isIosSafari(ipadAsMac, 5)).toBe(true);
    expect(isIosSafari(ipadAsMac, 0)).toBe(false);
  });
});
