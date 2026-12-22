import "@testing-library/jest-dom";
import { afterEach } from "vitest";
import { loadLocale } from "@/i18n/messages";
import { resetShared } from "@/lib/sharedState";

// What stays with the farmer from page to page must not stay from test to test.
afterEach(resetShared);

// The app loads Hindi and Marathi on demand; tests render them straight away, so have them ready.
await loadLocale("mr");

if (typeof window !== "undefined") {
  // jsdom implements no layout, so scrolling APIs that every browser has are missing.
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
  window.scrollTo = (() => {}) as typeof window.scrollTo;

  // Radix sliders measure their thumb; jsdom has no ResizeObserver.
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}
