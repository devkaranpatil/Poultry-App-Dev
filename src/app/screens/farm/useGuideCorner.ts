import { useLayoutEffect, type RefObject } from 'react';

const GAP = 12;

/**
 * Keeps the guide's button in the bottom right corner of the shed's picture, clear of the buttons under it and the
 * panel beside it, by telling the page where that corner is (VoiceBar reads the two values).
 */
export function useGuideCorner(picture: RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    const element = picture.current;
    if (!element) return undefined;
    const { style } = document.documentElement;
    const tell = () => {
      const { right, bottom } = element.getBoundingClientRect();
      style.setProperty('--guide-right', `${Math.round(window.innerWidth - right + GAP)}px`);
      style.setProperty('--guide-bottom', `${Math.round(window.innerHeight - bottom + GAP)}px`);
    };
    tell();
    const observer = new ResizeObserver(tell);
    observer.observe(element);
    window.addEventListener('resize', tell);
    // The page slides into place, which moves the picture without resizing it.
    window.addEventListener('animationend', tell);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', tell);
      window.removeEventListener('animationend', tell);
      style.removeProperty('--guide-right');
      style.removeProperty('--guide-bottom');
    };
  }, [picture]);
}
