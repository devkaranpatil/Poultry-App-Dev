import { useLayoutEffect } from 'react';
// One file a script, every weight in it; Hindi and Marathi get letters drawn to match.
import '@fontsource-variable/anek-latin/wght.css';
import '@fontsource-variable/anek-devanagari/wght.css';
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
