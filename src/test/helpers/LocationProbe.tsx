import { useLocation } from 'react-router-dom';
import { setCurrentPath } from './locationPath';

/** Renders nothing; records where the router is so a test can read it with currentPath(). */
export function LocationProbe() {
  setCurrentPath(useLocation().pathname);
  return null;
}
