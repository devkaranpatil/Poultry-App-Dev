import { useLayoutEffect } from 'react';
import '@fontsource/baloo-2/600.css';
import '@fontsource/baloo-2/700.css';
import './theme.css';

let open = 0;

/** Puts the page in the new look while a rebuilt screen is open; the old screens keep theirs. */
export function useNewLook() {
  useLayoutEffect(() => {
    open += 1;
    document.documentElement.dataset.look = 'daylight';
    return () => {
      open -= 1;
      if (open === 0) delete document.documentElement.dataset.look;
    };
  }, []);
}
