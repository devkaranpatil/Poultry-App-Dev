import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandPlan } from '@/app/ui/LandPlan';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { ACRE, LONG_NAME, STRIP_OF_LAND, TEN_HOUSES, landFit } from './fixtures/landFits';

const show = (props: Partial<Parameters<typeof LandPlan>[0]> = {}) =>
  render(
    <I18nProvider>
      <LandPlan {...ACRE} openHouseId="h1" onOpenHouse={() => {}} {...props} />
    </I18nProvider>
  );
const rects = (id: string) => [...screen.getByTestId(`plan-house-${id}`).querySelectorAll('rect')];
const num = (el: Element, name: string) => Number(el.getAttribute(name));

afterEach(() => window.localStorage.clear());

describe('the land from above', () => {
  it('draws the plot and every shed to scale, sheds lying across the screen', () => {
    show();
    const [, , width, height] = screen.getByRole('img').getAttribute('viewBox')!.split(' ').map(Number);
    expect(width).toBeCloseTo(63.6 * 1.03, 3);
    expect(height).toBeCloseTo(width, 6);
    expect(rects('h1')).toHaveLength(2);
    expect(num(rects('h1')[0], 'width')).toBe(45);
    expect(num(rects('h1')[0], 'height')).toBeCloseTo(7.6, 9);
    expect(num(rects('h1')[1], 'y') - num(rects('h1')[0], 'y')).toBeCloseTo(-17.6, 9);
  });

  it('keeps every shed inside the plot on wide and on long land', () => {
    for (const land of [ACRE, STRIP_OF_LAND, TEN_HOUSES]) {
      const { unmount } = show(land);
      const [x, y, width, height] = screen.getByRole('img').getAttribute('viewBox')!.split(' ').map(Number);
      for (const house of land.houses) {
        for (const shed of rects(house.id)) {
          expect(num(shed, 'x')).toBeGreaterThan(x);
          expect(num(shed, 'y')).toBeGreaterThan(y);
          expect(num(shed, 'x') + num(shed, 'width')).toBeLessThan(x + width);
          expect(num(shed, 'y') + num(shed, 'height')).toBeLessThan(y + height);
        }
      }
      unmount();
    }
  });

  it('has a scale bar of a round length', () => {
    show();
    const bar = screen.getByTestId('plan-scale');
    expect(bar).toHaveTextContent('20 m');
    expect(parseFloat((bar.firstChild as HTMLElement).style.width)).toBeCloseTo((20 / (63.6 * 1.03)) * 100, 3);
  });

  it('opens a house from the list and from the picture', () => {
    const open = vi.fn();
    show({ onOpenHouse: open });
    const list = within(screen.getByRole('list', { name: 'Sheds on the land' }));
    const buttons = list.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    act(() => buttons[1].focus());
    expect(buttons[1]).toHaveFocus();
    // The keyboard shows on the plan which sheds the button is about.
    expect(screen.getByTestId('plan-house-h2')).toHaveAttribute('stroke-width', '4');
    fireEvent.click(buttons[1]);
    fireEvent.click(rects('h2')[0]);
    expect(open.mock.calls).toEqual([['h2'], ['h2']]);
  });

  it('says in words what the picture shows', () => {
    show();
    expect(screen.getByRole('img')).toHaveAccessibleName('Your land from above, 63.6 m long and 63.6 m wide, with 3 sheds on it.');
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Big shed');
    expect(items[0]).toHaveTextContent('Broiler · 2 sheds · 45 × 7.6 m each');
    expect(items[0]).toHaveTextContent('Open now');
    expect(items[1]).toHaveTextContent('1 shed');
    expect(screen.getByText(/We know only the area/)).toBeInTheDocument();
    expect(screen.getByText(/the 5 m along the edge is kept free/)).toBeInTheDocument();
  });

  it('keeps a long name whole for readers and cuts it only on screen', () => {
    show();
    const name = within(screen.getAllByRole('listitem')[1]).getByText(LONG_NAME);
    expect(name).toHaveClass('truncate');
    expect(name).toHaveAttribute('title', LONG_NAME);
  });

  it('shows the ground kept and the sheds that found no place', () => {
    show(STRIP_OF_LAND);
    expect(screen.getByText('Striped ground: 600 sq m kept for other uses.')).toBeInTheDocument();
    expect(screen.getByText('We could not place 1 shed, so it is not drawn.')).toBeInTheDocument();
    expect(num(screen.getByTestId('plan-reserved'), 'width')).toBe(40);
    expect(screen.queryByText(/We know only the area/)).toBeNull();
  });

  it('holds up with no shed placed, no way to open one, and no land', () => {
    const { unmount } = show({ fit: landFit({ placed: [], unplaced: 3, fits: false }), onOpenHouse: undefined });
    expect(screen.getAllByText(/Not placed on the land/)).toHaveLength(2);
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    show({ fit: landFit({ placed: [], plot: { lengthM: 0, widthM: 0, assumedSquare: true } }) });
    expect(screen.getByRole('status')).toHaveTextContent('Give the size of your land');
  });

  it('speaks Marathi', () => {
    window.localStorage.setItem('farm.locale', 'mr');
    show();
    expect(screen.getByRole('list', { name: 'जमिनीवरील शेड' })).toBeInTheDocument();
  });

  it.each([['Hindi', hi], ['Marathi', mr]] as const)('has every word in %s with the same blanks', (_name, dict) => {
    const blanks = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const keys = Object.keys(messages.en).filter((key) => key.startsWith('land.view.'));
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) expect(blanks(dict[key] ?? ''), key).toEqual(blanks(messages.en[key]));
  });
});
