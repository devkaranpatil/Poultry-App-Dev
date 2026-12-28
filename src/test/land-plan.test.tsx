import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandPlan } from '@/app/ui/LandPlan';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { ACRE, LONG_NAME, REAL, STRIP_OF_LAND, SWEEP, TEN_HOUSES, landFit } from './fixtures/landFits';

const show = (props: Partial<Parameters<typeof LandPlan>[0]> = {}) =>
  render(
    <I18nProvider>
      <LandPlan {...ACRE} openHouseId="h1" onOpenHouse={() => {}} {...props} />
    </I18nProvider>
  );
const rects = (id: string) => [...screen.getByTestId(`plan-house-${id}`).querySelectorAll('rect')];
const num = (el: Element, name: string) => Number(el.getAttribute(name));

interface Edges {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const touch = (a: Edges, b: Edges) => a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.y0 < b.y1 - 0.01 && b.y0 < a.y1 - 0.01;
const inside = ([x, y]: number[], box: Edges) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1;
/** The ground from the first to the last of these sheds: a number may stand between two sheds of its own house. */
const round = (all: Edges[]): Edges => ({ x0: Math.min(...all.map((e) => e.x0)), x1: Math.max(...all.map((e) => e.x1)), y0: Math.min(...all.map((e) => e.y0)), y1: Math.max(...all.map((e) => e.y1)) });
/** Whether a line passes through a box: what is left of it after a cut at each of the four sides. */
function crosses([x1, y1, x2, y2]: number[], box: Edges): boolean {
  let from = 0;
  let to = 1;
  for (const [at, step, low, high] of [[x1, x2 - x1, box.x0, box.x1], [y1, y2 - y1, box.y0, box.y1]]) {
    if (step === 0) {
      if (at <= low || at >= high) return false;
    } else {
      from = Math.max(from, Math.min((low - at) / step, (high - at) / step));
      to = Math.min(to, Math.max((low - at) / step, (high - at) / step));
    }
  }
  return from < to;
}

/** What is wrong with the numbers of the plan on the screen, on a 320 px and on a 360 px phone. */
function wrongs({ fit, houses }: Pick<Parameters<typeof LandPlan>[0], 'fit' | 'houses'>): string[] {
  const [vx, vy, vw, vh] = [...document.querySelectorAll('svg[role=img]')].at(-1)!.getAttribute('viewBox')!.split(' ').map(Number);
  const shown = houses.filter((each) => fit.placed.some((shed) => shed.houseId === each.id));
  return [280, 328].flatMap((room) => {
    // As wide as the screen, less the page's margins, and never taller than 26rem.
    const px = Math.min(room, (416 * vw) / vh);
    const scale = px / vw;
    const shedsOf = (id: string) => rects(id).map((rect): Edges => ({ x0: (num(rect, 'x') - vx) * scale, x1: (num(rect, 'x') + num(rect, 'width') - vx) * scale, y0: (num(rect, 'y') - vy) * scale, y1: (num(rect, 'y') + num(rect, 'height') - vy) * scale }));
    const numbers = shown.map(({ id }) => {
      const { left, top, maxWidth } = screen.getByTestId(`plan-badge-${id}`).style;
      const x = (parseFloat(left) / 100) * px;
      const y = (parseFloat(top) / 100) * vh * scale;
      const half = maxWidth ? ((parseFloat(maxWidth) / 100) * px) / 2 : 12;
      const lines = [...(screen.queryByTestId(`plan-line-${id}`)?.querySelectorAll('line') ?? [])].map((line) => [(num(line, 'x1') - vx) * scale, (num(line, 'y1') - vy) * scale, (num(line, 'x2') - vx) * scale, (num(line, 'y2') - vy) * scale]);
      return { id, box: { x0: x - half, x1: x + half, y0: y - 12, y1: y + 12 }, lines };
    });
    return numbers.flatMap(({ id, box, lines }) => [
      ...(box.x0 < -0.01 || box.y0 < -0.01 || box.x1 > px + 0.01 || box.y1 > vh * scale + 0.01 ? [`${id} is cut at ${room}`] : []),
      ...(lines.length === 0 && !touch(box, round(shedsOf(id))) ? [`${id} is away from its sheds without a line at ${room}`] : []),
      ...(lines.length > 0 && !shedsOf(id).some((shed) => crosses(lines[1], shed) && inside(lines.at(-1)!, shed)) ? [`the line of ${id} ends beside its sheds at ${room}`] : []),
      ...numbers.filter((other) => other.id > id && touch(box, other.box)).map((other) => `${id} lies on ${other.id} at ${room}`),
      ...numbers.filter((other) => other.id !== id && lines.some((line) => crosses(line, other.box))).map((other) => `the line of ${id} runs under ${other.id} at ${room}`),
      ...houses.filter((other) => other.id !== id && shedsOf(other.id).some((shed) => touch(box, shed))).map((other) => `${id} is on a shed of ${other.id} at ${room}`),
    ]);
  });
}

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

  it.each(Object.keys(REAL) as Array<keyof typeof REAL>)('keeps every number whole, apart from the others and off their sheds and lines: %s', (name) => {
    show(REAL[name]);
    expect(wrongs(REAL[name])).toEqual([]);
  });

  it('does so on regular farms of every size and shape', () => {
    const wrong: string[] = [];
    for (const farm of SWEEP) {
      const { unmount } = show(farm);
      wrong.push(...wrongs(farm).map((each) => `${farm.name}: ${each}`));
      unmount();
    }
    expect(SWEEP.length).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  }, 60_000);

  it('marks on the small picture only ground that is the farmer’s', () => {
    let marked = 0;
    for (const farm of [...Object.values(REAL), ...SWEEP]) {
      const { unmount } = show(farm);
      const mark = screen.queryByTestId('plan-mark');
      if (mark) {
        marked += 1;
        const [land] = mark.parentElement!.querySelectorAll(':scope > rect');
        for (const [from, size] of [['x', 'width'], ['y', 'height']]) {
          expect(num(mark, from)).toBeGreaterThanOrEqual(num(land, from) - 1e-6);
          expect(num(mark, from) + num(mark, size)).toBeLessThanOrEqual(num(land, from) + num(land, size) + 1e-6);
        }
      }
      unmount();
    }
    expect(marked).toBeGreaterThan(10);
  }, 60_000);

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
