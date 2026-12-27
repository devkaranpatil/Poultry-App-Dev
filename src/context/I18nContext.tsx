import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Locale, isLocaleLoaded, loadLocale, messages } from "@/i18n/messages";

const STORAGE_KEY = "farm.locale";

/** The language saved on this device, if any. main.tsx loads its wording before the first render. */
export function storedLocale(): Locale {
  if (typeof window === "undefined") return "en";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === "hi" || stored === "mr" || stored === "en" ? stored : "en";
  } catch {
    // Storage blocked (private mode, site data off): start in English.
    return "en";
  }
}

interface I18nContextType {
  language: Locale;
  setLanguage: (language: Locale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextType | undefined>(undefined);

/** Translates outside React state, e.g. for output that must stay in one locale. */
export function translate(language: Locale, key: string, vars?: Record<string, string | number>): string {
  const dict = messages[language] ?? messages.en;
  const template = dict[key] ?? messages.en[key] ?? key;

  if (!vars) return template;

  // One pass with a function: what a variable holds (a farmer's name for a house) is never read as a placeholder
  // or as a replacement pattern.
  return template.replace(/\{([^{}]+)\}/g, (placeholder, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : placeholder
  );
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Locale>(storedLocale);
  // Bumped when a language's wording arrives, so the screen re-renders in it.
  const [wordingReady, setWordingReady] = useState(() => isLocaleLoaded(language));

  useEffect(() => {
    if (isLocaleLoaded(language)) {
      setWordingReady(true);
      return;
    }
    let active = true;
    setWordingReady(false);
    loadLocale(language)
      .then(() => {
        if (active) setWordingReady(true);
      })
      .catch(() => {
        // Offline before the language was ever loaded: keep English rather than break the page.
      });
    return () => {
      active = false;
    };
  }, [language]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Screen readers pick the voice from it, and the CSS gives Devanagari headings room for their vowel marks.
    document.documentElement.lang = language;
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // The choice then lasts for this visit only.
    }
  }, [language]);


  const value = useMemo<I18nContextType>(
    () => ({
      language,
      setLanguage: setLanguageState,
      t: (key, vars) => translate(language, key, vars),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- wordingReady changes what translate() returns
    [language, wordingReady]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
