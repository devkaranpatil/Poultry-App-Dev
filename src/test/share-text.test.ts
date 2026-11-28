import { describe, expect, it } from 'vitest';
import { translate } from '@/context/I18nContext';
import { buildShareMessage, whatsappUrl } from '@/lib/shareText';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const t = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const url = 'https://kukkut.pages.dev/visualizer?setup=abc';

describe('share message', () => {
  it('names the place and gives the key figures, then the link', () => {
    const config = { ...SAMPLE_CONFIG, district: 'Nagpur', state: 'Maharashtra' };
    const result = sampleResult(config, { saleInrPerKg: 110 });
    const message = buildShareMessage({ t, config, result, url });
    expect(message).toContain('Nagpur, Maharashtra');
    expect(message).toContain(result.flock.birds.toLocaleString('en-IN'));
    expect(message).toContain(`₹${Math.round(result.cost.capitalCost).toLocaleString('en-IN')}`);
    expect(message.trim().endsWith(url)).toBe(true);
  });

  it('still makes sense before the figures are calculated', () => {
    const message = buildShareMessage({ t, config: { ...SAMPLE_CONFIG, district: '', state: '' }, result: null, url });
    expect(message).toContain(url);
    expect(message).not.toContain('undefined');
    expect(message).not.toContain('NaN');
  });

  it('builds a WhatsApp link that carries the whole message', () => {
    const link = whatsappUrl('Plan: ₹4,05,179\nhttps://x.test/?a=1&b=2');
    expect(link.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(link.slice('https://wa.me/?text='.length))).toBe('Plan: ₹4,05,179\nhttps://x.test/?a=1&b=2');
  });
});
