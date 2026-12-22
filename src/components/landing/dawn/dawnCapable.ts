import { hasSoftwareWebGL } from '@/lib/renderCapability';

/**
 * Whether this visitor gets the live 3D scene. Phones, tablets, data savers, small machines, software WebGL and people
 * who ask for less motion get the still picture of the same scene instead.
 */
export function dawnCapable(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  const wants = window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  if (!wants.matches) return false;
  const nav = window.navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (nav.connection?.saveData || /2g|3g/.test(nav.connection?.effectiveType ?? '')) return false;
  if ((nav.deviceMemory ?? 8) < 4 || (nav.hardwareConcurrency ?? 8) < 4) return false;
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  return !hasSoftwareWebGL();
}
