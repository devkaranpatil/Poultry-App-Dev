import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LandPlan } from '@/app/ui/LandPlan';
import { I18nProvider } from '@/context/I18nContext';
import { piecesOf } from '@/lib/landPieces';
import { house, landFit, sheds } from './fixtures/landFits';

/** Each pattern of the plan is told by its marks, so they must stand out from their own wash: 3:1, in both themes. */

const css = readFileSync('src/index.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
type Rgb = number[];
function theme(selector: string): Record<string, Rgb> {
  const start = css.indexOf(`${selector} {`, css.indexOf('@layer base'));
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*([\d.]+) ([\d.]+)% ([\d.]+)%;/g)].map(([, name, h, s, l]) => {
      const [sat, light] = [Number(s) / 100, Number(l) / 100];
      const k = (n: number) => (n + Number(h) / 30) % 12;
      const channel = (n: number) => light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
      return [name, [channel(0), channel(8), channel(4)]];
    })
  );
}
const luminance = (rgb: Rgb) => rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: Rgb, b: Rgb) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};
/** The colour an element's class paints over what lies under it. */
function painted(element: Element, under: Rgb, colours: Record<string, Rgb>): Rgb {
  const [, name, opacity = '100'] = element.getAttribute('class')!.match(/(?:fill|stroke)-([a-z-]+)(?:\/(\d+))?/)!;
  return colours[name].map((c, i) => (c * Number(opacity)) / 100 + under[i] * (1 - Number(opacity) / 100));
}

const fit = landFit({ plot: { lengthM: 100, widthM: 100, assumedSquare: false }, reserved: { side: 'z', depthM: 40 }, placed: sheds('h1', [[0, -10]], 45, 7.6) });
const pieces = piecesOf(fit, { areaSqm: 10000, uses: [{ kind: 'crop', areaSqm: 1000 }], parts: [{ kind: 'lease', areaSqm: 1000 }] });

describe.each([[':root'], ['.dark']])('the patterns of the plan, %s', (selector) => {
  it.each(['crop', 'pond', 'road', 'home', 'undecided', 'lease', 'buy'])('%s stands out from its own wash', (look) => {
    const { container } = render(
      <I18nProvider>
        <LandPlan fit={fit} houses={[house('h1', 'Big shed')]} openHouseId="h1" pieces={pieces} />
      </I18nProvider>
    );
    const colours = theme(selector);
    const pattern = container.querySelector(`pattern[id$="-${look}"]`)!;
    const [wash, mark] = pattern.children;
    for (const ground of [colours.secondary, colours.card]) {
      const under = painted(wash, ground, colours);
      expect(contrast(painted(mark, under, colours), under)).toBeGreaterThanOrEqual(3);
    }
  });

  it('draws the undecided ground with that pattern, not the fainter one of kept ground', () => {
    const { getByTestId } = render(
      <I18nProvider>
        <LandPlan fit={fit} houses={[house('h1', 'Big shed')]} openHouseId="h1" pieces={pieces} />
      </I18nProvider>
    );
    expect(getByTestId('plan-reserved').getAttribute('fill')).toMatch(/-undecided\)$/);
  });
});
