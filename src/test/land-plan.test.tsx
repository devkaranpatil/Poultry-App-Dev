import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandPlan } from '@/app/ui/LandPlan';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { ACRE, LONG_NAME, REAL, STRIP_OF_LAND, TEN_HOUSES, landFit } from './fixtures/landFits';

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
    for (const land of [ACRE, STRIP_OF_LAND, TEN_HOUSES, ...Object.values(REAL)]) {
      const { unmount } = show(land);
      const [x, y, width, height] = screen.getAllByRole('img').at(-1)!.getAttribute('viewBox')!.split(' ').map(Number);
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

  it.each(['acres10', 'acres20', 'acres100', 'acres500', 'keptX', 'keptZ'] as const)('keeps the numbers apart and by their own sheds at 360 px: %s', (name) => {
    show(REAL[name]);
    const picture = screen.getAllByRole('img').at(-1)!;
    const [vx, vy, vw, vh] = picture.getAttribute('viewBox')!.split(' ').map(Number);
    // The room on a 360 px phone, less the page's margins, and the 26rem limit on the height.
    const px = Math.min(328, (416 * vw) / vh);
    const spots = REAL[name].houses.map((each) => {
      const { left, top } = screen.getByTestId(`plan-badge-${each.id}`).style;
      return { id: each.id, x: (parseFloat(left) / 100) * px, y: ((parseFloat(top) / 100) * px * vh) / vw };
    });
    spots.forEach((a, i) => {
      for (const b of spots.slice(i + 1)) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), `${a.id} ${b.id}`).toBeGreaterThanOrEqual(24);
      // On its own row of sheds, or joined to it by a line.
      const mine = rects(a.id).map((rect) => ({ x0: ((num(rect, 'x') - vx) / vw) * px, x1: ((num(rect, 'x') + num(rect, 'width') - vx) / vw) * px, y0: ((num(rect, 'y') - vy) / vw) * px, y1: ((num(rect, 'y') + num(rect, 'height') - vy) / vw) * px }));
      const on = a.x >= Math.min(...mine.map((r) => r.x0)) - 1 && a.x <= Math.max(...mine.map((r) => r.x1)) + 1 && a.y >= Math.min(...mine.map((r) => r.y0)) - 1 && a.y <= Math.max(...mine.map((r) => r.y1)) + 1;
      expect(on || Boolean(screen.queryByTestId(`plan-line-${a.id}`)), a.id).toBe(true);
      // Never on another house's shed: there it would name the wrong one.
      const others = REAL[name].houses.filter((each) => each.id !== a.id).flatMap((each) => rects(each.id));
      const under = others.filter((rect) => a.x > ((num(rect, 'x') - vx) / vw) * px && a.x < ((num(rect, 'x') + num(rect, 'width') - vx) / vw) * px && a.y > ((num(rect, 'y') - vy) / vw) * px && a.y < ((num(rect, 'y') + num(rect, 'height') - vy) / vw) * px);
      expect(under, a.id).toEqual([]);
    });
  });

  it('draws the built corner of large land larger, with a scale for each picture', () => {
    show(REAL.acres100);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(screen.getByRole('img', { name: /Your land from above/ })).toContainElement(screen.getByTestId('plan-mark'));
    expect(screen.getByTestId('plan-scale-whole')).toHaveTextContent('200 m');
    expect(screen.getByTestId('plan-scale')).toHaveTextContent('20 m');
    expect(screen.getByText(/All of your land/)).toBeInTheDocument();
  });

  it('puts a number in the middle of its house', () => {
    show(REAL.keptX);
    const [vx, , vw] = screen.getByRole('img').getAttribute('viewBox')!.split(' ').map(Number);
    // Four sheds from x = -55 to 5.4.
    expect(vx + (parseFloat(screen.getByTestId('plan-badge-h1').style.left) / 100) * vw).toBeCloseTo(-24.8, 1);
  });

  it('calls the long side the length, whichever way the sheds run', () => {
    show(REAL.keptX);
    expect(screen.getByText('The land: 120 m long and 30 m wide.')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleName(/120 m long and 30 m wide/);
    expect(screen.getByText(/along the edge and beside the striped ground/)).toBeInTheDocument();
  });

  it('says when the ground kept for other uses leaves no room', () => {
    show(REAL.keptAll);
    expect(screen.getByText(/The ground kept for other uses, with 5 m kept free beside it, leaves no room/)).toBeInTheDocument();
    expect(screen.queryByText(/takes all of this land/)).toBeNull();
    expect(screen.queryByTestId('plan-inner')).toBeNull();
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
    expect(screen.getByText(/5 m is kept free along the edge/)).toBeInTheDocument();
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
