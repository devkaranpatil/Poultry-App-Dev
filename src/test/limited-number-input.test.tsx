import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LimitedNumberInput } from '@/components/farm/LimitedNumberInput';
import { I18nProvider } from '@/context/I18nContext';
import { ASSUMPTION_LIMITS } from '@/lib/inputLimits';

function renderField(onCommit = vi.fn(), value = 100) {
  render(
    <I18nProvider>
      <label htmlFor="price">Price</label>
      <LimitedNumberInput id="price" value={value} range={ASSUMPTION_LIMITS.saleInrPerKg} step={1} onCommit={onCommit} />
    </I18nProvider>
  );
  return { onCommit, input: screen.getByLabelText('Price') as HTMLInputElement };
}

describe('a limited number field', () => {
  it('passes a value in range on as it is typed', () => {
    const { onCommit, input } = renderField();
    fireEvent.change(input, { target: { value: '120' } });
    expect(onCommit).toHaveBeenLastCalledWith(120);
  });

  it('keeps an extreme entry to the most allowed and says so', () => {
    const { onCommit, input } = renderField();
    fireEvent.change(input, { target: { value: '99999999' } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenLastCalledWith(400);
    expect(input.value).toBe('400');
    expect(screen.getByRole('status')).toHaveTextContent('Kept to 400');
  });

  it('raises a too-small entry to the least allowed, and restores an empty one', () => {
    const { onCommit, input } = renderField();
    fireEvent.change(input, { target: { value: '2' } });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenLastCalledWith(30);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('100');
  });
});
