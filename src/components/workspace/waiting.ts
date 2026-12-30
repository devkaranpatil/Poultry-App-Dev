import { createContext } from 'react';

/** Set, to the way of trying again, while the figures shown wait for the internet to be worked out again. */
export const WaitingForNet = createContext<(() => void) | null>(null);
