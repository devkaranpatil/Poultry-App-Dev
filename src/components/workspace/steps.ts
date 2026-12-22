import { BarChart3, Box, FileText, Landmark, MapPin, ShieldAlert, Sparkles, Wallet, type LucideIcon } from 'lucide-react';
import type { StepId } from '@/lib/steps';

export * from '@/lib/steps';

export const STEP_ICONS: Record<StepId, LucideIcon> = {
  design: Box,
  site: MapPin,
  cost: Wallet,
  earnings: BarChart3,
  loan: Landmark,
  risk: ShieldAlert,
  summary: Sparkles,
  report: FileText,
};
