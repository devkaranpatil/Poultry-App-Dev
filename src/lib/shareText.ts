import type { CalculationResult, FarmConfig } from '@/types/farm';
import { formatINR as rupees } from '@/lib/format';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * The message that goes with a shared farm (WhatsApp, SMS, the phone's share sheet): where it is, the key figures
 * when they are calculated, then the link that opens the same setup.
 */
export function buildShareMessage({ t, config, result, url }: { t: Translate; config: FarmConfig; result: CalculationResult | null; url: string }): string {
  const place = [config.district, config.state].filter(Boolean).join(', ');
  const lines = [place ? t('share.titleAt', { place }) : t('share.title')];
  if (result) {
    lines.push(t('share.birds', { birds: Math.round(result.flock.birds).toLocaleString('en-IN') }));
    lines.push(t('share.capital', { amount: rupees(result.cost.capitalCost) }));
    lines.push(t('share.profit', { amount: rupees(result.returns.annualProfit) }));
    if (result.returns.paybackYears !== null) {
      lines.push(t('share.payback', { years: result.returns.paybackYears.toLocaleString('en-IN', { maximumFractionDigits: 1 }) }));
    }
  }
  lines.push('', t('share.open'), url);
  return lines.join('\n');
}

/** A link that opens WhatsApp (app or web) with the message ready to send to anyone. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
