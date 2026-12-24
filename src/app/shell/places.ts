import { ClipboardCheck, FileText, IndianRupee, Landmark, Warehouse, type LucideIcon } from 'lucide-react';

export interface Place {
  id: 'farm' | 'today' | 'pay' | 'loan' | 'report';
  /** Under the farm's own address; empty for the farm itself. */
  path: string;
  label: string;
  icon: LucideIcon;
  /** Other addresses that belong to this place. */
  also?: string[];
}

/** Where a farm's pages are, in the order a farmer needs them. */
export const PLACES: Place[] = [
  { id: 'farm', path: '', label: 'farm.tab.farm', icon: Warehouse },
  { id: 'today', path: 'today', label: 'work.today', icon: ClipboardCheck },
  { id: 'pay', path: 'pay', label: 'place.pay', icon: IndianRupee, also: ['money/cost', 'money/earnings', 'money/risk'] },
  { id: 'loan', path: 'money/loan', label: 'ws.steps.loan', icon: Landmark },
  { id: 'report', path: 'money/report', label: 'ws.steps.report', icon: FileText, also: ['money/summary'] },
];

/** The place an address belongs to; the parts of the farm are all in the farm. */
export function placeAt(pathname: string, base: string): Place {
  const path = pathname.slice(base.length + 1).replace(/\/$/, '');
  return PLACES.find((place) => place.path !== '' && (place.path === path || place.also?.includes(path))) ?? PLACES[0];
}
