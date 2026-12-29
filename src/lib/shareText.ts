import type { CalculationResult, FarmConfig } from '@/types/farm';
import { farmTotals } from '@/lib/farmTotals';
import { boughtPayback, missingWords, priceNotGiven } from '@/lib/export/landMoneyReport';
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
    const totals = farmTotals(result);
    const { birds, capitalCost, returns } = totals;
    lines.push(t('share.birds', { birds: Math.round(birds).toLocaleString('en-IN') }));
    lines.push(t('share.capital', { amount: rupees(capitalCost) }));
    lines.push(t('share.profit', { amount: rupees(returns.annualProfit) }));
    if (returns.paybackYears !== null) {
      lines.push(t('share.payback', { years: returns.paybackYears.toLocaleString('en-IN', { maximumFractionDigits: 1 }) }));
    }
    // With bought land the payback is told twice: the line above is without the land.
    const bought = boughtPayback(config, totals);
    if (bought && 'years' in bought) {
      if (bought.years !== null) lines.push(t('land.report.sharePayback', { years: bought.years.toLocaleString('en-IN', { maximumFractionDigits: 1 }) }));
    } else if (bought) lines.push(`${t('land.report.paybackLand')}: ${priceNotGiven(bought.missing, t)}`);
    lines.push(...missingWords(config, t));
  }
  lines.push('', t('share.open'), url);
  return lines.join('\n');
}

/** A link that opens WhatsApp (app or web) with the message ready to send to anyone. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
