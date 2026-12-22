import { hasSoftwareWebGL } from '@/lib/renderCapability';

/**
 * Whether the home page brings its 3D farm to life. Data savers, slow connections, small machines, software WebGL and
 * people who ask for less motion keep the drawing.
 */
export function homeSceneCapable(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = window.navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (nav.connection?.saveData || /2g|3g/.test(nav.connection?.effectiveType ?? '')) return false;
  if ((nav.deviceMemory ?? 4) < 4 || (nav.hardwareConcurrency ?? 4) < 4) return false;
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  return !hasSoftwareWebGL();
}
