import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PriceSensitivity } from '@/components/farm/PriceSensitivity';
import { I18nProvider } from '@/context/I18nContext';
import { computePoultryReturns, defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { paybackAt, priceFieldOf, priceRange, profitAt } from '@/lib/priceSensitivity';

const withPrice = (a: PoultryAssumptions, field: string, value: number) => ({ ...a, [field]: value }) as PoultryAssumptions;

describe('profit at another price', () => {
  it.each([
    ['broiler', 'independent', 'saleInrPerKg', 120],
    ['broiler', 'contract', 'growingChargeInrPerKg', 9],
    ['layer-cage', 'independent', 'eggInr', 6.5],
  ] as const)('matches the full calculation for %s (%s)', (birdType, farmingModel, field, other) => {
    const assumptions = defaultPoultryAssumptions(birdType, farmingModel, 'Maharashtra');
    const input = { birdType, flockSize: 2000, projectCost: 2_500_000 };
    const base = computePoultryReturns({ ...input, assumptions });
    const there = computePoultryReturns({ ...input, assumptions: withPrice(assumptions, field, other) });
    const basePrice = (assumptions as unknown as Record<string, number>)[field];

    expect(priceFieldOf(base, assumptions)).toBe(field);
    expect(profitAt(base, basePrice, other)).toBeCloseTo(there.annualProfit, 4);
    expect(paybackAt(base, profitAt(base, basePrice, other))).toBeCloseTo(there.paybackYears ?? NaN, 6);
    expect(profitAt(base, basePrice, base.breakEvenPrice!)).toBeCloseTo(0, 4);
  });

  it('keeps today’s price and the break-even price on the track', () => {
    const range = priceRange('saleInrPerKg', 100, 99.41);
    expect(range.min).toBeLessThan(99.41);
    expect(range.max).toBeGreaterThan(100);
    expect(priceRange('saleInrPerKg', 380, 60)).toEqual({ min: 45, max: 400 });
  });
});

describe('the price card', () => {
  const assumptions = defaultPoultryAssumptions('broiler', 'independent');
  const returns = computePoultryReturns({ birdType: 'broiler', flockSize: 2000, projectCost: 2_500_000, assumptions });
  const field = priceFieldOf(returns, assumptions);
  const base = (assumptions as unknown as Record<string, number>)[field];

  function renderCard(onChange = vi.fn()) {
    render(
      <I18nProvider>
        <PriceSensitivity returns={returns} resultAssumptions={assumptions} assumptions={assumptions} onAssumptionsChange={onChange} />
      </I18nProvider>,
    );
    return onChange;
  }

  it('starts at the plan’s price and changes nothing until asked', () => {
    renderCard();
    expect(screen.getByTestId('price-value')).toHaveTextContent(String(base));
    expect(screen.queryByRole('button', { name: /in my plan/ })).toBeNull();
  });

  it('moves profit with the slider and puts the chosen price in the plan', () => {
    const onChange = renderCard();
    const slider = screen.getByRole('slider');
    const before = screen.getByTestId('price-profit').textContent;
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(screen.getByTestId('price-value')).toHaveTextContent(String(base + 1));
    expect(screen.getByTestId('price-profit').textContent).not.toBe(before);

    fireEvent.click(screen.getByRole('button', { name: /in my plan/ }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ [field]: base + 1 }));
  });
});
