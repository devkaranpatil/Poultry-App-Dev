import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LandPlan } from '@/app/ui/LandPlan';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { piecesOf } from '@/lib/landPieces';
import type { FarmLand } from '@/types/land';
import { house, landFit, sheds } from './fixtures/landFits';

const fit = landFit({ plot: { lengthM: 100, widthM: 100, assumedSquare: false }, reserved: { side: 'z', depthM: 40 }, placed: sheds('h1', [[0, -10]], 45, 7.6) });
const LAND: FarmLand = {
  areaSqm: 10000,
  uses: [{ kind: 'crop', areaSqm: 1500, crop: 'maize', irrigation: 'drip' }, { kind: 'pond', areaSqm: 500 }, { kind: 'road', areaSqm: 500 }, { kind: 'home', areaSqm: 500 }],
  parts: [{ kind: 'lease', areaSqm: 2000 }, { kind: 'buy', areaSqm: 1000 }],
};
const LONG = 'A very long name of a crop that the farmer typed in full, more than any screen holds';

const show = (props: Partial<Parameters<typeof LandPlan>[0]> = {}) =>
  render(
    <I18nProvider>
      <LandPlan fit={fit} houses={[house('h1', 'Big shed')]} openHouseId="h1" pieces={piecesOf(fit, LAND)} {...props} />
    </I18nProvider>
  );
const items = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem').map((item) => item.textContent);

afterEach(() => window.localStorage.clear());

describe('the other ground on the plan', () => {
  it('lists each piece of the kept ground with its area', () => {
    show();
    expect(items('Ground beside the sheds')).toEqual(['AMaize1,500 sq m · drip lines', 'BPond500 sq m', 'CRoad500 sq m', 'DHome500 sq m', 'Not decided yet1,000 sq m']);
  });

  it('lists whose ground it is, and says the places are only an example', () => {
    show();
    expect(items('Whose ground it is')).toEqual(['Your own ground7,000 sq m', 'Leased ground2,000 sq m', 'Bought ground1,000 sq m']);
    expect(screen.getByText(/only an example/)).toBeInTheDocument();
  });

  it('draws every piece with a pattern of its own, under the sheds', () => {
    show();
    const fills = ['plan-use-0', 'plan-use-1', 'plan-use-2', 'plan-use-3', 'plan-reserved', 'plan-part-0', 'plan-part-1'].map((id) => screen.getByTestId(id).getAttribute('fill'));
    expect(new Set(fills).size).toBe(fills.length);
    for (const fill of fills) expect(fill).toMatch(/^url\(#/);
    const shed = screen.getByTestId('plan-house-h1');
    expect(screen.getByTestId('plan-part-1').compareDocumentPosition(shed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/Striped ground/)).toBeNull();
    expect(screen.getByText(/beside the other ground/)).toBeInTheDocument();
  });

  it.each([
    ['en', ['Rice', 'Sugarcane', 'Groundnut', 'Sorghum (jowar)', 'Maize', 'Ragi']],
    ['en', ['Cotton', 'Black gram', 'Soybean', 'Sesame', 'Sunflower', 'Crop']],
  ])('names each crop of the list itself (%s)', (_lang, names) => {
    const ids = names[0] === 'Rice' ? ['rice', 'sugarcane', 'groundnut', 'sorghum', 'maize', 'ragi'] : ['cotton', 'blackgram', 'soybean', 'sesame', 'sunflower', 'mystery'];
    show({ pieces: piecesOf(fit, { areaSqm: 10000, uses: ids.map((crop) => ({ kind: 'crop', crop, areaSqm: 500 })) }) });
    expect(items('Ground beside the sheds').slice(0, 6)).toEqual(names.map((name, i) => `${'ABCDEF'[i]}${name}500 sq m`));
  });

  it('takes the crop’s name from the caller, and keeps a long one whole', () => {
    show({ cropName: () => LONG });
    const name = within(screen.getByRole('list', { name: 'Ground beside the sheds' })).getByText(LONG);
    expect(name).toHaveClass('truncate');
    expect(name).toHaveAttribute('title', LONG);
  });

  it('shows leased ground on land with nothing kept', () => {
    const open = { ...fit, reserved: null };
    show({ fit: open, pieces: piecesOf(open, LAND) });
    expect(screen.queryByRole('list', { name: 'Ground beside the sheds' })).toBeNull();
    expect(items('Whose ground it is')).toHaveLength(3);
  });

  it('looks as before without parts and uses', () => {
    const { container, unmount } = show({ pieces: undefined });
    const plain = container.innerHTML.replace(/:r\w+:/g, '');
    unmount();
    const same = show({ pieces: piecesOf(fit, { areaSqm: 10000 }) });
    expect(same.container.innerHTML.replace(/:r\w+:/g, '')).toBe(plain);
    expect(screen.getByText(/Striped ground/)).toBeInTheDocument();
  });

  it('speaks Hindi and Marathi with the same blanks', () => {
    const blanks = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const keys = Object.keys(messages.en).filter((key) => key.startsWith('land.uses.') || key.startsWith('land.crop.'));
    expect(keys.filter((key) => key.startsWith('land.crop.'))).toHaveLength(11);
    expect(keys.length).toBeGreaterThan(12);
    for (const dict of [hi, mr]) for (const key of keys) expect(dict[key] && blanks(dict[key]), key).toEqual(blanks(messages.en[key]));
  });
});
