import { FileText, IndianRupee, Landmark, MessageCircleQuestion, Warehouse, type LucideIcon } from 'lucide-react';

export interface Place {
  id: string;
  /** Under the farm's own address; empty for the farm itself. */
  path: string;
  label: string;
  icon: LucideIcon;
}

/** Where a farm's pages are, in the order a farmer needs them. The farm manager will add its own places here. */
export const PLACES: Place[] = [
  { id: 'farm', path: '', label: 'farm.tab.farm', icon: Warehouse },
  { id: 'pay', path: 'pay', label: 'place.pay', icon: IndianRupee },
  { id: 'loan', path: 'loan', label: 'ws.steps.loan', icon: Landmark },
  { id: 'ask', path: 'ask', label: 'place.ask', icon: MessageCircleQuestion },
  { id: 'report', path: 'report', label: 'ws.steps.report', icon: FileText },
];
